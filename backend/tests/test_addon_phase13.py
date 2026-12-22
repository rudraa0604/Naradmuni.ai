import asyncio
import json
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
import numpy as np
import pandas as pd
from pydantic import BaseModel

from app.core.config import Settings
from app.db import init_db
from app.main import app
from app.schemas.backtest import StrategyEnum
from app.services import ai_verdict, analysis, fundamentals, market_data, news, scanner, scoring
from app.services.llm import generate_json_with_meta, reset_llm_state
from app.services.llm.guards import numbers_grounded_in_input

init_db()
client = TestClient(app)


class _Out(BaseModel):
    label: str
    summary: str


def _settings(**kw) -> Settings:
    base = {
        "llm_providers": "gemini,cerebras,groq,openrouter,cloudflare,nvidia,mistral,huggingface,rules",
        "llm_daily_soft_limit": 200,
        "llm_rpm_limit": 50,
        "llm_crosscheck": False,
        "gemini_api_key": "",
        "gemini_model": "gemini-4-hydrogen",
        "groq_api_key": "",
        "groq_model": "llama-3.3-70b-versatile",
        "cerebras_api_key": "",
        "cerebras_model": "llama3.1-8b",
        "openrouter_api_key": "",
        "openrouter_model": "meta-llama/llama-3.3-70b-instruct:free",
        "mistral_api_key": "",
        "mistral_model": "mistral-small-latest",
        "mistral_allowed": False,
    }
    base.update(kw)
    return Settings(**base)


def test_task_routing_and_key_rotation() -> None:
    reset_llm_state()
    s = _settings(groq_api_key="g1,g2", cerebras_api_key="c1", gemini_api_key="gem1")
    seen_keys: list[str] = []
    seen_providers: list[str] = []

    async def fake_invoke(provider, settings, system, user):
        from app.services.llm.service import _next_rotated_key

        k = _next_rotated_key(provider, settings)
        seen_providers.append(provider)
        seen_keys.append(k)
        return json.dumps({"label": "Bullish", "summary": "Ok"})

    with (
        patch("app.services.llm.service.get_settings", return_value=s),
        patch("app.services.llm.service._invoke_provider", side_effect=fake_invoke),
    ):
        # voice_intent routes to groq first
        _, p1 = asyncio.run(generate_json_with_meta("sys", "u1", _Out, task="voice_intent"))
        _, p2 = asyncio.run(generate_json_with_meta("sys", "u2", _Out, task="voice_intent"))
        # verdict routes to gemini first
        _, p3 = asyncio.run(generate_json_with_meta("sys", "u3", _Out, task="verdict"))
        assert p1 == "groq"
        assert p2 == "groq"
        assert p3 == "gemini"
        assert seen_keys[:2] == ["g1", "g2"]


def test_circuit_breaker_opens_after_three_failures() -> None:
    reset_llm_state()
    s = _settings(groq_api_key="g1", cerebras_api_key="c1")
    calls: list[str] = []

    async def fake_invoke(provider, settings, system, user):
        calls.append(provider)
        if provider == "groq":
            raise RuntimeError("upstream down")
        return json.dumps({"label": "Neutral", "summary": "Cerebras ok"})

    with (
        patch("app.services.llm.service.get_settings", return_value=s),
        patch("app.services.llm.service._invoke_provider", side_effect=fake_invoke),
    ):
        for _ in range(3):
            _, p = asyncio.run(generate_json_with_meta("sys", "u", _Out, task="voice_intent"))
            assert p == "cerebras"
        # 4th call skips groq immediately because circuit is open
        calls.clear()
        _, p4 = asyncio.run(generate_json_with_meta("sys", "u", _Out, task="voice_intent"))
        assert p4 == "cerebras"
        assert "groq" not in calls


def test_mistral_blocked_unless_allowed_and_public_only() -> None:
    reset_llm_state()
    s_blocked = _settings(
        llm_routes=json.dumps({"verdict": ["mistral", "rules"]}),
        mistral_api_key="m1",
        mistral_allowed=False,
    )
    with patch("app.services.llm.service.get_settings", return_value=s_blocked):
        _, p = asyncio.run(generate_json_with_meta("sys", "u", _Out, task="verdict"))
        assert p == "rules"

    s_allowed = _settings(
        llm_routes=json.dumps({"verdict": ["mistral", "rules"]}),
        mistral_api_key="m1",
        mistral_allowed=True,
    )
    with (
        patch("app.services.llm.service.get_settings", return_value=s_allowed),
        patch(
            "app.services.llm.service._invoke_provider",
            AsyncMock(return_value=json.dumps({"label": "Bullish", "summary": "Mistral ok"})),
        ),
    ):
        # Private data still blocked
        _, p_priv = asyncio.run(
            generate_json_with_meta("sys", "u", _Out, task="verdict", public_data_only=False)
        )
        assert p_priv == "rules"
        # Public data allowed
        _, p_pub = asyncio.run(
            generate_json_with_meta("sys", "u", _Out, task="verdict", public_data_only=True)
        )
        assert p_pub == "mistral"


def test_number_check_pass_and_fail() -> None:
    inp = {"price": 2450.5, "score": 72, "rsi14": 58.3, "support": [2380.0]}
    ok, bad = numbers_grounded_in_input(
        ["Price is 2451 with score 72 and support 2380."],
        inp,
    )
    assert ok is True
    assert bad == []

    ok2, bad2 = numbers_grounded_in_input(
        ["Price will hit 9999 with 87% certainty."],
        inp,
    )
    assert ok2 is False
    assert 9999.0 in bad2


def test_crosscheck_disagreement_lowers_confidence() -> None:
    reset_llm_state()
    s = _settings(llm_crosscheck=True, gemini_api_key="gem1", groq_api_key="g1")

    from app.schemas.backtest import BacktestResponse, GrowthHistory, PeriodStats
    from app.schemas.fundamentals_news import FundamentalsResponse, NewsResponse
    from app.schemas.stocks import StockOverviewResponse
    from app.schemas.technicals import (
        LatestIndicators,
        PlainTechnicalNotes,
        SupportResistanceLevels,
        TechnicalsResponse,
    )

    ov = StockOverviewResponse(symbol="TCS.NS", name="TCS", price=3900.0, as_of="2026-12-17T12:00:00+05:30")
    tech = TechnicalsResponse(
        symbol="TCS.NS",
        latest=LatestIndicators(close=3900.0, rsi14=56.0, trend_state="Uptrend"),
        series=[],
        patterns=[],
        levels=SupportResistanceLevels(support=[3750.0], resistance=[4050.0]),
        notes=PlainTechnicalNotes(rsi="Healthy", macd="Up", trend="Uptrend", bollinger="Upper", volume="Normal"),
        as_of="2026-12-17T12:00:00+05:30",
    )
    fund = FundamentalsResponse(symbol="TCS.NS", name="TCS", pe_ratio=24.0, roe_pct=35.0, as_of="2026-12-17T12:00:00+05:30")
    nw = NewsResponse(symbol="TCS.NS", as_of="2026-12-17T12:00:00+05:30")
    ps = PeriodStats(label="Test", start_date="2025-01-01", end_date="2026-01-01", total_return_pct=12.0, buy_hold_return_pct=9.0, num_trades=3, max_drawdown_pct=10.0, beats_buy_hold=True)
    bt = BacktestResponse(symbol="TCS.NS", strategy=StrategyEnum.SMA_CROSSOVER, strategy_label="SMA", full_period=ps, train_period=ps, test_period=ps, growth_history=GrowthHistory(), as_of="2026-12-17T12:00:00+05:30")
    comp = scoring.ComputedScore(
        score=70,
        label="Bullish",
        confidence="High",
        breakdown=scoring.ScoreBreakdown(technical=28, fundamental=22, news=12, backtest=8),
        data_coverage_pct=92.0,
        bullish_factors=["Trend is up."],
        risk_factors=["Market fluctuates."],
        invalidation="Close below 3750.",
    )

    first_resp = {
        "label": "Bullish",
        "confidence": "High",
        "summary": "TCS scores 70 with Bullish signal at 3900.",
        "reasons_for": ["Uptrend at 3900.", "ROE is 35%.", "Backtest gained 12%."],
        "risks": ["P/E is 24.", "Support sits at 3750.", "Market moves daily."],
        "invalidation": "Close below 3750.",
        "plain_explainers": {"rsi": "RSI 56.", "macd": "Positive.", "trend": "Uptrend."},
    }
    second_resp = dict(first_resp, label="Bearish", summary="TCS looks Bearish at 3900.")

    with (
        patch("app.services.ai_verdict.get_settings", return_value=s),
        patch(
            "app.services.ai_verdict.generate_json_with_meta",
            AsyncMock(side_effect=[(first_resp, "gemini"), (second_resp, "cerebras")]),
        ),
    ):
        verdict = asyncio.run(ai_verdict.generate_verdict(comp, ov, tech, fund, nw, bt))
        assert verdict.confidence == "Low"
        assert any("disagreed" in r.lower() for r in verdict.risks)


def test_price_mismatch_warning_and_data_quality() -> None:
    idx = pd.date_range(end=pd.Timestamp.now(tz="Asia/Kolkata").normalize(), periods=5, freq="B")
    df = pd.DataFrame(
        {
            "Open": [100.0] * 5,
            "High": [102.0] * 5,
            "Low": [99.0] * 5,
            "Close": [100.0] * 5,
            "Volume": [100000] * 5,
        },
        index=idx,
    )
    info = {"currentPrice": 100.0, "previousClose": 99.0, "marketCap": 1000000000}

    now_iso = market_data.ist_now_iso()
    with (
        patch.object(market_data, "_download_history_sync", return_value=(df, now_iso)),
        patch.object(market_data, "_fetch_info_sync", return_value=(info, now_iso)),
        patch.object(market_data, "_fetch_nse_price_sync", return_value=105.0),
    ):
        market_data._quote_cache.clear()
        resp = client.get("/api/v1/stocks/TCS.NS/overview")
        assert resp.status_code == 200
        body = resp.json()
        assert body["data_mismatch_warning"] is not None
        assert body["data_quality"] == "partial"


def test_simple_mode_ask_compare_and_morning_brief() -> None:
    idx = pd.date_range("2022-01-01", periods=1200, freq="B")
    close = np.linspace(100.0, 220.0, 1200)
    df = pd.DataFrame(
        {"Open": close - 0.5, "High": close + 1.0, "Low": close - 1.0, "Close": close, "Volume": [500_000] * 1200},
        index=idx,
    )
    info = {
        "currentPrice": 220.0,
        "previousClose": 218.0,
        "marketCap": 500000000000,
        "trailingPE": 21.0,
        "returnOnEquity": 0.20,
        "debtToEquity": 20.0,
        "profitMargins": 0.14,
        "revenueGrowth": 0.12,
        "earningsGrowth": 0.15,
        "heldPercentInsiders": 0.50,
    }
    with (
        patch("app.services.llm.service.get_settings", return_value=_settings()),
        patch.object(market_data, "_download_history_sync", return_value=(df.tail(252), "2026-12-17T12:00:00+05:30")),
        patch.object(market_data, "_download_daily_window_sync", return_value=(df, "2026-12-17T12:00:00+05:30")),
        patch.object(market_data, "_fetch_info_sync", return_value=(info, "2026-12-17T12:00:00+05:30")),
        patch.object(market_data, "_fetch_nse_price_sync", return_value=220.0),
        patch.object(fundamentals, "_fetch_statement_fallbacks_sync", return_value={"roce": 22.0}),
        patch.object(news, "_fetch_rss_entries", AsyncMock(return_value=[])),
    ):
        analysis._analysis_cache.clear()
        market_data._quote_cache.clear()
        news._news_cache.clear()

        r_simple = client.get("/api/v1/stocks/TCS.NS/analysis", params={"simple": "true", "lang": "hi"})
        assert r_simple.status_code == 200
        assert r_simple.json()["label"] in ("Bullish", "Neutral", "Bearish")

        r_ask = client.post("/api/v1/stocks/TCS.NS/ask", json={"question": "What are the main risks?", "simple": True, "lang": "en"})
        assert r_ask.status_code == 200
        assert r_ask.json()["provider_used"] == "rules"

        r_cmp = client.get("/api/v1/stocks/compare", params={"a": "TCS.NS", "b": "INFY.NS"})
        assert r_cmp.status_code == 200
        assert r_cmp.json()["stock_a"]["symbol"] == "TCS.NS"
        assert r_cmp.json()["stock_b"]["symbol"] == "INFY.NS"

        r_brief = client.get("/api/v1/market/brief")
        assert r_brief.status_code == 200
        assert "headline" in r_brief.json()
