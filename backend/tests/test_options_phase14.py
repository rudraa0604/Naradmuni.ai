from __future__ import annotations

from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
import numpy as np
import pandas as pd

from app.main import app
from app.schemas.analysis import DISCLAIMER_TEXT
from app.schemas.fundamentals_news import NewsResponse
from app.schemas.options import GlobalCueItem
from app.schemas.stocks import OHLCVBar, PeriodEnum, StockHistoryResponse, StockOverviewResponse
from app.services import market_data, news, options_data
from app.services.llm.guards import contains_banned_language

client = TestClient(app)


def test_options_universe_contains_indices_and_fno_stocks() -> None:
    r = client.get("/api/v1/options/universe")
    assert r.status_code == 200
    body = r.json()
    idx_syms = {x["symbol"] for x in body["indices"]}
    assert {"NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "SENSEX", "INDIAVIX"} <= idx_syms
    assert len(body["fno_stocks"]) >= 40


def test_option_chain_parser_computes_pcr_and_max_pain() -> None:
    raw = {
        "records": {
            "expiryDates": ["26-Dec-2026"],
            "underlyingValue": 24500.0,
            "data": [
                {
                    "strikePrice": 24400,
                    "expiryDate": "26-Dec-2026",
                    "CE": {"openInterest": 1000, "impliedVolatility": 14.0, "lastPrice": 190.0},
                    "PE": {"openInterest": 5000, "impliedVolatility": 15.2, "lastPrice": 85.0},
                },
                {
                    "strikePrice": 24500,
                    "expiryDate": "26-Dec-2026",
                    "CE": {"openInterest": 3000, "impliedVolatility": 13.8, "lastPrice": 130.0},
                    "PE": {"openInterest": 4000, "impliedVolatility": 14.1, "lastPrice": 125.0},
                },
                {
                    "strikePrice": 24600,
                    "expiryDate": "26-Dec-2026",
                    "CE": {"openInterest": 6000, "impliedVolatility": 13.2, "lastPrice": 75.0},
                    "PE": {"openInterest": 1500, "impliedVolatility": 14.5, "lastPrice": 180.0},
                },
            ],
        }
    }
    parsed = options_data._parse_nse_option_chain(raw, "NIFTY", "2026-12-17T12:00:00+05:30")
    assert parsed is not None
    assert parsed.pcr == round((5000 + 4000 + 1500) / (1000 + 3000 + 6000), 2)
    assert parsed.max_pain == 24500.0
    assert parsed.call_resistance_strikes[0] == 24600.0
    assert parsed.put_support_strikes[0] == 24400.0


def test_options_analysis_endpoint_sebi_safe_no_buy_sell() -> None:
    idx_d = pd.date_range("2026-07-01", periods=90, freq="B")
    close = np.linspace(23800.0, 24600.0, 90)
    daily_df = pd.DataFrame(
        {
            "Open": close - 30.0,
            "High": close + 65.0,
            "Low": close - 55.0,
            "Close": close,
            "Volume": np.zeros(90),
        },
        index=idx_d,
    )
    idx_5m = pd.date_range("2026-12-17 09:15", periods=40, freq="5min")
    c5 = np.linspace(24520.0, 24620.0, 40)
    df5 = pd.DataFrame(
        {
            "Open": c5 - 8.0,
            "High": c5 + 14.0,
            "Low": c5 - 12.0,
            "Close": c5,
            "Volume": np.zeros(40),
        },
        index=idx_5m,
    )

    ov = StockOverviewResponse(
        symbol="^NSEI",
        name="NIFTY 50",
        price=24620.0,
        prev_close=24510.0,
        change=110.0,
        change_pct=0.45,
        as_of="2026-12-17T12:00:00+05:30",
    )
    hist = StockHistoryResponse(
        symbol="^NSEI",
        period=PeriodEnum.D1,
        interval="5m",
        bars=[
            OHLCVBar(
                time=str(t)[:16],
                open=float(r["Open"]),
                high=float(r["High"]),
                low=float(r["Low"]),
                close=float(r["Close"]),
                volume=0,
            )
            for t, r in df5.iterrows()
        ],
        as_of="2026-12-17T12:00:00+05:30",
    )
    cues = [
        GlobalCueItem(symbol="^GSPC", name="S&P 500", price=6050.0, change_pct=0.6),
        GlobalCueItem(symbol="^IXIC", name="Nasdaq 100", price=21200.0, change_pct=0.8),
        GlobalCueItem(symbol="^INDIAVIX", name="India VIX", price=14.1, change_pct=-1.2),
    ]

    with (
        patch.object(market_data, "get_overview", AsyncMock(return_value=ov)),
        patch.object(market_data, "get_history", AsyncMock(return_value=hist)),
        patch.object(market_data, "fetch_ohlcv_df", AsyncMock(return_value=(df5, market_data.IntervalEnum.M5, "2026-12-17T12:00:00+05:30"))),
        patch.object(market_data, "fetch_daily_df", AsyncMock(return_value=(daily_df, "2026-12-17T12:00:00+05:30"))),
        patch.object(options_data, "_fetch_global_cues_sync", return_value=cues),
        patch.object(news, "get_news", AsyncMock(return_value=NewsResponse(symbol="^NSEI", as_of="2026-12-17T12:00:00+05:30"))),
        patch.object(
            options_data,
            "_fetch_option_chain_sync",
            return_value=options_data.OptionChainSummary(
                symbol="NIFTY",
                spot_price=24620.0,
                pcr=1.22,
                max_pain=24600.0,
                source_mode="theoretical_model",
                as_of="2026-12-17T12:00:00+05:30",
            ),
        ),
    ):
        resp = client.get("/api/v1/options/NIFTY/analysis?period=1D&lang=en")

    assert resp.status_code == 200
    body = resp.json()
    assert body["instrument"]["symbol"] == "NIFTY"
    assert body["disclaimer"] == DISCLAIMER_TEXT
    assert body["pre_market"]["expected_open_bias"] in {"Gap Up Bias", "Flat / Balanced Open", "Gap Down Bias"}
    setup = body["live_setup"]
    assert setup["bias"] in {"Bullish", "Neutral", "Bearish"}
    assert not contains_banned_language(setup["ai_commentary"])
    assert not contains_banned_language(" ".join(setup["trigger_reasons"]))
