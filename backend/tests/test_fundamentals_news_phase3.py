from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
import pandas as pd

from app.main import app
from app.services import fundamentals, market_data, news

client = TestClient(app)


def test_fundamentals_handles_missing_fields_as_null() -> None:
    mock_info = {
        "trailingPE": 26.5,
        "priceToBook": 10.2,
        "returnOnEquity": 0.42,
        "debtToEquity": 15.0,
        "profitMargins": 0.19,
        "revenueGrowth": 0.08,
        "heldPercentInsiders": 0.72,
    }
    with (
        patch.object(market_data, "_fetch_info_sync", return_value=(mock_info, "2026-12-17T12:00:00+05:30")),
        patch.object(fundamentals, "_fetch_statement_fallbacks_sync", return_value={"roce": None}),
    ):
        resp = client.get("/api/v1/stocks/TCS.NS/fundamentals")
        assert resp.status_code == 200
        body = resp.json()
        assert body["pe_ratio"] == 26.5
        assert body["debt_to_equity"] == 0.15
        assert body["roce_pct"] is None
        roce_metric = next(m for m in body["metrics"] if m["key"] == "roce_pct")
        assert roce_metric["rating"] == "not available"
        assert roce_metric["value"] is None


def test_news_endpoint_sentiment_and_price_reaction() -> None:
    idx = pd.date_range("2026-11-20", periods=30, freq="B")
    df = pd.DataFrame(
        {
            "Open": [100.0 + i for i in range(30)],
            "High": [102.0 + i for i in range(30)],
            "Low": [99.0 + i for i in range(30)],
            "Close": [100.0 + i for i in range(30)],
            "Volume": [100000] * 30,
        },
        index=idx,
    )
    rss_entries = [
        {
            "title": "TCS wins major cloud order worth $500M - Economic Times",
            "published": "Mon, 23 Nov 2026 09:00:00 GMT",
            "link": "https://example.com/news1",
        },
        {
            "title": "SEBI probe warning weighs on midcap IT stock - Mint",
            "published": "Tue, 24 Nov 2026 10:00:00 GMT",
            "link": "https://example.com/news2",
        },
    ]
    with (
        patch.object(news, "_fetch_rss_entries", AsyncMock(return_value=rss_entries)),
        patch.object(market_data, "_download_daily_window_sync", return_value=(df, "2026-12-17T12:00:00+05:30")),
    ):
        news._news_cache.clear()
        resp = client.get("/api/v1/stocks/TCS.NS/news")
        assert resp.status_code == 200
        data = resp.json()
        assert data["data_available"] is True
        assert len(data["items"]) == 2
        assert data["items"][0]["sentiment"] > 0
        assert data["items"][0]["event_type"] == "order"
        assert data["items"][0]["move_1d_pct"] is not None
        assert data["items"][1]["sentiment"] < 0
        assert data["items"][1]["event_type"] == "regulatory"
