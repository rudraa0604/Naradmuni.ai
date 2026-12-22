import json
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
import numpy as np
import pandas as pd

from app.main import app
from app.schemas.analysis import DISCLAIMER_TEXT
from app.services import ai_verdict, analysis, fundamentals, market_data, news

client = TestClient(app)


def _sample_df(days: int = 1200) -> pd.DataFrame:
    idx = pd.date_range("2022-01-01", periods=days, freq="B")
    close = np.linspace(100.0, 240.0, days) + 10.0 * np.sin(np.linspace(0, 12 * np.pi, days))
    return pd.DataFrame(
        {
            "Open": close - 0.5,
            "High": close + 1.5,
            "Low": close - 1.5,
            "Close": close,
            "Volume": np.full(days, 1_500_000, dtype=int),
        },
        index=idx,
    )


def test_full_analysis_contract_and_guardrail() -> None:
    df = _sample_df()
    mock_info = {
        "currentPrice": 245.0,
        "previousClose": 240.0,
        "open": 241.0,
        "dayHigh": 246.0,
        "dayLow": 239.0,
        "volume": 1_800_000,
        "marketCap": 500000000000,
        "fiftyTwoWeekHigh": 260.0,
        "fiftyTwoWeekLow": 150.0,
        "trailingPE": 18.0,
        "priceToBook": 2.8,
        "returnOnEquity": 0.22,
        "debtToEquity": 25.0,
        "profitMargins": 0.14,
        "revenueGrowth": 0.15,
        "earningsGrowth": 0.18,
        "heldPercentInsiders": 0.55,
    }
    rss_entries = [
        {
            "title": "TCS wins new cloud contract - Economic Times",
            "published": "Wed, 16 Dec 2026 09:00:00 GMT",
            "link": "https://example.com/1",
        }
    ]
    with (
        patch("app.services.llm.service.get_settings", return_value=__import__("app.core.config", fromlist=["Settings"]).Settings(gemini_api_key="")),
        patch.object(market_data, "_download_history_sync", return_value=(df.tail(252), "2026-12-17T12:00:00+05:30")),
        patch.object(market_data, "_download_daily_window_sync", return_value=(df, "2026-12-17T12:00:00+05:30")),
        patch.object(market_data, "_fetch_info_sync", return_value=(mock_info, "2026-12-17T12:00:00+05:30")),
        patch.object(fundamentals, "_fetch_statement_fallbacks_sync", return_value={"roce": 24.0}),
        patch.object(news, "_fetch_rss_entries", AsyncMock(return_value=rss_entries)),
    ):
        analysis._analysis_cache.clear()
        market_data._quote_cache.clear()
        news._news_cache.clear()
        resp = client.get("/api/v1/stocks/TCS.NS/analysis")
        assert resp.status_code == 200
        body = resp.json()
        assert 0 <= body["score"] <= 100
        assert body["label"] in ("Bullish", "Neutral", "Bearish")
        assert len(body["reasons_for"]) == 3
        assert len(body["risks"]) == 3
        assert body["disclaimer"] == DISCLAIMER_TEXT
        assert body["breakdown"]["technical"] <= 40
        assert body["breakdown"]["fundamental"] <= 30
        assert body["breakdown"]["news"] <= 20
        assert body["breakdown"]["backtest"] <= 10

        # Guardrail check on verdict text
        verdict_text = json.dumps(
            {
                "summary": body["summary"],
                "reasons_for": body["reasons_for"],
                "risks": body["risks"],
                "invalidation": body["invalidation"],
            }
        )
        assert not ai_verdict.contains_banned_language(verdict_text)


def test_low_data_coverage_returns_not_enough_data() -> None:
    short_df = _sample_df(days=10)
    with (
        patch.object(market_data, "_download_history_sync", return_value=(short_df, "2026-12-17T12:00:00+05:30")),
        patch.object(market_data, "_download_daily_window_sync", return_value=(short_df, "2026-12-17T12:00:00+05:30")),
        patch.object(market_data, "_fetch_info_sync", return_value=({}, "2026-12-17T12:00:00+05:30")),
        patch.object(fundamentals, "_fetch_statement_fallbacks_sync", return_value={}),
        patch.object(news, "_fetch_rss_entries", AsyncMock(return_value=[])),
    ):
        analysis._analysis_cache.clear()
        market_data._quote_cache.clear()
        news._news_cache.clear()
        resp = client.get("/api/v1/stocks/INFY.NS/analysis")
        assert resp.status_code == 200
        body = resp.json()
        assert body["data_coverage_pct"] < 60.0
        assert body["label"] == "Not enough data"


def test_guardrail_detector_catches_banned_phrases() -> None:
    assert ai_verdict.contains_banned_language("You should buy now for sure profit")
    assert ai_verdict.contains_banned_language("Guaranteed multi-bagger, sell now later")
    assert not ai_verdict.contains_banned_language("Bullish signal backed by strong volume.")
