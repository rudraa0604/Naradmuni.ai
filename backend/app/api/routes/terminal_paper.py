from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.core.security import require_user
from app.db import get_db
from app.models.paper import PaperJournalEntry, PaperOrder, PaperPosition, PaperTrade
from app.models.user import User
from app.terminal.core.origin import verify_cookie_origin
from app.terminal.paper.adapters import PaperQuote, paper_router
from app.terminal.paper.lots import public_lot_sizes_table, resolve_contract_terms
from app.terminal.paper.engine import (
    PaperTradingError,
    cancel_paper_order,
    compute_paper_analytics,
    enforce_market_access,
    get_or_create_wallet,
    is_owner_for_in_live,
    place_paper_order,
    reset_paper_wallet,
    serialize_order,
    serialize_position,
    serialize_trade,
    serialize_wallet,
    sweep_pending_orders_against_candles,
)

router = APIRouter(prefix="/terminal/paper", tags=["terminal-paper"])

MarketScope = Literal["IN_LIVE", "IN_REPLAY", "CRYPTO_LIVE"]
SYMBOL_RE = re.compile(r"^[A-Z0-9&\-\.\^=_| ]{1,48}$")


class PlaceOrderRequest(BaseModel):
    market_scope: MarketScope
    idempotency_key: str = Field(..., min_length=4, max_length=120)
    symbol: str = Field(..., min_length=1, max_length=48)
    side: Literal["BUY", "SELL"]
    order_type: Literal["MARKET", "LIMIT", "SL", "SL_M"] = "MARKET"
    qty: float = Field(..., gt=0)
    limit_price: float | None = Field(default=None, gt=0)
    trigger_price: float | None = Field(default=None, gt=0)
    oco_group_id: str | None = Field(default=None, max_length=64)
    instrument_type: Literal["EQ", "FUT", "OPT"] = "EQ"
    option_type: Literal["CE", "PE"] | None = None
    strike: float | None = Field(default=None, gt=0)
    expiry: date | None = None
    lot_size: int = Field(default=1, ge=1, le=5000)


class ResetWalletRequest(BaseModel):
    market_scope: MarketScope
    confirmed: bool = False


class JournalUpdateRequest(BaseModel):
    note: str = Field(default="", max_length=2000)
    tags: str = Field(default="", max_length=255)


def _check_sym(sym: str) -> str:
    clean = sym.strip().upper()
    if not SYMBOL_RE.match(clean):
        raise HTTPException(status_code=422, detail="Invalid symbol.")
    return clean


@router.get("/wallet")
@limiter.limit("60/minute")
async def get_paper_wallet(
    request: Request,
    market_scope: MarketScope = Query(default="CRYPTO_LIVE"),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        enforce_market_access(user, market_scope)
    except PaperTradingError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
    w = get_or_create_wallet(db, user.id, market_scope)
    db.commit()
    return {
        **serialize_wallet(w),
        "in_live_allowed": is_owner_for_in_live(user),
    }


@router.post("/wallet/reset")
@limiter.limit("10/minute")
async def post_reset_wallet(
    body: ResetWalletRequest,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_cookie_origin(request)
    try:
        return reset_paper_wallet(db, user, body.market_scope, confirmed=body.confirmed)
    except PaperTradingError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/lot-sizes")
@limiter.limit("60/minute")
async def get_paper_lot_sizes(request: Request) -> dict[str, Any]:
    """Return official NSE/BSE index derivatives lot sizes (Jan 2026 contract cycle)."""
    return {"items": public_lot_sizes_table()}


@router.get("/quote")
@limiter.limit("60/minute")
async def get_paper_quote(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=48),
    market_scope: MarketScope = Query(default="CRYPTO_LIVE"),
    user: User = Depends(require_user),
) -> dict[str, Any]:
    sym = _check_sym(symbol)
    try:
        if market_scope == "IN_REPLAY" and sym.endswith(("USDT", "USDC", "-USD")):
            raise PaperTradingError(
                f"'{sym}' is a crypto pair. Use Crypto LIVE mode.",
                status_code=400,
            )
        if market_scope == "CRYPTO_LIVE" and sym.endswith((".NS", ".BO")):
            raise PaperTradingError(
                f"'{sym}' is an Indian share. Use IN 30d+ Replay (or Owner IN LIVE).",
                status_code=400,
            )
        enforce_market_access(user, market_scope)
        if market_scope == "CRYPTO_LIVE":
            q = await paper_router.crypto_adapter.get_live_quote(sym)
        elif market_scope == "IN_LIVE":
            q = await paper_router.get_in_live_quote(sym)
        else:
            bars = await paper_router.get_replay_candles(sym, timeframe="1d", range_key="1y")
            if not bars:
                raise HTTPException(status_code=404, detail="No replay candles >=30 days old available.")
            last = bars[-1]
            q = PaperQuote(
                symbol=sym,
                price=Decimal(str(last.close)),
                source=last.source,
                data_state="REPLAY",
                as_of=datetime.fromisoformat(last.timestamp.replace("Z", "+00:00")),
                currency="INR",
            )
    except PaperTradingError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc))

    inst_type, lot_size, m_rate = resolve_contract_terms(sym, "EQ", 1, market_scope)
    return {
        "symbol": q.symbol,
        "price": float(q.price),
        "source": q.source,
        "data_state": q.data_state,
        "as_of": q.as_of.isoformat(),
        "currency": q.currency,
        "instrument_type": inst_type,
        "lot_size": lot_size,
        "margin_rate": float(m_rate),
    }


@router.get("/replay-candles")
@limiter.limit("60/minute")
async def get_paper_replay_candles(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=48),
    timeframe: str = Query(default="1d"),
    range_key: str = Query(default="1y", alias="range"),
) -> dict[str, Any]:
    sym = _check_sym(symbol)
    bars = await paper_router.get_replay_candles(sym, timeframe=timeframe, range_key=range_key)
    return {
        "symbol": sym,
        "data_state": "REPLAY",
        "min_age_days": 30,
        "candles": [b.model_dump() for b in bars],
    }


@router.get("/option-chain")
@limiter.limit("30/minute")
async def get_paper_option_chain(
    request: Request,
    symbol: str = Query(default="NIFTY"),
    market_scope: MarketScope = Query(default="IN_LIVE"),
    user: User = Depends(require_user),
) -> dict[str, Any]:
    if market_scope == "IN_REPLAY":
        return {
            "symbol": symbol.upper(),
            "status": "UNAVAILABLE",
            "source": "none",
            "reason": "Public replay of options requires real historical option premiums (not available).",
            "strikes": [],
            "expiries": [],
        }
    try:
        enforce_market_access(user, market_scope)
    except PaperTradingError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
    return await paper_router.get_in_option_chain(symbol)


@router.post("/orders", status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def post_paper_order(
    body: PlaceOrderRequest,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_cookie_origin(request)
    try:
        sym = _check_sym(body.symbol)
        if body.market_scope == "IN_REPLAY" and sym.endswith(("USDT", "USDC", "-USD")):
            raise PaperTradingError(
                f"'{sym}' is a crypto pair. Switch mode to Crypto LIVE to place virtual orders.",
                status_code=400,
            )
        if body.market_scope == "CRYPTO_LIVE" and sym.endswith((".NS", ".BO")):
            raise PaperTradingError(
                f"'{sym}' is an Indian share. Switch mode to IN 30d+ Replay (or Owner IN LIVE).",
                status_code=400,
            )
        enforce_market_access(user, body.market_scope)
        if body.market_scope == "CRYPTO_LIVE":
            quote = await paper_router.crypto_adapter.get_live_quote(sym)
        elif body.market_scope == "IN_LIVE":
            quote = await paper_router.get_in_live_quote(sym)
        else:
            bars = await paper_router.get_replay_candles(sym, timeframe="1d", range_key="1y")
            if not bars:
                raise PaperTradingError("No replay candles >=30 days old available for fill.", status_code=400)
            last = bars[-1]
            quote = PaperQuote(
                symbol=sym,
                price=Decimal(str(last.close)),
                source=last.source,
                data_state="REPLAY",
                as_of=datetime.fromisoformat(last.timestamp.replace("Z", "+00:00")),
                currency="INR",
            )

        return place_paper_order(
            db,
            user,
            market_scope=body.market_scope,
            idempotency_key=body.idempotency_key,
            symbol=sym,
            side=body.side,
            order_type=body.order_type,
            qty=Decimal(str(body.qty)),
            quote=quote,
            limit_price=Decimal(str(body.limit_price)) if body.limit_price is not None else None,
            trigger_price=Decimal(str(body.trigger_price)) if body.trigger_price is not None else None,
            oco_group_id=body.oco_group_id,
            instrument_type=body.instrument_type,
            option_type=body.option_type,
            strike=Decimal(str(body.strike)) if body.strike is not None else None,
            expiry=body.expiry,
            lot_size=body.lot_size,
        )
    except PaperTradingError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.get("/orders")
@limiter.limit("60/minute")
async def list_paper_orders(
    request: Request,
    market_scope: MarketScope = Query(default="CRYPTO_LIVE"),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    # Wake-up sweep pending orders on fetch (never fills if candles are missing)
    pending = (
        db.query(PaperOrder)
        .filter(PaperOrder.user_id == user.id, PaperOrder.market_scope == market_scope, PaperOrder.status == "PENDING")
        .all()
    )
    if pending:
        candles_map: dict[str, list[Any]] = {}
        for o in pending:
            if o.symbol in candles_map:
                continue
            since = o.created_at if o.created_at.tzinfo else o.created_at.replace(tzinfo=timezone.utc)
            if market_scope == "CRYPTO_LIVE":
                candles_map[o.symbol] = await paper_router.crypto_adapter.get_candles_since(o.symbol, since, "1m")
            elif market_scope == "IN_LIVE":
                candles_map[o.symbol] = await paper_router.get_in_candles_since(o.symbol, since, "1m")
        if candles_map:
            sweep_pending_orders_against_candles(db, user, market_scope, candles_map)

    rows = (
        db.query(PaperOrder)
        .filter(PaperOrder.user_id == user.id, PaperOrder.market_scope == market_scope)
        .order_by(PaperOrder.id.desc())
        .limit(100)
        .all()
    )
    return {"items": [serialize_order(r) for r in rows]}


@router.delete("/orders/{order_id}")
@limiter.limit("30/minute")
async def delete_paper_order(
    order_id: int,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_cookie_origin(request)
    try:
        return cancel_paper_order(db, user, order_id)
    except PaperTradingError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.get("/positions")
@limiter.limit("60/minute")
async def list_paper_positions(
    request: Request,
    market_scope: MarketScope = Query(default="CRYPTO_LIVE"),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    w = get_or_create_wallet(db, user.id, market_scope)
    rows = (
        db.query(PaperPosition)
        .filter(PaperPosition.wallet_id == w.id, PaperPosition.qty > 0)
        .order_by(PaperPosition.symbol.asc())
        .all()
    )
    return {"items": [serialize_position(r) for r in rows]}


@router.get("/trades")
@limiter.limit("60/minute")
async def list_paper_trades(
    request: Request,
    market_scope: MarketScope = Query(default="CRYPTO_LIVE"),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    w = get_or_create_wallet(db, user.id, market_scope)
    trades = (
        db.query(PaperTrade)
        .filter(PaperTrade.wallet_id == w.id)
        .order_by(PaperTrade.id.desc())
        .limit(100)
        .all()
    )
    jmap = {
        j.trade_id: j
        for j in db.query(PaperJournalEntry).filter(PaperJournalEntry.user_id == user.id).all()
    }
    return {"items": [serialize_trade(t, jmap.get(t.id)) for t in trades]}


@router.get("/analytics")
@limiter.limit("60/minute")
async def get_paper_analytics(
    request: Request,
    market_scope: MarketScope = Query(default="CRYPTO_LIVE"),
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return compute_paper_analytics(db, user, market_scope)


@router.put("/journal/{trade_id}")
@limiter.limit("30/minute")
async def update_paper_journal(
    trade_id: int,
    body: JournalUpdateRequest,
    request: Request,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_cookie_origin(request)
    trade = db.query(PaperTrade).filter(PaperTrade.id == trade_id, PaperTrade.user_id == user.id).first()
    if trade is None:
        raise HTTPException(status_code=404, detail="Trade not found.")
    entry = (
        db.query(PaperJournalEntry)
        .filter(PaperJournalEntry.user_id == user.id, PaperJournalEntry.trade_id == trade_id)
        .first()
    )
    if entry is None:
        entry = PaperJournalEntry(user_id=user.id, trade_id=trade_id, note=body.note, tags=body.tags)
        db.add(entry)
    else:
        entry.note = body.note
        entry.tags = body.tags
    db.commit()
    return {"trade_id": trade_id, "note": entry.note, "tags": entry.tags}


@router.get("/provider-status")
@limiter.limit("30/minute")
async def get_paper_provider_status(
    request: Request,
    user: User = Depends(require_user),
) -> dict[str, Any]:
    if not is_owner_for_in_live(user):
        raise HTTPException(status_code=403, detail="Owner access required.")
    return {"providers": paper_router.provider_statuses()}
