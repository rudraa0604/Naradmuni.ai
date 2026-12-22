from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import time
from typing import Any

import httpx

from app.core.config import get_settings
from app.schemas.stocks import IntervalEnum, PeriodEnum
from app.services import market_data as existing_md
from app.terminal.data.resilience import redact_secrets
from app.terminal.data.models import (
    AssetClass,
    DataState,
    MarketType,
    ProviderHealth,
    TerminalCandle,
    TerminalQuoteResponse,
    utc_now_iso,
)

REQUEST_TIMEOUT = 6.0

RANGE_TO_LIMIT: dict[str, int] = {
    "1d": 96,
    "5d": 120,
    "1w": 168,
    "1mo": 180,
    "3mo": 120,
    "6mo": 180,
    "1y": 365,
    "5y": 300,
}

RANGE_TO_EXISTING_PERIOD: dict[str, PeriodEnum] = {
    "1d": PeriodEnum.D1,
    "5d": PeriodEnum.W1,
    "1w": PeriodEnum.W1,
    "1mo": PeriodEnum.M1,
    "3mo": PeriodEnum.M6,
    "6mo": PeriodEnum.M6,
    "1y": PeriodEnum.Y1,
    "5y": PeriodEnum.Y5,
}

TIMEFRAME_TO_EXISTING_INTERVAL: dict[str, IntervalEnum] = {
    "1m": IntervalEnum.M1,
    "5m": IntervalEnum.M5,
    "15m": IntervalEnum.M15,
    "30m": IntervalEnum.M30,
    "1h": IntervalEnum.H1,
    "1d": IntervalEnum.D1,
    "1w": IntervalEnum.WK1,
    "1mo": IntervalEnum.MO1,
}

COINGECKO_ID_MAP = {
    "BTC": "bitcoin",
    "ETH": "ethereum",
    "SOL": "solana",
    "BNB": "binancecoin",
    "XRP": "ripple",
    "ADA": "cardano",
    "DOGE": "dogecoin",
    "AVAX": "avalanche-2",
    "DOT": "polkadot",
    "LINK": "chainlink",
    "MATIC": "matic-network",
    "POL": "polygon-ecosystem-token",
    "LTC": "litecoin",
}


def normalize_crypto_base(symbol: str) -> str:
    s = symbol.upper().replace("-", "").replace("/", "").strip()
    for quote in ("USDT", "USDC", "USD", "INR"):
        if s.endswith(quote) and len(s) > len(quote):
            return s[: -len(quote)]
    return s


def normalize_binance_symbol(symbol: str) -> str:
    s = symbol.upper().replace("-", "").replace("/", "").strip()
    if s.endswith(("USDT", "USDC", "BTC", "ETH")):
        return s
    if s.endswith("USD") and len(s) > 3:
        return s[:-3] + "USDT"
    return f"{s}USDT"


def normalize_okx_inst_id(symbol: str) -> str:
    base = normalize_crypto_base(symbol)
    return f"{base}-USDT"


def _infer_asset_class(symbol: str, market: MarketType) -> AssetClass:
    if market == "CRYPTO":
        return "crypto"
    s = symbol.upper()
    if s.startswith("^") or "NIFTY" in s or "SENSEX" in s:
        return "index"
    if s.endswith("=X"):
        return "forex"
    if s.endswith("=F"):
        return "commodity"
    return "equity"


def _iso_from_ms(ms: int | float) -> str:
    return datetime.fromtimestamp(float(ms) / 1000.0, tz=timezone.utc).isoformat(timespec="seconds")


class BaseMarketAdapter:
    name: str = "base"
    supported_markets: tuple[MarketType, ...] = ()
    requires_key: bool = False
    fragile: bool = False
    default_enabled: bool = True
    per_minute_limit: int = 30
    per_day_limit: int | None = None

    def is_configured(self) -> bool:
        return True

    def rate_limit_info(self) -> dict[str, Any]:
        return {
            "per_minute": self.per_minute_limit,
            "per_day": self.per_day_limit,
            "requires_key": self.requires_key,
            "fragile": self.fragile,
        }

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        raise NotImplementedError

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        raise NotImplementedError

    async def health_check(self) -> ProviderHealth:
        if not self.is_configured():
            return ProviderHealth(
                name=self.name,
                status="skipped",
                reason="API key missing (optional provider).",
                supported_markets=list(self.supported_markets),
                requires_key=self.requires_key,
                fragile=self.fragile,
                rate_limit=self.rate_limit_info(),
            )
        t0 = time.monotonic()
        try:
            probe_market = self.supported_markets[0]
            probe_symbol = "BTCUSDT" if probe_market == "CRYPTO" else ("RELIANCE.NS" if probe_market == "IN" else "AAPL")
            await self.get_quote(probe_symbol, probe_market)
            latency = int((time.monotonic() - t0) * 1000)
            return ProviderHealth(
                name=self.name,
                status="up",
                supported_markets=list(self.supported_markets),
                requires_key=self.requires_key,
                fragile=self.fragile,
                latency_ms=latency,
                rate_limit=self.rate_limit_info(),
            )
        except Exception as exc:
            return ProviderHealth(
                name=self.name,
                status="down",
                reason=redact_secrets(str(exc))[:180],
                supported_markets=list(self.supported_markets),
                requires_key=self.requires_key,
                fragile=self.fragile,
                rate_limit=self.rate_limit_info(),
            )


class ExistingMarketDataAdapter(BaseMarketAdapter):
    """Wrapper around existing app/services/market_data.py (do not duplicate it)."""

    name = "existing_market_data"
    supported_markets = ("IN", "GLOBAL")
    requires_key = False
    fragile = True  # yfinance is unofficial Yahoo Finance wrapper
    per_minute_limit = 60
    per_day_limit = None

    def _resolve_symbol(self, symbol: str, market: MarketType) -> str:
        s = symbol.strip().upper()
        if market == "IN":
            return existing_md.resolve_fetch_symbol(s)
        return existing_md.INDEX_SYMBOL_MAP.get(s, s)

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        resolved = self._resolve_symbol(symbol, market)
        period = RANGE_TO_EXISTING_PERIOD.get(range_key.lower(), PeriodEnum.Y1)
        interval = TIMEFRAME_TO_EXISTING_INTERVAL.get(timeframe.lower(), IntervalEnum.D1)

        if market == "IN":
            resp = await existing_md.get_history(resolved, period=period, interval=interval)
            currency = "INR"
            exchange = "BSE" if resolved.endswith(".BO") else "NSE"
            bars = resp.bars
            as_of = resp.as_of
        else:
            # Reuse yfinance directly in threadpool for non-Indian global tickers
            import yfinance as yf

            def _fetch_global() -> tuple[list[dict[str, Any]], str, str]:
                t = yf.Ticker(resolved)
                df = t.history(period=existing_md.YF_PERIOD_MAP.get(period, "1y"), interval=interval.value, auto_adjust=True)
                if df is None or df.empty:
                    raise RuntimeError(f"No global data returned for {resolved}")
                rows = []
                for idx, r in df.iterrows():
                    ts_dt = idx.to_pydatetime()
                    if ts_dt.tzinfo is None:
                        ts_dt = ts_dt.replace(tzinfo=timezone.utc)
                    else:
                        ts_dt = ts_dt.astimezone(timezone.utc)
                    rows.append(
                        {
                            "t": ts_dt.isoformat(timespec="seconds"),
                            "o": float(r["Open"]),
                            "h": float(r["High"]),
                            "l": float(r["Low"]),
                            "c": float(r["Close"]),
                            "v": float(r.get("Volume", 0.0) or 0.0),
                        }
                    )
                cur = "USD"
                exch = "GLOBAL"
                return rows, cur, exch

            raw_rows, currency, exchange = await asyncio.to_thread(_fetch_global)
            as_of = utc_now_iso()
            asset_cls = _infer_asset_class(resolved, market)
            return [
                TerminalCandle(
                    symbol=symbol.upper(),
                    exchange=exchange,
                    asset_class=asset_cls,
                    timeframe=timeframe,
                    timestamp=r["t"],
                    open=r["o"],
                    high=r["h"],
                    low=r["l"],
                    close=r["c"],
                    volume=r["v"],
                    currency=currency,
                    source=self.name,
                    data_state="DELAYED",
                    delay_seconds=900,
                    as_of=as_of,
                )
                for r in raw_rows
            ]

        asset_cls = _infer_asset_class(resolved, market)
        out: list[TerminalCandle] = []
        for b in bars:
            raw_ts = str(b.time).strip()
            # market_data.py returns IST intraday bars as "YYYY-MM-DD HH:MM" and daily bars as "YYYY-MM-DD"
            if " " in raw_ts and "T" not in raw_ts:
                date_part, time_part = raw_ts.split(" ", 1)
                if len(time_part) == 5:
                    time_part = f"{time_part}:00"
                ts_ist = datetime.fromisoformat(f"{date_part}T{time_part}+05:30")
                ts = ts_ist.astimezone(timezone.utc).isoformat(timespec="seconds")
            elif "T" not in raw_ts:
                ts = f"{raw_ts}T00:00:00+00:00"
            elif "+" not in raw_ts and not raw_ts.endswith("Z"):
                ts = f"{raw_ts}+00:00"
            else:
                ts = raw_ts
            out.append(
                TerminalCandle(
                    symbol=symbol.upper(),
                    exchange=exchange,
                    asset_class=asset_cls,
                    timeframe=timeframe,
                    timestamp=ts,
                    open=float(b.open),
                    high=float(b.high),
                    low=float(b.low),
                    close=float(b.close),
                    volume=float(b.volume or 0.0),
                    currency=currency,
                    source=self.name,
                    data_state="DELAYED",
                    delay_seconds=900,
                    as_of=as_of,
                )
            )
        return out

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        resolved = self._resolve_symbol(symbol, market)
        if market == "IN":
            ov = await existing_md.get_overview(resolved)
            return TerminalQuoteResponse(
                symbol=symbol.upper(),
                market=market,
                exchange="BSE" if resolved.endswith(".BO") else "NSE",
                asset_class=_infer_asset_class(resolved, market),
                price=ov.price,
                previous_close=ov.prev_close,
                change=ov.change,
                change_pct=ov.change_pct,
                volume=float(ov.volume) if ov.volume is not None else None,
                currency="INR",
                source=self.name,
                data_state="DELAYED",
                delay_seconds=900,
                as_of=ov.as_of,
            )

        import yfinance as yf

        def _fetch_global_quote() -> tuple[float | None, float | None]:
            t = yf.Ticker(resolved)
            df = t.history(period="5d", interval="1d")
            if df is None or df.empty:
                raise RuntimeError(f"No global quote returned for {resolved}")
            close_last = float(df["Close"].iloc[-1])
            prev_close = float(df["Close"].iloc[-2]) if len(df) >= 2 else close_last
            return round(close_last, 4), round(prev_close, 4)

        price, prev = await asyncio.to_thread(_fetch_global_quote)
        chg = round(price - prev, 4) if price is not None and prev is not None else None
        pct = round(((price - prev) / prev) * 100.0, 2) if price is not None and prev else None
        return TerminalQuoteResponse(
            symbol=symbol.upper(),
            market=market,
            exchange="GLOBAL",
            asset_class=_infer_asset_class(resolved, market),
            price=price,
            previous_close=prev,
            change=chg,
            change_pct=pct,
            volume=None,
            currency="USD",
            source=self.name,
            data_state="DELAYED",
            delay_seconds=900,
            as_of=utc_now_iso(),
        )


class BinanceAdapter(BaseMarketAdapter):
    name = "binance"
    supported_markets = ("CRYPTO",)
    requires_key = False
    fragile = False
    per_minute_limit = 120
    per_day_limit = None

    _TF_MAP = {
        "1m": "1m",
        "5m": "5m",
        "15m": "15m",
        "30m": "30m",
        "1h": "1h",
        "4h": "4h",
        "1d": "1d",
        "1w": "1w",
        "1mo": "1M",
    }

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        pair = normalize_binance_symbol(symbol)
        interval = self._TF_MAP.get(timeframe.lower(), "1d")
        limit = RANGE_TO_LIMIT.get(range_key.lower(), 180)
        url = "https://api.binance.com/api/v3/klines"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(url, params={"symbol": pair, "interval": interval, "limit": limit})
            res.raise_for_status()
            rows = res.json()
        as_of = utc_now_iso()
        return [
            TerminalCandle(
                symbol=pair,
                exchange="BINANCE",
                asset_class="crypto",
                timeframe=timeframe,
                timestamp=_iso_from_ms(r[0]),
                open=float(r[1]),
                high=float(r[2]),
                low=float(r[3]),
                close=float(r[4]),
                volume=float(r[5]),
                currency="USDT",
                source=self.name,
                data_state="LIVE",
                delay_seconds=0,
                as_of=as_of,
            )
            for r in rows
        ]

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        pair = normalize_binance_symbol(symbol)
        url = "https://api.binance.com/api/v3/ticker/24hr"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(url, params={"symbol": pair})
            res.raise_for_status()
            d = res.json()
        return TerminalQuoteResponse(
            symbol=pair,
            market="CRYPTO",
            exchange="BINANCE",
            asset_class="crypto",
            price=float(d["lastPrice"]),
            previous_close=float(d["prevClosePrice"]),
            change=float(d["priceChange"]),
            change_pct=float(d["priceChangePercent"]),
            volume=float(d["volume"]),
            currency="USDT",
            source=self.name,
            data_state="LIVE",
            delay_seconds=0,
            as_of=utc_now_iso(),
        )


class BybitAdapter(BaseMarketAdapter):
    name = "bybit"
    supported_markets = ("CRYPTO",)
    requires_key = False
    fragile = False
    per_minute_limit = 60
    per_day_limit = None

    _TF_MAP = {
        "1m": "1",
        "5m": "5",
        "15m": "15",
        "30m": "30",
        "1h": "60",
        "4h": "240",
        "1d": "D",
        "1w": "W",
        "1mo": "M",
    }

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        pair = normalize_binance_symbol(symbol)
        interval = self._TF_MAP.get(timeframe.lower(), "D")
        limit = min(200, RANGE_TO_LIMIT.get(range_key.lower(), 180))
        url = "https://api.bybit.com/v5/market/kline"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(url, params={"category": "spot", "symbol": pair, "interval": interval, "limit": limit})
            res.raise_for_status()
            payload = res.json()
        if payload.get("retCode") != 0:
            raise RuntimeError(f"Bybit error: {payload.get('retMsg')}")
        rows = payload.get("result", {}).get("list", [])
        as_of = utc_now_iso()
        candles = [
            TerminalCandle(
                symbol=pair,
                exchange="BYBIT",
                asset_class="crypto",
                timeframe=timeframe,
                timestamp=_iso_from_ms(int(r[0])),
                open=float(r[1]),
                high=float(r[2]),
                low=float(r[3]),
                close=float(r[4]),
                volume=float(r[5]),
                currency="USDT",
                source=self.name,
                data_state="LIVE",
                delay_seconds=1,
                as_of=as_of,
            )
            for r in rows
        ]
        candles.reverse()
        return candles

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        pair = normalize_binance_symbol(symbol)
        url = "https://api.bybit.com/v5/market/tickers"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(url, params={"category": "spot", "symbol": pair})
            res.raise_for_status()
            payload = res.json()
        if payload.get("retCode") != 0:
            raise RuntimeError(f"Bybit error: {payload.get('retMsg')}")
        items = payload.get("result", {}).get("list", [])
        if not items:
            raise RuntimeError("Bybit returned empty ticker list.")
        d = items[0]
        last = float(d["lastPrice"])
        prev = float(d["prevPrice24h"])
        return TerminalQuoteResponse(
            symbol=pair,
            market="CRYPTO",
            exchange="BYBIT",
            asset_class="crypto",
            price=last,
            previous_close=prev,
            change=round(last - prev, 6),
            change_pct=round(float(d.get("price24hPcnt", 0.0)) * 100.0, 2),
            volume=float(d.get("volume24h", 0.0)),
            currency="USDT",
            source=self.name,
            data_state="LIVE",
            delay_seconds=1,
            as_of=utc_now_iso(),
        )


class OkxAdapter(BaseMarketAdapter):
    name = "okx"
    supported_markets = ("CRYPTO",)
    requires_key = False
    fragile = False
    per_minute_limit = 60
    per_day_limit = None

    _TF_MAP = {
        "1m": "1m",
        "5m": "5m",
        "15m": "15m",
        "30m": "30m",
        "1h": "1H",
        "4h": "4H",
        "1d": "1D",
        "1w": "1W",
        "1mo": "1M",
    }

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        inst_id = normalize_okx_inst_id(symbol)
        bar = self._TF_MAP.get(timeframe.lower(), "1D")
        limit = min(100, RANGE_TO_LIMIT.get(range_key.lower(), 100))
        url = "https://www.okx.com/api/v5/market/candles"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(url, params={"instId": inst_id, "bar": bar, "limit": str(limit)})
            res.raise_for_status()
            payload = res.json()
        if str(payload.get("code")) != "0":
            raise RuntimeError(f"OKX error: {payload.get('msg')}")
        rows = payload.get("data", [])
        as_of = utc_now_iso()
        candles = [
            TerminalCandle(
                symbol=normalize_binance_symbol(symbol),
                exchange="OKX",
                asset_class="crypto",
                timeframe=timeframe,
                timestamp=_iso_from_ms(int(r[0])),
                open=float(r[1]),
                high=float(r[2]),
                low=float(r[3]),
                close=float(r[4]),
                volume=float(r[5]),
                currency="USDT",
                source=self.name,
                data_state="LIVE",
                delay_seconds=1,
                as_of=as_of,
            )
            for r in rows
        ]
        candles.reverse()
        return candles

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        inst_id = normalize_okx_inst_id(symbol)
        url = "https://www.okx.com/api/v5/market/ticker"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(url, params={"instId": inst_id})
            res.raise_for_status()
            payload = res.json()
        if str(payload.get("code")) != "0" or not payload.get("data"):
            raise RuntimeError(f"OKX error: {payload.get('msg')}")
        d = payload["data"][0]
        last = float(d["last"])
        open24 = float(d["open24h"])
        chg = round(last - open24, 6)
        pct = round((chg / open24) * 100.0, 2) if open24 else None
        return TerminalQuoteResponse(
            symbol=normalize_binance_symbol(symbol),
            market="CRYPTO",
            exchange="OKX",
            asset_class="crypto",
            price=last,
            previous_close=open24,
            change=chg,
            change_pct=pct,
            volume=float(d.get("vol24h", 0.0)),
            currency="USDT",
            source=self.name,
            data_state="LIVE",
            delay_seconds=1,
            as_of=utc_now_iso(),
        )


class CoinGeckoAdapter(BaseMarketAdapter):
    name = "coingecko"
    supported_markets = ("CRYPTO",)
    requires_key = False
    fragile = False
    per_minute_limit = 20  # conservative without Demo key
    per_day_limit = 300

    def _headers(self) -> dict[str, str]:
        key = get_settings().coingecko_api_key.strip()
        return {"x-cg-demo-api-key": key} if key else {}

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        base = normalize_crypto_base(symbol)
        coin_id = COINGECKO_ID_MAP.get(base)
        if not coin_id:
            raise RuntimeError(f"Unsupported CoinGecko symbol: {symbol}")
        days_map = {"1d": "1", "5d": "7", "1w": "7", "1mo": "30", "3mo": "90", "6mo": "180", "1y": "365", "5y": "365"}
        days = days_map.get(range_key.lower(), "30")
        url = f"https://api.coingecko.com/api/v3/coins/{coin_id}/ohlc"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT, headers=self._headers()) as client:
            res = await client.get(url, params={"vs_currency": "usd", "days": days})
            res.raise_for_status()
            rows = res.json()
        as_of = utc_now_iso()
        return [
            TerminalCandle(
                symbol=normalize_binance_symbol(symbol),
                exchange="COINGECKO",
                asset_class="crypto",
                timeframe=timeframe,
                timestamp=_iso_from_ms(r[0]),
                open=float(r[1]),
                high=float(r[2]),
                low=float(r[3]),
                close=float(r[4]),
                volume=0.0,
                currency="USD",
                source=self.name,
                data_state="DELAYED",
                delay_seconds=300,
                as_of=as_of,
            )
            for r in rows
        ]

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        base = normalize_crypto_base(symbol)
        coin_id = COINGECKO_ID_MAP.get(base)
        if not coin_id:
            raise RuntimeError(f"Unsupported CoinGecko symbol: {symbol}")
        url = "https://api.coingecko.com/api/v3/simple/price"
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT, headers=self._headers()) as client:
            res = await client.get(
                url,
                params={"ids": coin_id, "vs_currencies": "usd", "include_24hr_change": "true"},
            )
            res.raise_for_status()
            data = res.json()
        info = data.get(coin_id) or {}
        price = float(info["usd"])
        pct = float(info.get("usd_24h_change", 0.0))
        return TerminalQuoteResponse(
            symbol=normalize_binance_symbol(symbol),
            market="CRYPTO",
            exchange="COINGECKO",
            asset_class="crypto",
            price=price,
            previous_close=None,
            change=None,
            change_pct=round(pct, 2),
            volume=None,
            currency="USD",
            source=self.name,
            data_state="DELAYED",
            delay_seconds=300,
            as_of=utc_now_iso(),
        )


class TwelveDataAdapter(BaseMarketAdapter):
    name = "twelvedata"
    supported_markets = ("GLOBAL", "IN")
    requires_key = True
    fragile = False
    per_minute_limit = 8
    per_day_limit = 800

    def is_configured(self) -> bool:
        return bool(get_settings().twelvedata_api_key.strip())

    def _td_symbol(self, symbol: str, market: MarketType) -> str:
        s = symbol.upper()
        if market == "IN":
            if s.endswith(".NS"):
                return f"{s[:-3]}:NSE"
            if s.endswith(".BO"):
                return f"{s[:-3]}:BSE"
        return s

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        key = get_settings().twelvedata_api_key.strip()
        if not key:
            raise RuntimeError("TWELVEDATA_API_KEY not configured.")
        td_tf = {"1m": "1min", "5m": "5min", "15m": "15min", "30m": "30min", "1h": "1h", "4h": "4h", "1d": "1day", "1w": "1week", "1mo": "1month"}.get(timeframe.lower(), "1day")
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(
                "https://api.twelvedata.com/time_series",
                params={"symbol": self._td_symbol(symbol, market), "interval": td_tf, "outputsize": 100, "apikey": key},
            )
            res.raise_for_status()
            payload = res.json()
        if payload.get("status") == "error" or "values" not in payload:
            raise RuntimeError(str(payload.get("message", "Twelve Data error")))
        as_of = utc_now_iso()
        cur = "INR" if market == "IN" else "USD"
        out = [
            TerminalCandle(
                symbol=symbol.upper(),
                exchange="NSE" if market == "IN" else "GLOBAL",
                asset_class=_infer_asset_class(symbol, market),
                timeframe=timeframe,
                timestamp=r["datetime"].replace(" ", "T") + ("Z" if "T" in r["datetime"] or " " in r["datetime"] else "T00:00:00Z"),
                open=float(r["open"]),
                high=float(r["high"]),
                low=float(r["low"]),
                close=float(r["close"]),
                volume=float(r.get("volume", 0.0) or 0.0),
                currency=cur,
                source=self.name,
                data_state="DELAYED",
                delay_seconds=600,
                as_of=as_of,
            )
            for r in payload["values"]
        ]
        out.reverse()
        return out

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        key = get_settings().twelvedata_api_key.strip()
        if not key:
            raise RuntimeError("TWELVEDATA_API_KEY not configured.")
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(
                "https://api.twelvedata.com/quote",
                params={"symbol": self._td_symbol(symbol, market), "apikey": key},
            )
            res.raise_for_status()
            d = res.json()
        if d.get("status") == "error" or "close" not in d:
            raise RuntimeError(str(d.get("message", "Twelve Data quote error")))
        return TerminalQuoteResponse(
            symbol=symbol.upper(),
            market=market,
            exchange=str(d.get("exchange") or ("NSE" if market == "IN" else "GLOBAL")),
            asset_class=_infer_asset_class(symbol, market),
            price=float(d["close"]),
            previous_close=float(d["previous_close"]) if d.get("previous_close") else None,
            change=float(d["change"]) if d.get("change") else None,
            change_pct=float(d["percent_change"]) if d.get("percent_change") else None,
            volume=float(d["volume"]) if d.get("volume") else None,
            currency=str(d.get("currency") or ("INR" if market == "IN" else "USD")),
            source=self.name,
            data_state="DELAYED",
            delay_seconds=600,
            as_of=utc_now_iso(),
        )


class AlphaVantageAdapter(BaseMarketAdapter):
    name = "alphavantage"
    supported_markets = ("GLOBAL", "IN")
    requires_key = True
    fragile = False
    per_minute_limit = 5
    per_day_limit = 25

    def is_configured(self) -> bool:
        return bool(get_settings().alphavantage_api_key.strip())

    def _av_symbol(self, symbol: str, market: MarketType) -> str:
        s = symbol.upper()
        if market == "IN":
            if s.endswith(".NS"):
                return f"{s[:-3]}.BSE"  # BSE has better free EOD support than NSE on AV
            if s.endswith(".BO"):
                return f"{s[:-3]}.BSE"
        return s

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        key = get_settings().alphavantage_api_key.strip()
        if not key:
            raise RuntimeError("ALPHAVANTAGE_API_KEY not configured.")
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(
                "https://www.alphavantage.co/query",
                params={"function": "TIME_SERIES_DAILY", "symbol": self._av_symbol(symbol, market), "apikey": key},
            )
            res.raise_for_status()
            payload = res.json()
        series = payload.get("Time Series (Daily)")
        if not series:
            raise RuntimeError(str(payload.get("Note") or payload.get("Information") or "Alpha Vantage daily series unavailable"))
        as_of = utc_now_iso()
        cur = "INR" if market == "IN" else "USD"
        out = [
            TerminalCandle(
                symbol=symbol.upper(),
                exchange="BSE" if market == "IN" else "GLOBAL",
                asset_class=_infer_asset_class(symbol, market),
                timeframe="1d",
                timestamp=f"{date_str}T00:00:00+00:00",
                open=float(vals["1. open"]),
                high=float(vals["2. high"]),
                low=float(vals["3. low"]),
                close=float(vals["4. close"]),
                volume=float(vals.get("5. volume", 0.0)),
                currency=cur,
                source=self.name,
                data_state="HISTORICAL",
                delay_seconds=86400,
                as_of=as_of,
            )
            for date_str, vals in sorted(series.items())
        ]
        return out

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        key = get_settings().alphavantage_api_key.strip()
        if not key:
            raise RuntimeError("ALPHAVANTAGE_API_KEY not configured.")
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get(
                "https://www.alphavantage.co/query",
                params={"function": "GLOBAL_QUOTE", "symbol": self._av_symbol(symbol, market), "apikey": key},
            )
            res.raise_for_status()
            q = res.json().get("Global Quote") or {}
        if not q.get("05. price"):
            raise RuntimeError("Alpha Vantage quote unavailable.")
        pct_raw = str(q.get("10. change percent", "0")).replace("%", "")
        return TerminalQuoteResponse(
            symbol=symbol.upper(),
            market=market,
            exchange="BSE" if market == "IN" else "GLOBAL",
            asset_class=_infer_asset_class(symbol, market),
            price=float(q["05. price"]),
            previous_close=float(q["08. previous close"]) if q.get("08. previous close") else None,
            change=float(q["09. change"]) if q.get("09. change") else None,
            change_pct=float(pct_raw) if pct_raw else None,
            volume=float(q["06. volume"]) if q.get("06. volume") else None,
            currency="INR" if market == "IN" else "USD",
            source=self.name,
            data_state="DELAYED",
            delay_seconds=900,
            as_of=utc_now_iso(),
        )


class FinnhubAdapter(BaseMarketAdapter):
    name = "finnhub"
    supported_markets = ("GLOBAL",)  # India NSE quotes are restricted on free tier
    requires_key = True
    fragile = False
    per_minute_limit = 60
    per_day_limit = None

    def is_configured(self) -> bool:
        return bool(get_settings().finnhub_api_key.strip())

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        raise RuntimeError("Finnhub free tier candles restricted; use quote endpoint or fallback provider.")

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        key = get_settings().finnhub_api_key.strip()
        if not key:
            raise RuntimeError("FINNHUB_API_KEY not configured.")
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT) as client:
            res = await client.get("https://finnhub.io/api/v1/quote", params={"symbol": symbol.upper(), "token": key})
            res.raise_for_status()
            d = res.json()
        if not d or not d.get("c"):
            raise RuntimeError("Finnhub returned empty quote.")
        return TerminalQuoteResponse(
            symbol=symbol.upper(),
            market="GLOBAL",
            exchange="GLOBAL",
            asset_class=_infer_asset_class(symbol, "GLOBAL"),
            price=float(d["c"]),
            previous_close=float(d["pc"]) if d.get("pc") else None,
            change=float(d["d"]) if d.get("d") is not None else None,
            change_pct=float(d["dp"]) if d.get("dp") is not None else None,
            volume=None,
            currency="USD",
            source=self.name,
            data_state="DELAYED",
            delay_seconds=60,
            as_of=utc_now_iso(),
        )


class NseUnofficialAdapter(BaseMarketAdapter):
    """Fragile unofficial NSE endpoint wrapper. OFF by default."""

    name = "nse_unofficial"
    supported_markets = ("IN",)
    requires_key = False
    fragile = True
    default_enabled = False
    per_minute_limit = 10
    per_day_limit = 200

    async def get_candles(
        self, symbol: str, market: MarketType, timeframe: str, range_key: str
    ) -> list[TerminalCandle]:
        raise RuntimeError("nse_unofficial does not provide historical candles reliably.")

    async def get_quote(self, symbol: str, market: MarketType) -> TerminalQuoteResponse:
        clean = symbol.upper().replace(".NS", "").replace(".BO", "")
        headers = {
            "User-Agent": "Mozilla/5.0",
            "Accept": "application/json",
            "Referer": "https://www.nseindia.com/",
        }
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT, headers=headers) as client:
            res = await client.get(f"https://www.nseindia.com/api/quote-equity?symbol={clean}")
            res.raise_for_status()
            p = res.json().get("priceInfo") or {}
        if not p.get("lastPrice"):
            raise RuntimeError("Unofficial NSE endpoint returned no priceInfo.")
        return TerminalQuoteResponse(
            symbol=symbol.upper(),
            market="IN",
            exchange="NSE",
            asset_class="equity",
            price=float(p["lastPrice"]),
            previous_close=float(p["previousClose"]) if p.get("previousClose") else None,
            change=float(p["change"]) if p.get("change") is not None else None,
            change_pct=float(p["pChange"]) if p.get("pChange") is not None else None,
            volume=None,
            currency="INR",
            source=self.name,
            data_state="DELAYED",
            delay_seconds=120,
            as_of=utc_now_iso(),
        )
