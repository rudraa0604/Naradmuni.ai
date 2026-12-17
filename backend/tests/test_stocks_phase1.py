from unittest.mock import patch
from fastapi.testclient import TestClient
import pandas as pd

from app.main import app
from app.services import market_data, symbols

client = TestClient(app)


def test_search_tata_mot_returns_tata_motors() -> None:
    resp = client.get("/api/v1/stocks/search", params={"q": "tata mot"})
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["results"]) >= 1
    top_names = [r["name"].lower() for r in data["results"][:3]]
    assert any("tata motors" in name for name in top_names)


def test_search_hindi_alias_returns_tata_motors() -> None:
    resp = client.get("/api/v1/stocks/search", params={"q": "टाटा मोटर्स"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["results"][0]["symbol"] == "TMPV.NS"


def test_search_tcs_returns_tcs() -> None:
    resp = client.get("/api/v1/stocks/search", params={"q": "tcs"})
    assert resp.status_code == 200
    assert resp.json()["results"][0]["symbol"] == "TCS.NS"


def test_bad_symbol_returns_422_generic() -> None:
    for bad in ["TCS;DROP", "bad$sym", "A" * 25]:
        resp = client.get(f"/api/v1/stocks/{bad}/overview")
        assert resp.status_code == 422
        assert "traceback" not in resp.text.lower()


def test_bad_period_and_interval_returns_422() -> None:
    resp = client.get("/api/v1/stocks/TCS.NS/history", params={"period": "100Y"})
    assert resp.status_code == 422
    resp2 = client.get(
        "/api/v1/stocks/TCS.NS/history",
        params={"period": "5Y", "interval": "5m"},
    )
    assert resp2.status_code == 422


def test_overview_and_history_with_mocked_yfinance() -> None:
    idx = pd.date_range("2026-11-01", periods=5, freq="D", tz="Asia/Kolkata")
    df = pd.DataFrame(
        {
            "Open": [3900.0, 3920.0, 3950.0, 3940.0, 3980.0],
            "High": [3940.0, 3960.0, 3990.0, 3985.0, 4020.0],
            "Low": [3890.0, 3910.0, 3935.0, 3920.0, 3970.0],
            "Close": [3925.0, 3950.0, 3945.0, 3975.0, 4010.0],
            "Volume": [1200000, 1350000, 1100000, 1400000, 1600000],
        },
        index=idx,
    )
    mock_info = {
        "currentPrice": 4010.0,
        "previousClose": 3975.0,
        "open": 3980.0,
        "dayHigh": 4020.0,
        "dayLow": 3970.0,
        "volume": 1600000,
        "marketCap": 14500000000000,
        "fiftyTwoWeekHigh": 4300.0,
        "fiftyTwoWeekLow": 3400.0,
        "currency": "INR",
    }

    with (
        patch.object(market_data, "_download_history_sync", return_value=(df, "2026-12-17T10:30:00+05:30")),
        patch.object(market_data, "_fetch_info_sync", return_value=(mock_info, "2026-12-17T10:30:00+05:30")),
    ):
        market_data._quote_cache.clear()
        ov = client.get("/api/v1/stocks/TCS.NS/overview")
        assert ov.status_code == 200
        ov_data = ov.json()
        assert ov_data["symbol"] == "TCS.NS"
        assert ov_data["price"] == 4010.0
        assert ov_data["change"] == 35.0
        assert ov_data["as_of"]

        hist = client.get("/api/v1/stocks/TCS.NS/history", params={"period": "1M"})
        assert hist.status_code == 200
        hist_data = hist.json()
        assert hist_data["data_available"] is True
        assert len(hist_data["bars"]) == 5
        assert hist_data["bars"][-1]["close"] == 4010.0
