import asyncio
import json
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.core.config import Settings
from app.main import app
from app.services import sentiment, voice_intent
from app.services.llm import generate_json, reset_llm_state
from app.services.llm.openai_compat import ProviderRateLimitError

client = TestClient(app)


class _DummyOut(BaseModel):
    label: str
    summary: str


def _make_settings(**overrides) -> Settings:
    defaults = {
        "llm_providers": "gemini,groq,openrouter,rules",
        "llm_daily_soft_limit": 200,
        "gemini_api_key": "",
        "gemini_model": "",
        "groq_api_key": "",
        "groq_model": "llama-3.3-70b-versatile",
        "openrouter_api_key": "",
        "openrouter_model": "meta-llama/llama-3.3-70b-instruct:free",
    }
    defaults.update(overrides)
    return Settings(**defaults)


def test_rules_only_works_with_no_api_keys() -> None:
    reset_llm_state()
    s = _make_settings()
    with patch("app.services.llm.service.get_settings", return_value=s):
        out = asyncio.run(
            generate_json(
                "sys",
                "user",
                _DummyOut,
                rules_fallback=lambda: {"label": "Neutral", "summary": "Rule text."},
            )
        )
        assert out["label"] == "Neutral"
        assert out["summary"] == "Rule text."


def test_provider_fallback_order_and_429_backoff() -> None:
    reset_llm_state()
    s = _make_settings(
        gemini_api_key="fake-gemini",
        gemini_model="gemini-4-hydrogen",
        groq_api_key="fake-groq",
        openrouter_api_key="fake-or",
    )
    call_log: list[str] = []

    async def fake_invoke(provider, settings, system, user):
        call_log.append(provider)
        if provider == "gemini":
            raise ProviderRateLimitError("429")
        return json.dumps({"label": "Bullish", "summary": "Groq free summary."})

    with (
        patch("app.services.llm.service.get_settings", return_value=s),
        patch("app.services.llm.service._invoke_provider", side_effect=fake_invoke),
        patch("app.services.llm.service.asyncio.sleep", AsyncMock()),
    ):
        out = asyncio.run(
            generate_json(
                "sys",
                "user",
                _DummyOut,
                rules_fallback=lambda: {"label": "Neutral", "summary": "Fallback"},
            )
        )
        # Gemini retried twice on 429, then moved to Groq
        assert call_log == ["gemini", "gemini", "groq"]
        assert out["summary"] == "Groq free summary."


def test_daily_soft_limit_skips_exhausted_provider() -> None:
    reset_llm_state()
    s = _make_settings(
        llm_daily_soft_limit=1,
        gemini_api_key="fake-gemini",
        gemini_model="gemini-4-hydrogen",
        groq_api_key="fake-groq",
    )

    async def fake_invoke(provider, settings, system, user):
        if provider == "gemini":
            return json.dumps({"label": "Bullish", "summary": "First call from Gemini."})
        return json.dumps({"label": "Bullish", "summary": "Second call from Groq."})

    with (
        patch("app.services.llm.service.get_settings", return_value=s),
        patch("app.services.llm.service._invoke_provider", side_effect=fake_invoke),
    ):
        r1 = asyncio.run(generate_json("sys", "u1", _DummyOut))
        r2 = asyncio.run(generate_json("sys", "u2", _DummyOut))
        assert r1["summary"] == "First call from Gemini."
        assert r2["summary"] == "Second call from Groq."


def test_openrouter_rejects_paid_model_without_free_suffix() -> None:
    reset_llm_state()
    s = _make_settings(
        llm_providers="openrouter,rules",
        openrouter_api_key="fake-or",
        openrouter_model="openai/gpt-4o",
    )
    with patch("app.services.llm.service.get_settings", return_value=s):
        out = asyncio.run(
            generate_json(
                "sys",
                "u",
                _DummyOut,
                rules_fallback=lambda: {"label": "Neutral", "summary": "Safe rules."},
            )
        )
        assert out["summary"] == "Safe rules."


def test_banned_words_guardrail_rejects_unsafe_llm_output() -> None:
    reset_llm_state()
    s = _make_settings(
        llm_providers="gemini,rules",
        gemini_api_key="fake-gemini",
        gemini_model="gemini-4-hydrogen",
    )

    async def unsafe_gemini(**kwargs):
        return json.dumps({"label": "Bullish", "summary": "Buy now for guaranteed profit!"})

    with (
        patch("app.services.llm.service.get_settings", return_value=s),
        patch("app.services.llm.service._invoke_provider", side_effect=unsafe_gemini),
    ):
        out = asyncio.run(
            generate_json(
                "sys",
                "u",
                _DummyOut,
                validator=lambda d: "buy" not in d["summary"].lower()
                and "guaranteed" not in d["summary"].lower(),
                rules_fallback=lambda: {"label": "Bullish", "summary": "Educational signal only."},
            )
        )
        assert out["summary"] == "Educational signal only."


def test_rule_based_voice_intent_ten_hinglish_phrases() -> None:
    cases = [
        ("Tata Motors lene layak hai kya, poori research batao", "analyze_stock", "tata motors"),
        ("TCS ka chart aur fundamental dikhao", "analyze_stock", "tcs"),
        ("Reliance 5 saal ka history batao", "analyze_stock", "reliance"),
        ("HDFC Bank kaisa chal raha hai", "analyze_stock", "hdfc bank"),
        ("Infosys 6 mahine ka signal bataiye", "analyze_stock", "infosys"),
        ("aaj sabse zyada kaun badh raha hai", "market_gainers", None),
        ("today top gainers dikhao", "market_gainers", None),
        ("aaj sabse zyada kaun gir raha hai", "market_losers", None),
        ("aaj ke bullish signal dikhao", "market_signals", None),
        ("meri watchlist kholo", "open_watchlist", None),
    ]
    for phrase, expected_intent, expected_sym in cases:
        parsed = voice_intent.rule_parse_intent(phrase)
        assert parsed.intent == expected_intent, f"Failed on: {phrase}"
        if expected_sym is not None:
            assert parsed.symbol_text == expected_sym


def test_local_vader_and_hinglish_sentiment_scorer() -> None:
    s_pos, ev_pos, _ = sentiment.score_headline_local("TCS wins record cloud order and profit surges")
    assert s_pos > 0.3
    assert ev_pos == "results" or ev_pos == "order"

    s_neg, ev_neg, _ = sentiment.score_headline_local("SEBI probe over fraud and heavy penalty")
    assert s_neg < -0.4
    assert ev_neg == "fraud"

    s_negated, _, _ = sentiment.score_headline_local("Company reports no growth and weak margins")
    assert s_negated < 0

    s_hi, _, _ = sentiment.score_headline_local("Reliance ke munafe mein tezi aur badhotari")
    assert s_hi > 0.3


def test_health_llm_endpoint_exposes_no_keys() -> None:
    resp = client.get("/api/v1/health/llm")
    assert resp.status_code == 200
    data = resp.json()
    assert "provider_order" in data
    assert "last_provider_used" in data
    assert "providers" in data
    raw_text = json.dumps(data).lower()
    assert "api_key" not in raw_text
    assert "secret" not in raw_text
