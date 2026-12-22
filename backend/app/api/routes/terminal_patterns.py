from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from app.core.rate_limit import limiter
from app.models.user import User
from app.terminal.core.flags import require_feature
from app.terminal.data.models import MarketType
from app.terminal.data.router import data_router
from app.terminal.patterns_engine import analyze_patterns

router = APIRouter(prefix="/terminal/patterns", tags=["terminal-patterns"])

SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,24}$")
ALLOWED_TIMEFRAMES = {"1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1mo"}
ALLOWED_RANGES = {"1d", "5d", "1w", "1mo", "3mo", "6mo", "1y", "5y"}


@router.get("/analyze")
@limiter.limit("60/minute")
async def terminal_analyze_patterns(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=24),
    market: MarketType = Query(default="IN"),
    timeframe: str = Query(default="1d"),
    range_key: str = Query(default="1y", alias="range"),
    _user: User | None = Depends(require_feature("patterns_basic")),
) -> dict[str, Any]:
    sym = symbol.strip().upper()
    tf = timeframe.strip().lower()
    rk = range_key.strip().lower()
    if not SYMBOL_PATTERN.match(sym):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid symbol format.")
    if tf not in ALLOWED_TIMEFRAMES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported timeframe.")
    if rk not in ALLOWED_RANGES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported range.")

    candles_resp = await data_router.get_candles(sym, market=market, timeframe=tf, range_key=rk)
    analysis = analyze_patterns(candles_resp.candles)
    return {
        "symbol": sym,
        "market": market,
        "timeframe": tf,
        "source": candles_resp.source,
        "data_state": candles_resp.data_state,
        "as_of": candles_resp.as_of,
        **analysis,
    }
