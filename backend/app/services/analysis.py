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
    global_macro,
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
    "You are Naradmuni, a helpful conversational research assistant for Indian stocks.\n"
    "Answer the user's SPECIFIC question naturally like a knowledgeable human analyst using ONLY the JSON provided (stock numbers, Google News RSS headlines, and Global/India macro cues).\n"
    "Rules:\n"
    '- Never say "buy", "sell", "sure", "sure shot", "guaranteed", or "will definitely".\n'
    '- Instead of predicting certainty, use "Bullish", "Neutral", or "Bearish" signal and say what the news/trend suggests "for educational study — not investment advice or a guarantee".\n'
    "- If the user asks about deals, partnerships, orders, or trade news: check the `news` list carefully. If a relevant headline is present, summarize it with source/sentiment; if NO matching deal/order headline exists in the live feed, state that honestly and mention the latest available headlines instead.\n"
    "- If international/global cues (`global_macro`: NASDAQ, S&P 500, Brent Crude, USD/INR) are relevant, connect them briefly.\n"
    "- Answer in clean natural Hindi (Devanagari) when reply_language asks for Hindi, else concise English. Keep to 3-5 clear sentences.\n"
    '- Return ONLY JSON: {"answer":"..."}'
)


async def answer_stock_question(
    symbol: str,
    question: str,
    *,
    simple: bool = False,
    lang: str = "en",
    analysis_resp: StockAnalysisResponse | None = None,
) -> AskStockResponse:
    if analysis_resp is not None:
        res = analysis_resp
        macro = await global_macro.get_global_macro_snapshot()
    else:
        res, macro = await asyncio.gather(
            get_full_analysis(symbol, simple=simple, lang=lang),
            global_macro.get_global_macro_snapshot(),
        )
    q_lower = question.lower()

    news_list = [
        {
            "title": n.title,
            "source": n.source,
            "published_at": n.published_at[:10],
            "sentiment": n.sentiment,
            "event_type": n.event_type,
        }
        for n in res.news.items[:8]
    ]

    from app.api.routes.ui import LANG_NAMES

    norm_lang = (lang or "en").strip().lower().split("-")[0]
    lang_desc = (
        "Pure Hindi Devanagari ONLY (no Roman Hinglish)"
        if norm_lang == "hi"
        else LANG_NAMES.get(norm_lang, "English")
    )

    context: dict[str, Any] = {
        "symbol": res.symbol,
        "name": res.overview.name,
        "sector": res.overview.sector,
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
        "news": news_list,
        "recent_14d_news_sentiment": res.news.recent_14d_sentiment,
        "global_macro": {
            "summary": macro.get("summary"),
            "global_headlines": (macro.get("global_headlines") or [])[:3],
            "india_headlines": (macro.get("india_headlines") or [])[:3],
        },
        "reply_style": "simple beginner words" if simple else "conversational analyst",
        "reply_language": lang_desc,
        "question": question,
    }

    def _rule_answer() -> dict[str, Any]:
        is_hi = norm_lang in ("hi", "hinglish")
        top_news = res.news.items[:2]
        deal_news = [
            n
            for n in res.news.items
            if any(
                w in n.title.lower()
                for w in ("deal", "order", "partner", "contract", "agreement", "tie-up", "export", "award", "acquire")
            )
        ]

        if any(
            k in q_lower
            for k in (
                "news", "khabar", "deal", "order", "offer", "partner", "tie", "trade",
                "agreement", "खबर", "न्यूज़", "डील", "ऑर्डर", "ऑफर", "गठबंधन", "ट्रेड", "साइन",
            )
        ):
            if deal_news:
                hl = "; ".join(f"{n.title} ({n.source})" for n in deal_news[:2])
                ans = (
                    f"{res.overview.name} से जुड़ी ताज़ा डील/ऑर्डर खबर: {hl}। "
                    f"अभी शेयर ₹{res.overview.price or 'N/A'} पर है और नारदमुनि स्कोर {res.score}/100 ({res.label} संकेत) है। "
                    f"ग्लोबल संकेत: {macro.get('summary')}। यह केवल एजुकेशनल एनालिसिस है, निवेश सलाह नहीं।"
                    if is_hi
                    else f"Recent deal/order headlines for {res.overview.name}: {hl}. "
                    f"The stock trades at ₹{res.overview.price or 'N/A'} with a {res.label} signal (score {res.score}/100). "
                    f"Global cues: {macro.get('summary')}. Educational study only, not investment advice."
                )
            elif top_news:
                hl = "; ".join(f"{n.title} ({n.source})" for n in top_news)
                ans = (
                    f"लाइव Google News RSS में {res.overview.name} की किसी नई डील या गठबंधन की पक्की खबर अभी नहीं दिखी है, "
                    f"लेकिन ये ताज़ा खबरें मौजूद हैं: {hl}। न्यूज़ सेंटिमेंट {res.news.recent_14d_sentiment or 'तटस्थ'} और स्कोर {res.score}/100 ({res.label}) है।"
                    if is_hi
                    else f"No specific new deal or partnership headline appeared in live Google News RSS for {res.overview.name} right now, "
                    f"but the latest headlines are: {hl}. Overall score is {res.score}/100 ({res.label})."
                )
            else:
                ans = (
                    f"अभी लाइव Google News RSS में {res.overview.name} से जुड़ी कोई ताज़ा बड़ी खबर उपलब्ध नहीं है। "
                    f"टेक्निकल ट्रेंड {res.technicals.latest.trend_state} और स्कोर {res.score}/100 ({res.label}) है।"
                    if is_hi
                    else f"No recent headlines were found in Google News RSS for {res.overview.name} right now. "
                    f"Current trend is {res.technicals.latest.trend_state} with score {res.score}/100 ({res.label})."
                )
        elif any(
            k in q_lower
            for k in (
                "global", "international", "us", "nasdaq", "crude", "fed", "tariff",
                "इंटरनेशनल", "ग्लोबल", "अंतरराष्ट्रीय", "विदेशी",
            )
        ):
            g_hl = "; ".join((macro.get("global_headlines") or [])[:2])
            ans = (
                f"अंतरराष्ट्रीय बाज़ार के ताज़ा संकेत: {macro.get('summary')}। मुख्य ग्लोबल खबरें: {g_hl or 'उपलब्ध नहीं'}। "
                f"{res.overview.name} अभी {res.label} संकेत ({res.score}/100) में है — एजुकेशनल अध्ययन के लिए टेक्निकल व सपोर्ट ({res.levels.support[:1] or 'N/A'}) ध्यान में रखें।"
                if is_hi
                else f"Live international market cues: {macro.get('summary')}. Top global headlines: {g_hl or 'N/A'}. "
                f"{res.overview.name} holds a {res.label} signal ({res.score}/100); monitor global mood alongside support {res.levels.support[:1] or 'N/A'}."
            )
        elif any(
            k in q_lower
            for k in (
                "badh", "badhega", "girega", "kal", "tomorrow", "up", "rise", "fall", "outlook",
                "बढ़ने", "बढ़ेगा", "गिरेगा", "कल", "आगे",
            )
        ):
            hl_note = f"ताज़ा खबर: {top_news[0].title}।" if top_news else ""
            bias_hi = (
                "पॉजिटिव मोमेंटम की संभावना (Bullish संकेत)"
                if res.label == "Bullish"
                else "दबाव या कमज़ोरी का जोखिम (Bearish संकेत)"
                if res.label == "Bearish"
                else "रेंज-बाउंड या तटस्थ चाल (Neutral संकेत)"
            )
            ans = (
                f"एजुकेशनल पर्पस के हिसाब से {res.overview.name} (₹{res.overview.price or 'N/A'}) में अभी {bias_hi} दिख रहा है (स्कोर {res.score}/100)। "
                f"{hl_note} ट्रेंड {res.technicals.latest.trend_state} है, सपोर्ट {res.levels.support[:1] or 'N/A'} और रेज़िस्टेंस {res.levels.resistance[:1] or 'N/A'} पर है। "
                "ग्लोबल संकेत: "
                f"{macro.get('summary')}। याद रखें, बाज़ार में उतार-चढ़ाव संभव है — यह गारंटी या निवेश सलाह नहीं है।"
                if is_hi
                else f"For educational study, {res.overview.name} (₹{res.overview.price or 'N/A'}) currently shows a {res.label} signal (score {res.score}/100), "
                f"suggesting {'constructive momentum' if res.label == 'Bullish' else 'cautious/weak momentum' if res.label == 'Bearish' else 'sideways consolidation'}. "
                f"Trend is {res.technicals.latest.trend_state} with support near {res.levels.support[:1] or 'N/A'} and resistance near {res.levels.resistance[:1] or 'N/A'}. "
                "Markets carry risk — this is not a guarantee or investment advice."
            )
        elif any(k in q_lower for k in ("risk", "danger", "nuksan", "problem", "galat", "रिस्क", "नुकसान")):
            ans = f"Key risks for {res.overview.name}: " + " ".join(res.risks[:2]) + f" Invalidation: {res.invalidation}"
        elif any(k in q_lower for k in ("pe", "roe", "debt", "fundamental", "profit", "valuation", "growth")):
            ans = (
                f"{res.overview.name} P/E is {res.fundamentals.pe_ratio or 'not available'}, "
                f"ROE is {res.fundamentals.roe_pct or 'not available'}%, and Debt/Equity is "
                f"{res.fundamentals.debt_to_equity if res.fundamentals.debt_to_equity is not None else 'not available'}."
            )
        elif any(k in q_lower for k in ("support", "resistance", "level", "target", "rsi", "trend", "chart", "सपोर्ट", "चार्ट")):
            ans = (
                f"Trend is {res.technicals.latest.trend_state} with RSI at {res.technicals.latest.rsi14 or 'N/A'}. "
                f"Nearest support: {res.levels.support[:2] or 'N/A'}; resistance: {res.levels.resistance[:2] or 'N/A'}."
            )
        else:
            hl_note = f" ताज़ा खबर: {top_news[0].title}।" if top_news else ""
            ans = (
                f"{res.overview.name} अभी ₹{res.overview.price or 'N/A'} पर ट्रेड कर रहा है और इसका नारदमुनि स्कोर {res.score}/100 ({res.label}, {res.confidence} कॉन्फिडेंस) है।{hl_note} "
                f"{res.reasons_for[0]} मुख्य जोखिम: {res.risks[0]} (केवल एजुकेशनल एनालिसिस)।"
                if is_hi
                else f"{res.overview.name} trades at ₹{res.overview.price or 'N/A'} with a {res.label} signal "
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
    ans_text = str(out.get("answer") or _rule_answer()["answer"])
    if norm_lang not in ("en", "hi", "hinglish") and provider == "rules":
        from app.api.routes.ui import translate_text

        ans_text = await translate_text(ans_text, norm_lang)

    return AskStockResponse(
        symbol=res.symbol,
        question=question,
        answer=ans_text,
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
