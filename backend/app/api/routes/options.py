from __future__ import annotations

import re
from fastapi import APIRouter, HTTPException, Query, Request

from app.core.rate_limit import limiter
from app.schemas.options import OptionsAnalysisResponse, OptionsUniverseResponse
from app.schemas.stocks import IntervalEnum, PeriodEnum, StockHistoryResponse
from app.services import market_data, options_data

router = APIRouter(prefix="/options", tags=["options"])

OPT_SYMBOL_RE = re.compile(r"^[A-Z0-9&\-\.\^_]{1,25}$")


def _validate_opt_symbol(raw: str) -> str:
    clean = raw.strip().upper()
    if not OPT_SYMBOL_RE.match(clean):
        raise HTTPException(status_code=422, detail="Invalid options symbol format.")
    return clean


@router.get("/universe", response_model=OptionsUniverseResponse)
@limiter.limit("60/minute")
async def options_universe(request: Request) -> OptionsUniverseResponse:
    return options_data.get_options_universe()


@router.get("/{symbol}/analysis", response_model=OptionsAnalysisResponse)
@limiter.limit("20/minute")
async def options_analysis(
    request: Request,
    symbol: str,
    period: PeriodEnum = Query(default=PeriodEnum.D1),
    lang: str = Query(default="en"),
) -> OptionsAnalysisResponse:
    clean = _validate_opt_symbol(symbol)
    return await options_data.get_options_analysis(clean, period=period, lang=lang)


@router.get("/{symbol}/history", response_model=StockHistoryResponse)
@limiter.limit("60/minute")
async def options_history(
    request: Request,
    symbol: str,
    period: PeriodEnum = Query(default=PeriodEnum.D1),
    interval: IntervalEnum | None = Query(default=None),
    fresh: bool = Query(default=False),
) -> StockHistoryResponse:
    clean = _validate_opt_symbol(symbol)
    fetch_sym = market_data.resolve_fetch_symbol(clean)
    return await market_data.get_history(fetch_sym, period=period, interval=interval, fresh=fresh)
