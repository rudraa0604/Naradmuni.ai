from __future__ import annotations

import json
import logging
from typing import Any

from app.core.config import get_settings
from app.schemas.analysis import PlainExplainers, VerdictOutput
from app.schemas.backtest import BacktestResponse
from app.schemas.fundamentals_news import FundamentalsResponse, NewsResponse
from app.schemas.stocks import StockOverviewResponse
from app.schemas.technicals import TechnicalsResponse
from app.services.llm import generate_json_with_meta
from app.services.llm.guards import contains_banned_language, numbers_grounded_in_input
from app.services.scoring import ComputedScore

logger = logging.getLogger("naradmuni.ai_verdict")

VERDICT_SYSTEM_PROMPT = (
    "You are Naradmuni, a careful stock research explainer for Indian markets.\n"
    "You receive JSON with computed numbers. Use ONLY those numbers.\n"
    "Rules:\n"
    '- Never say buy, sell, sure, guaranteed, will definitely. Use "Bullish", "Neutral", "Bearish" and "signal".\n'
    "- Give exactly 3 reasons_for and 3 risks, each one short sentence in simple words.\n"
    "- Give one invalidation level taken from the support/resistance data.\n"
    "- If a field is null or missing, say it is not available. Do not guess.\n"
    "- Keep a calm, human tone. No hype.\n"
    "- Output ONLY valid JSON matching the schema. No markdown.\n"
    'Schema: {"label":"Bullish|Neutral|Bearish","confidence":"High|Medium|Low",'
    '"summary":"max 2 sentences","reasons_for":[3 strings],"risks":[3 strings],'
    '"invalidation":"string","plain_explainers":{"rsi":"..","macd":"..","trend":".."}}'
)


def _extract_verdict_texts(data: dict[str, Any]) -> list[str]:
    pe = data.get("plain_explainers") or {}
    return [
        str(data.get("summary") or ""),
        str(data.get("invalidation") or ""),
        str(pe.get("rsi") or ""),
        str(pe.get("macd") or ""),
        str(pe.get("trend") or ""),
        *[str(x) for x in (data.get("reasons_for") or [])],
        *[str(x) for x in (data.get("risks") or [])],
    ]


def _sanitize_verdict_dict(data: dict[str, Any]) -> bool:
    return not any(contains_banned_language(f) for f in _extract_verdict_texts(data))


def _pad_list(items: list[str], defaults: list[str], target: int = 3) -> list[str]:
    cleaned: list[str] = []
    for item in items:
        if item and item not in cleaned and not contains_banned_language(item):
            cleaned.append(item)
        if len(cleaned) == target:
            return cleaned
    for d in defaults:
        if d not in cleaned:
            cleaned.append(d)
        if len(cleaned) == target:
            break
    return cleaned[:target]


def _template_verdict(
    computed: ComputedScore,
    overview: StockOverviewResponse,
    technicals: TechnicalsResponse,
    fundamentals: FundamentalsResponse,
    *,
    simple_mode: bool = False,
    language: str = "en",
) -> VerdictOutput:
    if language == "hi":
        default_reasons = [
            f"ट्रेंड और मोमेंटम के आधार पर तकनीकी स्कोर {computed.breakdown.technical}/40 है।",
            f"मूल्यांकन और मुनाफ़े के अनुपात से फंडामेंटल स्कोर {computed.breakdown.fundamental}/30 है।",
            f"समाचार और ऐतिहासिक बैकटेस्ट से कुल {computed.breakdown.news + computed.breakdown.backtest}/30 अंक जुड़े हैं।",
        ]
        default_risks = [
            "शेयर का भाव प्रतिदिन बदलता है और पिछले तकनीकी संकेतों के विपरीत भी जा सकता है।",
            "निःशुल्क बाज़ार डेटा में लाइव एक्सचेंज की तुलना में कुछ मिनट की देरी हो सकती है।",
            "पिछले बैकटेस्ट के परिणाम भविष्य के रिटर्न की कोई गारंटी नहीं देते।",
        ]
    else:
        default_reasons = [
            f"Technical score is {computed.breakdown.technical}/40 based on trend and momentum.",
            f"Fundamental score is {computed.breakdown.fundamental}/30 from valuation and profitability ratios.",
            f"News and backtest components add {computed.breakdown.news + computed.breakdown.backtest}/30 combined.",
        ]
        default_risks = [
            "Equity prices fluctuate daily and can move against historical indicator signals.",
            "Free market data may carry a short delay compared to live exchange ticks.",
            "Past backtest performance does not guarantee future returns in changing markets.",
        ]

    reasons = _pad_list(computed.bullish_factors, default_reasons, 3)
    risks = _pad_list(computed.risk_factors, default_risks, 3)

    if computed.label == "Not enough data":
        summary = (
            f"{overview.name} currently has {computed.data_coverage_pct}% data coverage, "
            "which is below the 60% minimum needed for a reliable signal."
        )
    elif language == "hi":
        label_hi = (
            "सकारात्मक (Bullish)"
            if computed.label == "Bullish"
            else "कमज़ोर (Bearish)"
            if computed.label == "Bearish"
            else "तटस्थ / प्रतीक्षा (Neutral)"
        )
        summary = (
            f"{overview.name} का नारद मुनी स्कोर {computed.score}/100 है — "
            f"वर्तमान संकेत {label_hi} है ({computed.data_coverage_pct}% डेटा कवरेज के आधार पर)।"
        )
    elif simple_mode:
        summary = (
            f"{overview.name} gets {computed.score}/100 ({computed.label} signal). "
            f"Trend is {technicals.latest.trend_state.lower()}, with {computed.confidence.lower()} data confidence."
        )
    else:
        summary = (
            f"{overview.name} scores {computed.score}/100, giving a {computed.label} signal "
            f"with {computed.confidence} confidence based on {computed.data_coverage_pct}% data coverage."
        )

    return VerdictOutput(
        label=computed.label,
        confidence=computed.confidence,
        summary=summary,
        reasons_for=reasons,
        risks=risks,
        invalidation=computed.invalidation,
        plain_explainers=PlainExplainers(
            rsi=technicals.notes.rsi,
            macd=technicals.notes.macd,
            trend=technicals.notes.trend,
        ),
    )


async def generate_verdict(
    computed: ComputedScore,
    overview: StockOverviewResponse,
    technicals: TechnicalsResponse,
    fundamentals: FundamentalsResponse,
    news: NewsResponse,
    backtest_primary: BacktestResponse,
    *,
    simple_mode: bool = False,
    language: str = "en",
) -> VerdictOutput:
    """Generate verdict explanation with number check, label check, banned-word check & optional crosscheck."""
    fallback = _template_verdict(
        computed,
        overview,
        technicals,
        fundamentals,
        simple_mode=simple_mode,
        language=language,
    )
    if computed.label == "Not enough data":
        return fallback

    settings = get_settings()
    # Privacy rule: send ONLY public market numbers and headlines
    payload: dict[str, Any] = {
        "symbol": overview.symbol,
        "name": overview.name,
        "as_of": overview.as_of,
        "score": computed.score,
        "computed_label": computed.label,
        "confidence": computed.confidence,
        "style": "beginner-friendly simple words" if simple_mode else "clear concise analyst",
        "reply_language": (
            "Pure Devanagari Hindi ONLY (शुद्ध हिंदी में लिखें, Roman Hinglish का उपयोग बिल्कुल न करें; केवल JSON key 'label' को Bullish/Neutral/Bearish रखें)"
            if language in ("hi", "hinglish")
            else "Pure English ONLY (clear concise standard English)"
        ),
        "breakdown": computed.breakdown.model_dump(),
        "indicators": {
            "close": technicals.latest.close,
            "sma20": technicals.latest.sma20,
            "sma50": technicals.latest.sma50,
            "sma200": technicals.latest.sma200,
            "rsi14": technicals.latest.rsi14,
            "macd": technicals.latest.macd,
            "macd_signal": technicals.latest.macd_signal,
            "trend_state": technicals.latest.trend_state,
        },
        "patterns": [p.model_dump() for p in technicals.patterns[:5]],
        "levels": technicals.levels.model_dump(),
        "fundamentals": {
            "pe_ratio": fundamentals.pe_ratio,
            "sector_pe_median": fundamentals.sector_pe_median,
            "roe_pct": fundamentals.roe_pct,
            "debt_to_equity": fundamentals.debt_to_equity,
            "revenue_growth_pct": fundamentals.revenue_growth_pct,
            "profit_growth_pct": fundamentals.profit_growth_pct,
        },
        "news": [
            {"title": n.title, "sentiment": n.sentiment, "event_type": n.event_type}
            for n in news.items[:8]
        ],
        "backtest_summary": {
            "strategy": backtest_primary.strategy_label,
            "test_return_pct": backtest_primary.test_period.total_return_pct,
            "test_bh_return_pct": backtest_primary.test_period.buy_hold_return_pct,
            "max_drawdown_pct": backtest_primary.test_period.max_drawdown_pct,
        },
        "data_coverage_pct": computed.data_coverage_pct,
    }

    def _validate(data: dict[str, Any]) -> bool:
        if data.get("label") != computed.label:
            return False
        if not _sanitize_verdict_dict(data):
            return False
        grounded, bad_nums = numbers_grounded_in_input(_extract_verdict_texts(data), payload)
        if not grounded:
            logger.warning("LLM invented ungrounded numbers %s; rejecting output", bad_nums)
            return False
        return True

    task_name = "explain_simple" if simple_mode else "verdict"
    raw_dict, provider_used = await generate_json_with_meta(
        VERDICT_SYSTEM_PROMPT,
        json.dumps(payload),
        VerdictOutput,
        task=task_name,
        public_data_only=True,
        validator=_validate,
        rules_fallback=lambda: fallback.model_dump(),
    )

    try:
        verdict = VerdictOutput.model_validate(raw_dict)
    except Exception:
        verdict = fallback

    # Optional second opinion crosscheck when LLM_CROSSCHECK=true
    if settings.llm_crosscheck and provider_used != "rules":
        second_payload = dict(payload)
        second_dict, second_provider = await generate_json_with_meta(
            VERDICT_SYSTEM_PROMPT,
            json.dumps(second_payload),
            VerdictOutput,
            task="verdict",
            public_data_only=True,
            exclude_providers={provider_used},
            validator=lambda d: _sanitize_verdict_dict(d)
            and numbers_grounded_in_input(_extract_verdict_texts(d), second_payload)[0],
            rules_fallback=lambda: {},
        )
        second_label = second_dict.get("label") if isinstance(second_dict, dict) else None
        if second_provider != "rules" and second_label and second_label != verdict.label:
            updated_risks = ["AI models disagreed on signal direction.", *verdict.risks[:2]]
            verdict = verdict.model_copy(
                update={
                    "confidence": "Low",
                    "risks": updated_risks,
                }
            )

    return verdict
