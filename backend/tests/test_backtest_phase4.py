from unittest.mock import patch
from fastapi.testclient import TestClient
import numpy as np
import pandas as pd

from app.main import app
from app.schemas.backtest import StrategyEnum
from app.services import backtest, market_data

client = TestClient(app)


def _make_5y_df(days: int = 1200) -> pd.DataFrame:
    idx = pd.date_range("2022-01-01", periods=days, freq="B")
    trend = np.linspace(100.0, 260.0, days)
    cycle = 18.0 * np.sin(np.linspace(0, 16 * np.pi, days))
    close = trend + cycle
    return pd.DataFrame(
        {
            "Open": close - 0.5,
            "High": close + 1.5,
            "Low": close - 1.5,
            "Close": close,
            "Volume": np.full(days, 1_000_000, dtype=int),
        },
        index=idx,
    )


def test_all_four_strategies_and_train_test_split() -> None:
    df = _make_5y_df()
    with patch.object(
        market_data, "_download_daily_window_sync", return_value=(df, "2026-12-17T12:00:00+05:30")
    ):
        backtest._bt_cache.clear()
        for strat in StrategyEnum:
            resp = client.get("/api/v1/stocks/TCS.NS/backtest", params={"strategy": strat.value})
            assert resp.status_code == 200
            data = resp.json()
            assert data["data_available"] is True
            assert data["fees_pct"] == 0.1
            assert "Past performance" in data["warning"]
            assert data["train_period"]["label"] == "Train (70%)"
            assert data["test_period"]["label"] == "Test (30%)"
            assert len(data["equity_curve"]) > 10
            assert len(data["growth_history"]["yearly_returns"]) >= 3


def test_invalid_strategy_returns_422() -> None:
    resp = client.get("/api/v1/stocks/TCS.NS/backtest", params={"strategy": "magic_ai"})
    assert resp.status_code == 422
