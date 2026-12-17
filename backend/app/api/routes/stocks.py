from typing import Literal
from fastapi import APIRouter, HTTPException, Path, Query, Request

from app.core.rate_limit import limiter
from app.schemas.analysis import (
    AskStockRequest,
    AskStockResponse,
    CompareSharesResponse,
    StockAnalysisResponse,
)
from app.schemas.backtest import BacktestResponse, StrategyEnum
from app.schemas.fundamentals_news import FundamentalsResponse, NewsResponse
from app.schemas.stocks import (
    IntervalEnum,
    PeriodEnum,
    StockHistoryResponse,
    StockOverviewResponse,
    StockSearchItem,
    StockSearchResponse,
    validate_symbol_str,
)
from app.schemas.technicals import (
    LatestIndicators,
    PlainTechnicalNotes,
    SupportResistanceLevels,
    TechnicalsResponse,
)
from app.services import (
    analysis,
    backtest,
    fundamentals,
    indicators,
    market_data,
    news,
    patterns,
    symbols,
)

router = APIRouter(prefix="/stocks", tags=["stocks"])

ALLOWED_INTRADAY_PERIODS = {PeriodEnum.D1, PeriodEnum.W1, PeriodEnum.M1}


def _parse_symbol(symbol: str) -> str:
    try:
        return validate_symbol_str(symbol)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid stock symbol.") from exc


@router.get("/search", response_model=StockSearchResponse)
@limiter.limit("60/minute")
async def search_stocks(
    request: Request,
    q: str = Query(..., min_length=1, max_length=60),
    limit: int = Query(default=10, ge=1, le=25),
) -> StockSearchResponse:
    matches, clarify = symbols.search_symbols(q, limit=limit)
    items = [
        StockSearchItem(
            symbol=entry.symbol,
            name=entry.name,
            sector=entry.sector,
            match_score=score,
        )
        for entry, score in matches
    ]
    return StockSearchResponse(
        query=q.strip(),
        results=items,
        clarify=clarify,
        candidates=items[:3] if clarify else [],
    )


@router.get("/{symbol}/overview", response_model=StockOverviewResponse)
@limiter.limit("60/minute")
async def stock_overview(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
) -> StockOverviewResponse:
    sym = _parse_symbol(symbol)
    return await market_data.get_overview(sym)


@router.get("/{symbol}/history", response_model=StockHistoryResponse)
@limiter.limit("60/minute")
async def stock_history(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
    period: PeriodEnum = Query(default=PeriodEnum.Y1),
    interval: IntervalEnum | None = Query(default=None),
    fresh: bool = Query(default=False),
) -> StockHistoryResponse:
    sym = _parse_symbol(symbol)
    if (
        interval in market_data.INTRADAY_INTERVALS
        and period not in ALLOWED_INTRADAY_PERIODS
    ):
        raise HTTPException(
            status_code=422,
            detail="Intraday intervals are only supported for 1D, 1W, or 1M periods.",
        )
    return await market_data.get_history(sym, period=period, interval=interval, fresh=fresh)


@router.get("/{symbol}/technicals", response_model=TechnicalsResponse)
@limiter.limit("60/minute")
async def stock_technicals(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
) -> TechnicalsResponse:
    sym = _parse_symbol(symbol)
    fetch_sym = market_data.resolve_fetch_symbol(sym)
    df, as_of = await market_data.fetch_daily_df(fetch_sym, yf_period="2y")
    if df.empty or len(df) < 5:
        return TechnicalsResponse(
            symbol=fetch_sym,
            latest=LatestIndicators(),
            series=[],
            patterns=[],
            levels=SupportResistanceLevels(),
            notes=PlainTechnicalNotes(
                rsi="Not enough data.",
                macd="Not enough data.",
                trend="Not enough data.",
                bollinger="Not enough data.",
                volume="Not enough data.",
            ),
            as_of=as_of,
            data_available=False,
        )
    latest, series, levels, notes = indicators.compute_indicators(df)
    detected_patterns = patterns.detect_patterns(df)
    return TechnicalsResponse(
        symbol=fetch_sym,
        latest=latest,
        series=series,
        patterns=detected_patterns,
        levels=levels,
        notes=notes,
        as_of=as_of,
        data_available=True,
    )


@router.get("/{symbol}/fundamentals", response_model=FundamentalsResponse)
@limiter.limit("60/minute")
async def stock_fundamentals(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
) -> FundamentalsResponse:
    sym = _parse_symbol(symbol)
    return await fundamentals.get_fundamentals(sym)


@router.get("/{symbol}/news", response_model=NewsResponse)
@limiter.limit("60/minute")
async def stock_news(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
) -> NewsResponse:
    sym = _parse_symbol(symbol)
    return await news.get_news(sym)


@router.get("/{symbol}/backtest", response_model=BacktestResponse)
@limiter.limit("30/minute")
async def stock_backtest(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
    strategy: StrategyEnum = Query(default=StrategyEnum.SMA_CROSSOVER),
) -> BacktestResponse:
    sym = _parse_symbol(symbol)
    return await backtest.run_backtest(sym, strategy=strategy)


@router.get("/compare", response_model=CompareSharesResponse)
@limiter.limit("20/minute")
async def compare_stocks(
    request: Request,
    a: str = Query(..., min_length=1, max_length=20),
    b: str = Query(..., min_length=1, max_length=20),
) -> CompareSharesResponse:
    sym_a = _parse_symbol(a)
    sym_b = _parse_symbol(b)
    return await analysis.compare_two_shares(sym_a, sym_b)


@router.get("/{symbol}/analysis", response_model=StockAnalysisResponse)
@limiter.limit("20/minute")
async def stock_analysis(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
    period: PeriodEnum = Query(default=PeriodEnum.Y1),
    strategy: StrategyEnum = Query(default=StrategyEnum.SMA_CROSSOVER),
    simple: bool = Query(default=False),
    lang: Literal["en", "hi", "hinglish"] = Query(default="en"),
) -> StockAnalysisResponse:
    sym = _parse_symbol(symbol)
    return await analysis.get_full_analysis(
        sym, period=period, strategy=strategy, simple=simple, lang=lang
    )


@router.post("/{symbol}/ask", response_model=AskStockResponse)
@limiter.limit("10/hour")
async def ask_stock(
    request: Request,
    body: AskStockRequest,
    symbol: str = Path(..., min_length=1, max_length=20),
) -> AskStockResponse:
    sym = _parse_symbol(symbol)
    return await analysis.answer_stock_question(
        sym, body.question, simple=body.simple, lang=body.lang
    )
