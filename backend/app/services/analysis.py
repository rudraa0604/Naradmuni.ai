from __future__ import annotations

import asyncio
from datetime import datetime, time, timedelta, timezone
import json
import logging
import threading
import time as time_mod
from typing import Any

from cachetools import TTLCache
from pydantic import BaseModel

from app.schemas.analysis import (
    DISCLAIMER_TEXT,
    AskStockResponse,
    CompareSharesResponse,
    StockAnalysisResponse,
)
from app.schemas.backtest import StrategyEnum
from app.schemas.stocks import PeriodEnum
from app.schemas.technicals import (
    LatestIndicators,
    PlainTechnicalNotes,
    SupportResistanceLevels,
    TechnicalsResponse,
)
from app.services import (
    ai_verdict,
    backtest,
    fundamentals,
    indicators,
    market_data,
    news,
    patterns,
    scoring,
)
from app.services.llm import generate_json_with_meta
from app.services.llm.guards import contains_banned_language, numbers_grounded_in_input

logger = logging.getLogger("naradmuni.analysis")
IST = timezone(timedelta(hours=5, minutes=30))

_analysis_lock = threading.RLock()
_analysis_cache: TTLCache[str, tuple[StockAnalysisResponse, float]] = TTLCache(
    maxsize=80, ttl=21600
)


def is_market_open_ist(now: datetime | None = None) -> bool:
    cur = now or datetime.now(IST)
    if cur.weekday() >= 5:
        return False
    t = cur.time()
    return time(9, 15) <= t <= time(15, 30)


async def _build_technicals(symbol: str) -> TechnicalsResponse:
    df, as_of = await market_data.fetch_daily_df(symbol, yf_period="2y")
    if df.empty or len(df) < 5:
        return TechnicalsResponse(
            symbol=symbol,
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
    detected = patterns.detect_patterns(df)
    return TechnicalsResponse(
        symbol=symbol,
        latest=latest,
        series=series,
        patterns=detected,
        levels=levels,
        notes=notes,
        as_of=as_of,
        data_available=True,
    )


async def get_full_analysis(
    symbol: str,
    period: PeriodEnum = PeriodEnum.Y1,
    strategy: StrategyEnum = StrategyEnum.SMA_CROSSOVER,
    *,
    simple: bool = False,
    lang: str = "en",
) -> StockAnalysisResponse:
    fetch_sym = market_data.resolve_fetch_symbol(symbol)
    norm_lang = "hi" if lang in ("hi", "hinglish") else "en"
    cache_key = f"{fetch_sym}:{period.value}:{strategy.value}:{int(simple)}:{norm_lang}"

    now_ts = time_mod.time()
    with _analysis_lock:
        cached = _analysis_cache.get(cache_key)
        if cached is not None and cached[1] > now_ts:
            return cached[0]

    t_start = time_mod.perf_counter()
    (
        overview,
        history,
        technicals,
        fund_resp,
        news_resp,
        all_backtests,
    ) = await asyncio.gather(
        market_data.get_overview(fetch_sym),
        market_data.get_history(fetch_sym, period=period),
        _build_technicals(fetch_sym),
        fundamentals.get_fundamentals(fetch_sym),
        news.get_news(fetch_sym),
        backtest.evaluate_all_strategies(fetch_sym),
    )
    t_data = time_mod.perf_counter() - t_start

    primary_bt = next(
        (bt for bt in all_backtests if bt.strategy == strategy),
        all_backtests[0],
    )

    computed = scoring.compute_score(
        overview=overview,
        technicals=technicals,
        fundamentals=fund_resp,
        news=news_resp,
        backtests=all_backtests,
    )

    t_llm_start = time_mod.perf_counter()
    verdict = await ai_verdict.generate_verdict(
        computed=computed,
        overview=overview,
        technicals=technicals,
        fundamentals=fund_resp,
        news=news_resp,
        backtest_primary=primary_bt,
        simple_mode=simple,
        language=norm_lang,
    )
    t_llm = time_mod.perf_counter() - t_llm_start
    logger.info(
        "analysis %s total=%.2fs (data=%.2fs, llm=%.2fs)",
        fetch_sym,
        t_data + t_llm,
        t_data,
        t_llm,
    )

    result = StockAnalysisResponse(
        symbol=fetch_sym,
        score=computed.score,
        label=verdict.label,
        confidence=verdict.confidence,
        summary=verdict.summary,
        reasons_for=verdict.reasons_for,
        risks=verdict.risks,
        invalidation=verdict.invalidation,
        levels=technicals.levels,
        breakdown=computed.breakdown,
        plain_explainers=verdict.plain_explainers,
        data_coverage_pct=computed.data_coverage_pct,
        as_of=overview.as_of or market_data.ist_now_iso(),
        disclaimer=DISCLAIMER_TEXT,
        overview=overview,
        history=history,
        technicals=technicals,
        fundamentals=fund_resp,
        news=news_resp,
        backtest=primary_bt,
    )

    ttl_seconds = 300 if is_market_open_ist() else 21600
    with _analysis_lock:
        _analysis_cache[cache_key] = (result, time_mod.time() + ttl_seconds)
    return result


class _AskAnswerModel(BaseModel):
    answer: str


ASK_SYSTEM_PROMPT = (
    "You answer follow-up questions about ONE Indian stock using ONLY the JSON numbers provided.\n"
    "Rules:\n"
    '- Never say buy, sell, sure, guaranteed, will definitely. Use "Bullish", "Neutral", "Bearish" and "signal".\n'
    "- Do not bring in outside facts or invent numbers. If a metric is missing, say it is not available.\n"
    "- Keep answer to 2-4 simple sentences.\n"
    '- Return JSON: {"answer":"..."}'
)


async def answer_stock_question(
    symbol: str,
    question: str,
    *,
    simple: bool = False,
    lang: str = "en",
) -> AskStockResponse:
    res = await get_full_analysis(symbol, simple=simple, lang=lang)
    q_lower = question.lower()

    context: dict[str, Any] = {
        "symbol": res.symbol,
        "name": res.overview.name,
        "price": res.overview.price,
        "change_pct": res.overview.change_pct,
        "score": res.score,
        "label": res.label,
        "confidence": res.confidence,
        "breakdown": res.breakdown.model_dump(),
        "rsi14": res.technicals.latest.rsi14,
        "trend": res.technicals.latest.trend_state,
        "support": res.levels.support,
        "resistance": res.levels.resistance,
        "pe_ratio": res.fundamentals.pe_ratio,
        "roe_pct": res.fundamentals.roe_pct,
        "debt_to_equity": res.fundamentals.debt_to_equity,
        "revenue_growth_pct": res.fundamentals.revenue_growth_pct,
        "profit_growth_pct": res.fundamentals.profit_growth_pct,
        "backtest_test_return_pct": res.backtest.test_period.total_return_pct,
        "invalidation": res.invalidation,
        "reasons_for": res.reasons_for,
        "risks": res.risks,
        "reply_style": "simple beginner words" if simple else "concise factual",
        "reply_language": "Hindi/Hinglish" if lang in ("hi", "hinglish") else "English",
        "question": question,
    }

    def _rule_answer() -> dict[str, Any]:
        if any(k in q_lower for k in ("risk", "danger", "nuksan", "problem", "galat")):
            ans = f"Key risks for {res.overview.name}: " + " ".join(res.risks[:2]) + f" Invalidation: {res.invalidation}"
        elif any(k in q_lower for k in ("pe", "roe", "debt", "fundamental", "profit", "valuation", "growth")):
            ans = (
                f"{res.overview.name} P/E is {res.fundamentals.pe_ratio or 'not available'}, "
                f"ROE is {res.fundamentals.roe_pct or 'not available'}%, and Debt/Equity is "
                f"{res.fundamentals.debt_to_equity if res.fundamentals.debt_to_equity is not None else 'not available'}."
            )
        elif any(k in q_lower for k in ("support", "resistance", "level", "target", "rsi", "trend", "chart")):
            ans = (
                f"Trend is {res.technicals.latest.trend_state} with RSI at {res.technicals.latest.rsi14 or 'N/A'}. "
                f"Nearest support: {res.levels.support[:2] or 'N/A'}; resistance: {res.levels.resistance[:2] or 'N/A'}."
            )
        else:
            ans = (
                f"{res.overview.name} trades at ₹{res.overview.price or 'N/A'} with a {res.label} signal "
                f"(score {res.score}/100, {res.confidence} confidence). {res.reasons_for[0]} {res.risks[0]}"
            )
        return {"answer": ans}

    def _validate_ask(data: dict[str, Any]) -> bool:
        ans = str(data.get("answer") or "")
        if not ans or contains_banned_language(ans):
            return False
        ok_nums, _ = numbers_grounded_in_input([ans], context)
        return ok_nums

    out, provider = await generate_json_with_meta(
        ASK_SYSTEM_PROMPT,
        json.dumps(context),
        _AskAnswerModel,
        task="ask_stock",
        public_data_only=True,
        validator=_validate_ask,
        rules_fallback=_rule_answer,
    )
    return AskStockResponse(
        symbol=res.symbol,
        question=question,
        answer=str(out.get("answer") or _rule_answer()["answer"]),
        provider_used=provider,
        as_of=res.as_of,
    )


async def compare_two_shares(symbol_a: str, symbol_b: str) -> CompareSharesResponse:
    a, b = await asyncio.gather(
        get_full_analysis(symbol_a),
        get_full_analysis(symbol_b),
    )

    if a.score > b.score:
        stronger = a.symbol
        diff = a.score - b.score
        summary = (
            f"{a.overview.name} ({a.score}/100, {a.label}) currently scores {diff} points higher "
            f"than {b.overview.name} ({b.score}/100, {b.label})."
        )
    elif b.score > a.score:
        stronger = b.symbol
        diff = b.score - a.score
        summary = (
            f"{b.overview.name} ({b.score}/100, {b.label}) currently scores {diff} points higher "
            f"than {a.overview.name} ({a.score}/100, {a.label})."
        )
    else:
        stronger = None
        summary = (
            f"Both {a.overview.name} and {b.overview.name} hold an equal research score of {a.score}/100."
        )

    highlights = [
        f"Technical: {a.symbol} {a.breakdown.technical}/40 vs {b.symbol} {b.breakdown.technical}/40",
        f"Fundamental: {a.symbol} {a.breakdown.fundamental}/30 vs {b.symbol} {b.breakdown.fundamental}/30",
        f"News & Backtest: {a.symbol} {a.breakdown.news + a.breakdown.backtest}/30 vs {b.symbol} {b.breakdown.news + b.breakdown.backtest}/30",
    ]
    return CompareSharesResponse(
        stock_a=a,
        stock_b=b,
        stronger_symbol=stronger,
        summary=summary,
        highlights=highlights,
    )
