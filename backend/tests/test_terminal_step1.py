from __future__ import annotations

import asyncio
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.terminal.data.adapters import BaseMarketAdapter
from app.terminal.data.instruments import search_instruments
from app.terminal.data.models import MarketType, TerminalCandle, TerminalQuoteResponse, utc_now_iso
from app.terminal.data.quality import inspect_candles
from app.terminal.data.resilience import ProviderBudget, RateLimitExceededError, redact_secrets
from app.terminal.data.router import MarketDataRouter

client = TestClient(app)


class FailingAdapter(BaseMarketAdapter):
    name = "fake_primary"
    supported_markets = ("CRYPTO",)
    per_minute_limit = 60

    async def get_candles(self, symbol: str, market: MarketType, timeframe: str, range_key: str) -> list[TerminalCandle]:
        raise RuntimeError("Simulated primary failure")

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        raise RuntimeError("Simulated primary quote failure")


class GoodBackupAdapter(BaseMarketAdapter):
    name = "fake_backup"
    supported_markets = ("CRYPTO",)
    per_minute_limit = 60

    async def get_candles(self, symbol: str, market: MarketType, timeframe: str, range_key: str) -> list[TerminalCandle]:
        now = utc_now_iso()
        return [
            TerminalCandle(
                symbol="BTCUSDT",
                exchange="BACKUP",
                asset_class="crypto",
                timeframe=timeframe,
                timestamp="2026-12-19T10:00:00+00:00",
                open=100.0,
                high=105.0,
                low=99.0,
                close=104.0,
                volume=10.0,
                currency="USDT",
                source=self.name,
                data_state="LIVE",
                delay_seconds=0,
                as_of=now,
            )
        ]

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        return TerminalQuoteResponse(
            symbol="BTCUSDT",
            market="CRYPTO",
            exchange="BACKUP",
            asset_class="crypto",
            price=104.0,
            currency="USDT",
            source=self.name,
            data_state="LIVE",
            delay_seconds=0,
            as_of=utc_now_iso(),
        )


class MissingKeyAdapter(BaseMarketAdapter):
    name = "fake_missing_key"
    supported_markets = ("CRYPTO",)
    requires_key = True

    def is_configured(self) -> bool:
        return False


def test_failover_switches_to_backup_and_logs_switch():
    router = MarketDataRouter()
    router.register_adapter(FailingAdapter())
    router.register_adapter(MissingKeyAdapter())
    router.register_adapter(GoodBackupAdapter())
    router.configure_market_priority("CRYPTO", ["fake_missing_key", "fake_primary", "fake_backup"])

    resp = asyncio.run(router.get_candles("BTCUSDT", "CRYPTO", timeframe="1h", range_key="1d"))
    assert resp.source == "fake_backup"
    assert resp.switched_from == "fake_primary"
    assert resp.data_state == "LIVE"
    assert len(router.switch_log) >= 1


def test_all_providers_down_returns_unavailable_with_cached_data():
    router = MarketDataRouter()
    router.register_adapter(GoodBackupAdapter())
    router.configure_market_priority("CRYPTO", ["fake_backup"])

    first = asyncio.run(router.get_candles("BTCUSDT", "CRYPTO", timeframe="1h", range_key="1d"))
    assert first.source == "fake_backup"
    assert first.cached is False

    # Now switch priority to failing only -> should serve cached data with UNAVAILABLE state & age
    router.register_adapter(FailingAdapter())
    router.configure_market_priority("CRYPTO", ["fake_primary"])
    second = asyncio.run(router.get_candles("BTCUSDT", "CRYPTO", timeframe="1h", range_key="1d"))
    assert second.data_state == "UNAVAILABLE"
    assert second.cached is True
    assert second.cache_age_seconds is not None
    assert len(second.candles) == 1


def test_all_providers_down_without_cache_no_crash():
    router = MarketDataRouter()
    router.register_adapter(FailingAdapter())
    router.configure_market_priority("CRYPTO", ["fake_primary"])

    resp = asyncio.run(router.get_candles("ETHUSDT", "CRYPTO", timeframe="1h", range_key="1d"))
    assert resp.data_state == "UNAVAILABLE"
    assert resp.source == "none"
    assert resp.candles == []


def test_quality_checks_flag_duplicates_gaps_invalid_ohlc_and_outliers():
    now = utc_now_iso()
    candles = [
        # Valid candle
        TerminalCandle(symbol="BTCUSDT", exchange="TEST", asset_class="crypto", timeframe="1h",
                       timestamp="2026-12-19T00:00:00+00:00", open=100, high=105, low=99, close=102, volume=10,
                       currency="USDT", source="test", data_state="LIVE", as_of=now),
        # Duplicate timestamp
        TerminalCandle(symbol="BTCUSDT", exchange="TEST", asset_class="crypto", timeframe="1h",
                       timestamp="2026-12-19T00:00:00+00:00", open=100, high=105, low=99, close=102, volume=10,
                       currency="USDT", source="test", data_state="LIVE", as_of=now),
        # Invalid OHLC (high < low)
        TerminalCandle(symbol="BTCUSDT", exchange="TEST", asset_class="crypto", timeframe="1h",
                       timestamp="2026-12-19T01:00:00+00:00", open=102, high=98, low=105, close=103, volume=10,
                       currency="USDT", source="test", data_state="LIVE", as_of=now),
        # Large gap (5 hours later) + large outlier jump (>45%)
        TerminalCandle(symbol="BTCUSDT", exchange="TEST", asset_class="crypto", timeframe="1h",
                       timestamp="2026-12-19T06:00:00+00:00", open=200, high=210, low=195, close=205, volume=12,
                       currency="USDT", source="test", data_state="LIVE", as_of=now),
    ]
    cleaned, report = inspect_candles(candles, market="CRYPTO", timeframe="1h")
    assert len(cleaned) == 2
    assert report.duplicates_found == 1
    assert report.invalid_ohlc_found == 1
    assert report.gaps_found == 1
    assert report.outliers_found == 1


def test_rate_limiter_blocks_over_limit_calls():
    budget = ProviderBudget(per_minute=2, per_day=5)
    budget.consume()
    budget.consume()
    assert budget.allow() is False
    with pytest.raises(RateLimitExceededError):
        budget.consume()


def test_redact_secrets_strips_api_keys_from_urls():
    msg = "Client error for url 'https://api.example.com/v1?symbol=AAPL&apikey=SECRET123&token=TOK456'"
    clean = redact_secrets(msg)
    assert "SECRET123" not in clean
    assert "TOK456" not in clean
    assert "apikey=REDACTED" in clean
    assert "token=REDACTED" in clean


def test_instrument_master_and_api_validation():
    in_hits = search_instruments("NIFTY", market="IN")
    assert any(item["symbol"] == "^NSEI" for item in in_hits)

    crypto_hits = search_instruments("BTC", market="CRYPTO")
    assert any(item["symbol"] == "BTCUSDT" for item in crypto_hits)

    global_hits = search_instruments("AAPL", market="GLOBAL")
    assert any(item["symbol"] == "AAPL" for item in global_hits)

    bad_sym = client.get("/api/v1/terminal/data/candles?symbol=BAD$SYM!&market=IN&timeframe=1d&range=1y")
    assert bad_sym.status_code == 422

    bad_tf = client.get("/api/v1/terminal/data/candles?symbol=RELIANCE.NS&market=IN&timeframe=99x&range=1y")
    assert bad_tf.status_code == 422


def test_categorized_instrument_catalog_endpoint():
    resp = client.get("/api/v1/terminal/data/catalog")
    assert resp.status_code == 200
    cats = resp.json()["categories"]
    ids = {c["id"] for c in cats}
    assert {
        "india_options",
        "india_stocks",
        "global_indices",
        "global_stocks",
        "commodities",
        "forex",
        "crypto",
    }.issubset(ids)
    # Gold & Silver present under commodities
    comm = next(c for c in cats if c["id"] == "commodities")
    comm_syms = {item["symbol"] for item in comm["items"]}
    assert "GC=F" in comm_syms and "SI=F" in comm_syms
    # Bank Nifty & Nifty 50 present under Indian Options & Indices
    ind_opt = next(c for c in cats if c["id"] == "india_options")
    opt_syms = {item["symbol"] for item in ind_opt["items"]}
    assert "^NSEI" in opt_syms and "^NSEBANK" in opt_syms
