from __future__ import annotations

import asyncio
from collections import deque
import logging
import threading
from typing import Any

from app.terminal.data.adapters import (
    AlphaVantageAdapter,
    BaseMarketAdapter,
    BinanceAdapter,
    BybitAdapter,
    CoinGeckoAdapter,
    ExistingMarketDataAdapter,
    FinnhubAdapter,
    NseUnofficialAdapter,
    OkxAdapter,
    TwelveDataAdapter,
)
from app.terminal.data.models import (
    MarketType,
    QualityReport,
    TerminalCandlesResponse,
    TerminalQuoteResponse,
    utc_now_iso,
)
from app.terminal.data.quality import inspect_candles
from app.terminal.data.resilience import (
    LastGoodCache,
    ProviderBudget,
    ProviderRuntimeState,
    RateLimitExceededError,
    redact_secrets,
)

logger = logging.getLogger("naradmuni.terminal.data")

DEFAULT_PRIORITIES: dict[MarketType, list[str]] = {
    "IN": ["existing_market_data", "twelvedata", "alphavantage", "nse_unofficial"],
    "GLOBAL": ["existing_market_data", "finnhub", "twelvedata", "alphavantage"],
    "CRYPTO": ["binance", "bybit", "okx", "coingecko"],
}


class MarketDataRouter:
    """Priority-based multi-provider router with failover, circuit breakers, rate budgets, and switch log."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.adapters: dict[str, BaseMarketAdapter] = {}
        self.states: dict[str, ProviderRuntimeState] = {}
        self.enabled: dict[str, bool] = {}
        self.priorities: dict[MarketType, list[str]] = {
            k: list(v) for k, v in DEFAULT_PRIORITIES.items()
        }
        self.switch_log: deque[dict[str, Any]] = deque(maxlen=100)
        self.cache = LastGoodCache(max_items=256)
        self._register_defaults()

    def _register_defaults(self) -> None:
        for adapter in (
            ExistingMarketDataAdapter(),
            BinanceAdapter(),
            BybitAdapter(),
            OkxAdapter(),
            CoinGeckoAdapter(),
            TwelveDataAdapter(),
            AlphaVantageAdapter(),
            FinnhubAdapter(),
            NseUnofficialAdapter(),
        ):
            self.register_adapter(adapter)

    def register_adapter(self, adapter: BaseMarketAdapter) -> None:
        with self._lock:
            self.adapters[adapter.name] = adapter
            self.enabled[adapter.name] = adapter.default_enabled
            self.states[adapter.name] = ProviderRuntimeState(
                name=adapter.name,
                budget=ProviderBudget(
                    per_minute=adapter.per_minute_limit,
                    per_day=adapter.per_day_limit,
                ),
            )

    def configure_market_priority(self, market: MarketType, order: list[str]) -> None:
        with self._lock:
            valid = [name for name in order if name in self.adapters]
            if valid:
                self.priorities[market] = valid

    def set_provider_enabled(self, name: str, enabled: bool) -> None:
        with self._lock:
            if name in self.adapters:
                self.enabled[name] = bool(enabled)

    def _record_switch(self, market: MarketType, symbol: str, from_src: str, to_src: str, reason: str) -> None:
        clean_reason = redact_secrets(reason)[:200]
        event = {
            "timestamp": utc_now_iso(),
            "market": market,
            "symbol": symbol,
            "from": from_src,
            "to": to_src,
            "reason": clean_reason,
        }
        with self._lock:
            self.switch_log.appendleft(event)
        logger.warning("terminal data failover %s %s: %s -> %s (%s)", market, symbol, from_src, to_src, clean_reason)

    async def get_candles(
        self,
        symbol: str,
        market: MarketType,
        timeframe: str = "1d",
        range_key: str = "1y",
    ) -> TerminalCandlesResponse:
        cache_key = f"candles:{market}:{symbol.upper()}:{timeframe.lower()}:{range_key.lower()}"
        order = list(self.priorities.get(market, []))
        primary_attempted: str | None = None
        last_error = "No provider available."

        for name in order:
            adapter = self.adapters.get(name)
            state = self.states.get(name)
            if adapter is None or state is None:
                continue
            if not self.enabled.get(name, True):
                continue
            if not adapter.is_configured():
                continue
            if state.is_circuit_open():
                if primary_attempted is None:
                    primary_attempted = name
                last_error = f"{name} circuit open"
                continue

            if not state.budget.allow():
                if primary_attempted is None:
                    primary_attempted = name
                last_error = f"{name} rate limit reached"
                continue

            # Retry once with short backoff on transient errors
            for attempt in range(2):
                try:
                    state.budget.consume()
                    raw_candles = await asyncio.wait_for(
                        adapter.get_candles(symbol, market, timeframe, range_key),
                        timeout=8.0,
                    )
                    if not raw_candles:
                        raise RuntimeError("Empty candle list")
                    cleaned, quality = inspect_candles(raw_candles, market=market, timeframe=timeframe)
                    if not cleaned:
                        raise RuntimeError("All candles failed quality checks")
                    state.record_success()
                    switched_from = primary_attempted if primary_attempted and primary_attempted != name else None
                    if switched_from:
                        self._record_switch(market, symbol.upper(), switched_from, name, last_error)
                    resp = TerminalCandlesResponse(
                        symbol=cleaned[0].symbol,
                        market=market,
                        timeframe=timeframe,
                        range=range_key,
                        currency=cleaned[0].currency,
                        source=name,
                        data_state=cleaned[0].data_state,
                        delay_seconds=cleaned[0].delay_seconds,
                        as_of=cleaned[0].as_of,
                        cached=False,
                        cache_age_seconds=0,
                        switched_from=switched_from,
                        candles=cleaned,
                        quality=quality,
                    )
                    self.cache.set(cache_key, resp)
                    return resp
                except RateLimitExceededError as exc:
                    last_error = str(exc)
                    break
                except Exception as exc:
                    last_error = redact_secrets(str(exc))[:200]
                    if attempt == 0:
                        await asyncio.sleep(0.15)
                        continue
                    state.record_failure(last_error)

            if primary_attempted is None:
                primary_attempted = name

        # All providers failed -> return last-good cached data with age, or explicit UNAVAILABLE
        cached = self.cache.get(cache_key)
        if cached is not None:
            prev_resp, age_sec = cached
            return prev_resp.model_copy(
                update={
                    "cached": True,
                    "cache_age_seconds": age_sec,
                    "data_state": "UNAVAILABLE",
                    "switched_from": primary_attempted,
                }
            )

        return TerminalCandlesResponse(
            symbol=symbol.upper(),
            market=market,
            timeframe=timeframe,
            range=range_key,
            currency="INR" if market == "IN" else ("USDT" if market == "CRYPTO" else "USD"),
            source="none",
            data_state="UNAVAILABLE",
            delay_seconds=0,
            as_of=utc_now_iso(),
            cached=False,
            cache_age_seconds=None,
            switched_from=primary_attempted,
            candles=[],
            quality=QualityReport(issues=[f"All providers unavailable: {last_error}"]),
        )

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        cache_key = f"quote:{market}:{symbol.upper()}"
        order = list(self.priorities.get(market, []))
        primary_attempted: str | None = None
        last_error = "No provider available."

        for name in order:
            adapter = self.adapters.get(name)
            state = self.states.get(name)
            if adapter is None or state is None:
                continue
            if not self.enabled.get(name, True):
                continue
            if not adapter.is_configured():
                continue
            if state.is_circuit_open():
                if primary_attempted is None:
                    primary_attempted = name
                last_error = f"{name} circuit open"
                continue
            if not state.budget.allow():
                if primary_attempted is None:
                    primary_attempted = name
                last_error = f"{name} rate limit reached"
                continue

            for attempt in range(2):
                try:
                    state.budget.consume()
                    quote = await asyncio.wait_for(adapter.get_quote(symbol, market), timeout=6.0)
                    state.record_success()
                    switched_from = primary_attempted if primary_attempted and primary_attempted != name else None
                    if switched_from:
                        self._record_switch(market, symbol.upper(), switched_from, name, last_error)
                    resp = quote.model_copy(update={"switched_from": switched_from, "cached": False, "cache_age_seconds": 0})
                    self.cache.set(cache_key, resp)
                    return resp
                except RateLimitExceededError as exc:
                    last_error = str(exc)
                    break
                except Exception as exc:
                    last_error = redact_secrets(str(exc))[:200]
                    if attempt == 0:
                        await asyncio.sleep(0.15)
                        continue
                    state.record_failure(last_error)

            if primary_attempted is None:
                primary_attempted = name

        cached = self.cache.get(cache_key)
        if cached is not None:
            prev_quote, age_sec = cached
            return prev_quote.model_copy(
                update={
                    "cached": True,
                    "cache_age_seconds": age_sec,
                    "data_state": "UNAVAILABLE",
                    "switched_from": primary_attempted,
                }
            )

        return TerminalQuoteResponse(
            symbol=symbol.upper(),
            market=market,
            exchange="NONE",
            asset_class="crypto" if market == "CRYPTO" else "equity",
            price=None,
            currency="INR" if market == "IN" else ("USDT" if market == "CRYPTO" else "USD"),
            source="none",
            data_state="UNAVAILABLE",
            delay_seconds=0,
            as_of=utc_now_iso(),
            cached=False,
            switched_from=primary_attempted,
        )

    def status_report(self) -> dict[str, Any]:
        with self._lock:
            providers = []
            for name, adapter in self.adapters.items():
                snap = self.states[name].status_snapshot(
                    enabled=self.enabled.get(name, True),
                    configured=adapter.is_configured(),
                )
                snap["supported_markets"] = list(adapter.supported_markets)
                snap["requires_key"] = adapter.requires_key
                snap["fragile"] = adapter.fragile
                providers.append(snap)

            primary_by_market: dict[str, str | None] = {}
            for market, order in self.priorities.items():
                active = next(
                    (
                        n
                        for n in order
                        if self.enabled.get(n, True)
                        and self.adapters[n].is_configured()
                        and not self.states[n].is_circuit_open()
                    ),
                    None,
                )
                primary_by_market[market] = active

            return {
                "checked_at": utc_now_iso(),
                "priorities": {k: list(v) for k, v in self.priorities.items()},
                "primary_by_market": primary_by_market,
                "providers": providers,
                "recent_switches": list(self.switch_log)[:25],
            }


data_router = MarketDataRouter()
