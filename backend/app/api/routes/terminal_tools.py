from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field

from app.core.rate_limit import limiter
from app.models.user import User
from app.terminal.core.flags import require_feature
from app.terminal.data.models import MarketType
from app.terminal.data.router import data_router
from app.terminal.intelligence.engine import EXACT_DISCLAIMER
from app.terminal.risk.calculator import TargetModel, StopModel, calculate_risk
from app.terminal.scanner.engine import compute_breadth_and_heatmap, evaluate_conditions

router = APIRouter(prefix="/terminal/tools", tags=["terminal-tools"])

SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,24}$")

DEFAULT_INDIA_SCAN = ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS", "ICICIBANK.NS", "SBIN.NS", "ITC.NS", "LT.NS"]
DEFAULT_GLOBAL_SCAN = ["AAPL", "MSFT", "NVDA", "GOOGL", "AMZN", "META"]
DEFAULT_CRYPTO_SCAN = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT"]


class RiskCalcRequest(BaseModel):
    capital: float = Field(..., gt=0)
    risk_per_trade_pct: float = Field(default=1.0, gt=0, le=25)
    entry_price: float = Field(..., gt=0)
    stop_loss_price: float | None = Field(default=None, gt=0)
    target_price: float | None = Field(default=None, gt=0)
    stop_model: StopModel = "fixed_pct"
    target_model: TargetModel = "fixed_rr"
    stop_pct: float = Field(default=2.0, gt=0, le=50)
    stop_points: float = Field(default=10.0, gt=0)
    atr_value: float | None = Field(default=None, gt=0)
    atr_multiplier: float = Field(default=1.5, gt=0.1, le=10)
    target_rr: float = Field(default=2.0, gt=0.2, le=20)
    lot_size: int = Field(default=1, ge=1, le=100000)
    cost_pct_per_side: float = Field(default=0.001, ge=0.0, le=0.02)
    slippage_pct_per_side: float = Field(default=0.0005, ge=0.0, le=0.02)


class ScannerCondition(BaseModel):
    type: Literal[
        "rsi_above",
        "rsi_below",
        "ema_cross_up",
        "volume_spike",
        "breakout",
        "bullish_pattern",
        "bearish_pattern",
    ]
    value: float = 0.0


class ScannerRunRequest(BaseModel):
    market: MarketType = "IN"
    timeframe: str = "1d"
    logic: Literal["AND", "OR"] = "AND"
    conditions: list[ScannerCondition] = Field(..., min_length=1, max_length=5)
    symbols: list[str] | None = Field(default=None, max_length=10)


@router.post("/risk/calculate")
@limiter.limit("60/minute")
async def terminal_risk_calculate(
    body: RiskCalcRequest,
    request: Request,
    _user: User | None = Depends(require_feature("risk_calculator")),
) -> dict[str, Any]:
    try:
        return calculate_risk(**body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))


@router.post("/scanner/run")
@limiter.limit("10/minute")
async def terminal_scanner_run(
    body: ScannerRunRequest,
    request: Request,
    user: User | None = Depends(require_feature("scanner_basic")),
) -> dict[str, Any]:
    is_admin = bool(user and getattr(user, "role", "public") == "admin")
    max_symbols = 10 if is_admin else 6
    default_pool = (
        DEFAULT_INDIA_SCAN if body.market == "IN" else (DEFAULT_CRYPTO_SCAN if body.market == "CRYPTO" else DEFAULT_GLOBAL_SCAN)
    )
    pool = [s.strip().upper() for s in (body.symbols or default_pool) if SYMBOL_PATTERN.match(s.strip().upper())][:max_symbols]
    conds = [c.model_dump() for c in body.conditions]

    async def _scan_one(sym: str) -> dict[str, Any] | None:
        resp = await data_router.get_candles(sym, market=body.market, timeframe=body.timeframe, range_key="3mo")
        if not resp.candles:
            return None
        passed, reasons = evaluate_conditions(resp.candles, conds, body.logic, symbol=sym, timeframe=body.timeframe)
        if not passed:
            return None
        last = resp.candles[-1]
        return {
            "symbol": sym,
            "market": body.market,
            "price": round(last.close, 4),
            "currency": last.currency,
            "matched_reasons": reasons,
            "source": resp.source,
            "data_state": resp.data_state,
            "as_of": resp.as_of,
        }

    results = await asyncio.gather(*[_scan_one(s) for s in pool])
    hits = [r for r in results if r is not None]
    return {
        "market": body.market,
        "timeframe": body.timeframe,
        "scanned_count": len(pool),
        "matches_count": len(hits),
        "items": hits,
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "disclaimer": EXACT_DISCLAIMER,
    }


@router.get("/breadth-heatmap")
@limiter.limit("30/minute")
async def terminal_breadth_heatmap(
    request: Request,
    _user: User | None = Depends(require_feature("heatmap")),
) -> dict[str, Any]:
    return compute_breadth_and_heatmap()


@router.get("/calendar")
@limiter.limit("30/minute")
async def terminal_calendar(
    request: Request,
    _user: User | None = Depends(require_feature("calendar")),
) -> dict[str, Any]:
    return {
        "source": "none",
        "data_state": "UNAVAILABLE",
        "as_of": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "message": "No free reliable economic/earnings calendar API key is configured. Add FINNHUB_API_KEY in backend .env to enable global calendar feeds safely.",
        "items": [],
        "disclaimer": EXACT_DISCLAIMER,
    }


@router.get("/fii-dii")
@limiter.limit("30/minute")
async def terminal_fii_dii(
    request: Request,
    _user: User | None = Depends(require_feature("calendar")),
) -> dict[str, Any]:
    return {
        "source": "none",
        "data_state": "UNAVAILABLE",
        "as_of": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "message": "FII/DII daily institutional flow requires an official exchange feed or fragile scraping (disabled by default to keep reliability honest).",
        "items": [],
        "disclaimer": EXACT_DISCLAIMER,
    }


@router.get("/replay")
@limiter.limit("60/minute")
async def terminal_replay_slice(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=24),
    market: MarketType = Query(default="IN"),
    timeframe: str = Query(default="1d"),
    cursor_index: int = Query(default=30, ge=5, le=1000),
    _user: User | None = Depends(require_feature("replay")),
) -> dict[str, Any]:
    sym = symbol.strip().upper()
    if not SYMBOL_PATTERN.match(sym):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid symbol format.")
    resp = await data_router.get_candles(sym, market=market, timeframe=timeframe, range_key="1y")
    total = len(resp.candles)
    clamped = min(cursor_index, total)
    # Strictly hide future candles beyond cursor_index
    visible = [c.model_dump() for c in resp.candles[:clamped]]
    return {
        "symbol": sym,
        "market": market,
        "timeframe": timeframe,
        "cursor_index": clamped,
        "total_bars": total,
        "has_more": clamped < total,
        "source": resp.source,
        "data_state": "HISTORICAL",
        "candles": visible,
        "note": "Chart Replay is for historical learning only. Future candles are hidden. No orders or virtual balances.",
        "disclaimer": EXACT_DISCLAIMER,
    }
