from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.core.rate_limit import limiter
from app.models.user import User
from app.terminal.core.flags import require_feature
from app.terminal.data.models import MarketType
from app.terminal.data.router import data_router
from app.terminal.indicators_engine import compute_indicators, list_catalog

router = APIRouter(prefix="/terminal/indicators", tags=["terminal-indicators"])

SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,24}$")
ALLOWED_TIMEFRAMES = {"1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1mo"}
ALLOWED_RANGES = {"1d", "5d", "1w", "1mo", "3mo", "6mo", "1y", "5y"}


class IndicatorRequestItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=40)
    params: dict[str, Any] = Field(default_factory=dict)


class ComputeIndicatorsRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    market: MarketType = "IN"
    timeframe: str = "1d"
    range: str = "1y"
    indicators: list[IndicatorRequestItem] = Field(..., min_length=1, max_length=12)


@router.get("/catalog")
@limiter.limit("60/minute")
async def terminal_indicator_catalog(
    request: Request,
    _user: User | None = Depends(require_feature("indicators_basic")),
) -> dict[str, Any]:
    return {"items": list_catalog()}


@router.post("/compute")
@limiter.limit("60/minute")
async def terminal_compute_indicators(
    body: ComputeIndicatorsRequest,
    request: Request,
    _user: User | None = Depends(require_feature("indicators_basic")),
) -> dict[str, Any]:
    sym = body.symbol.strip().upper()
    tf = body.timeframe.strip().lower()
    rk = body.range.strip().lower()
    if not SYMBOL_PATTERN.match(sym):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid symbol format.")
    if tf not in ALLOWED_TIMEFRAMES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported timeframe.")
    if rk not in ALLOWED_RANGES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported range.")

    candles_resp = await data_router.get_candles(sym, market=body.market, timeframe=tf, range_key=rk)
    if not candles_resp.candles:
        return {
            "symbol": sym,
            "market": body.market,
            "timeframe": tf,
            "source": candles_resp.source,
            "data_state": candles_resp.data_state,
            "as_of": candles_resp.as_of,
            "cache_hit": False,
            "results": {},
        }

    results, cache_hit = compute_indicators(
        candles_resp.candles,
        [item.model_dump() for item in body.indicators],
        symbol=sym,
        timeframe=tf,
    )
    return {
        "symbol": sym,
        "market": body.market,
        "timeframe": tf,
        "source": candles_resp.source,
        "data_state": candles_resp.data_state,
        "as_of": candles_resp.as_of,
        "cache_hit": cache_hit,
        "results": results,
    }
