from __future__ import annotations

import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.core.security import require_admin, require_user
from app.db import get_db
from app.models.terminal import TerminalDrawing
from app.models.user import User
from app.terminal.core.audit import record_audit_log
from app.terminal.core.flags import require_feature
from app.terminal.core.origin import verify_admin_origin, verify_cookie_origin
from app.terminal.data.instruments import get_instrument_catalog, search_instruments
from app.terminal.data.models import MarketType, TerminalCandlesResponse, TerminalQuoteResponse
from app.terminal.data.router import data_router

router = APIRouter(prefix="/terminal/data", tags=["terminal-data"])

SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,24}$")
ALLOWED_TIMEFRAMES = {"1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"}
ALLOWED_RANGES = {"1d", "5d", "1w", "1mo", "3mo", "6mo", "1y", "5y"}


def _validate_symbol(symbol: str) -> str:
    clean = symbol.strip().upper()
    if not SYMBOL_PATTERN.match(clean):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid symbol format.",
        )
    return clean


class ProviderConfigUpdate(BaseModel):
    market: MarketType | None = None
    priority: list[str] | None = Field(default=None, max_length=15)
    enabled_map: dict[str, bool] | None = None


ALLOWED_DRAWING_TOOLS = {
    "trendline",
    "hline",
    "vline",
    "ray",
    "channel",
    "rect",
    "circle",
    "ellipse",
    "triangle",
    "fib",
    "fib_ext",
    "brush",
    "text",
    "callout",
    "arrow",
    "price_range",
    "bullish_box",
    "bearish_box",
}

DrawingToolLiteral = Literal[
    "trendline",
    "hline",
    "vline",
    "ray",
    "channel",
    "rect",
    "circle",
    "ellipse",
    "triangle",
    "fib",
    "fib_ext",
    "brush",
    "text",
    "callout",
    "arrow",
    "price_range",
    "bullish_box",
    "bearish_box",
]


class DrawingCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    market: MarketType = "IN"
    timeframe: str = Field(default="1d", max_length=8)
    tool: DrawingToolLiteral
    payload: dict[str, Any] = Field(default_factory=dict)


class DrawingUpdate(BaseModel):
    payload: dict[str, Any] = Field(default_factory=dict)


@router.get("/drawings")
@limiter.limit("60/minute")
async def list_drawings(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=24),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sym = _validate_symbol(symbol)
    rows = (
        db.query(TerminalDrawing)
        .filter(TerminalDrawing.user_id == user.id, TerminalDrawing.symbol == sym)
        .order_by(TerminalDrawing.id.asc())
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "symbol": r.symbol,
                "market": r.market,
                "timeframe": r.timeframe,
                "tool": r.tool,
                "payload": r.payload,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]
    }


@router.post("/drawings", status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def create_drawing(
    body: DrawingCreate,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_cookie_origin(request)
    sym = _validate_symbol(body.symbol)
    if body.tool not in ALLOWED_DRAWING_TOOLS:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid drawing tool.")
    row = TerminalDrawing(
        user_id=user.id,
        symbol=sym,
        market=body.market,
        timeframe=body.timeframe.lower(),
        tool=body.tool,
        payload=body.payload,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "symbol": row.symbol,
        "market": row.market,
        "timeframe": row.timeframe,
        "tool": row.tool,
        "payload": row.payload,
        "created_at": row.created_at.isoformat(),
    }


@router.put("/drawings/{drawing_id}")
@limiter.limit("60/minute")
async def update_drawing(
    drawing_id: int,
    body: DrawingUpdate,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_cookie_origin(request)
    row = (
        db.query(TerminalDrawing)
        .filter(TerminalDrawing.id == drawing_id, TerminalDrawing.user_id == user.id)
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Drawing not found.")
    row.payload = body.payload
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "symbol": row.symbol,
        "market": row.market,
        "timeframe": row.timeframe,
        "tool": row.tool,
        "payload": row.payload,
        "created_at": row.created_at.isoformat(),
    }


@router.delete("/drawings/{drawing_id}")
@limiter.limit("30/minute")
async def delete_drawing(
    drawing_id: int,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_cookie_origin(request)
    row = (
        db.query(TerminalDrawing)
        .filter(TerminalDrawing.id == drawing_id, TerminalDrawing.user_id == user.id)
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Drawing not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": drawing_id}


@router.get("/catalog")
@limiter.limit("60/minute")
async def terminal_instrument_catalog(
    request: Request,
    _user: User | None = Depends(require_feature("chart_basic")),
) -> dict[str, Any]:
    return {"categories": get_instrument_catalog()}


@router.get("/symbols")
@limiter.limit("60/minute")
async def terminal_search_symbols(
    request: Request,
    q: str = Query(default="", max_length=60),
    market: MarketType | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    _user: User | None = Depends(require_feature("chart_basic")),
) -> dict[str, Any]:
    return {
        "items": search_instruments(q, market=market, limit=limit),
    }


@router.get("/candles", response_model=TerminalCandlesResponse)
@limiter.limit("60/minute")
async def terminal_get_candles(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=24),
    market: MarketType = Query(default="IN"),
    timeframe: str = Query(default="1d"),
    range_key: str = Query(default="1y", alias="range"),
    _user: User | None = Depends(require_feature("chart_basic")),
) -> TerminalCandlesResponse:
    sym = _validate_symbol(symbol)
    tf = timeframe.strip().lower()
    rk = range_key.strip().lower()
    if tf not in ALLOWED_TIMEFRAMES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported timeframe.",
        )
    if rk not in ALLOWED_RANGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported range.",
        )
    return await data_router.get_candles(sym, market=market, timeframe=tf, range_key=rk)


@router.get("/quote", response_model=TerminalQuoteResponse)
@limiter.limit("60/minute")
async def terminal_get_quote(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=24),
    market: MarketType = Query(default="IN"),
    _user: User | None = Depends(require_feature("chart_basic")),
) -> TerminalQuoteResponse:
    sym = _validate_symbol(symbol)
    return await data_router.get_quote(sym, market=market)


@router.get("/providers/status")
@limiter.limit("30/minute")
async def terminal_providers_status(
    request: Request,
    _user: User | None = Depends(require_feature("data_health_public")),
) -> dict[str, Any]:
    return data_router.status_report()


@router.get("/admin/providers")
@limiter.limit("30/minute")
async def terminal_admin_providers(
    request: Request,
    admin: User = Depends(require_admin),
) -> dict[str, Any]:
    return data_router.status_report()


@router.put("/admin/providers/config")
@limiter.limit("30/minute")
async def terminal_admin_update_providers(
    payload: ProviderConfigUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    old_snap = {
        "priorities": dict(data_router.priorities),
        "enabled": dict(data_router.enabled),
    }
    if payload.market and payload.priority:
        data_router.configure_market_priority(payload.market, payload.priority)
    if payload.enabled_map:
        for provider_name, is_enabled in payload.enabled_map.items():
            data_router.set_provider_enabled(provider_name, is_enabled)
    new_snap = {
        "priorities": dict(data_router.priorities),
        "enabled": dict(data_router.enabled),
    }
    record_audit_log(
        db,
        actor=admin,
        action="terminal.providers_config_updated",
        target_type="provider_router",
        target_id=payload.market or "all",
        old_value=old_snap,
        new_value=new_snap,
    )
    db.commit()
    return data_router.status_report()
