from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import logging
from typing import Any

import httpx

from app.core.config import get_settings
from app.terminal.data.adapters import normalize_binance_symbol
from app.terminal.data.models import TerminalCandle
from app.terminal.data.resilience import redact_secrets
from app.terminal.data.router import data_router

logger = logging.getLogger("naradmuni.paper.adapters")

REPLAY_MIN_AGE_DAYS = 30


@dataclass(frozen=True)
class PaperQuote:
    symbol: str
    price: Decimal
    source: str
    data_state: str  # LIVE | DELAYED | REPLAY
    as_of: datetime
    currency: str
    lot_size: int = 1


class MarketDataAdapter(ABC):
    """Read-only market data contract for paper trading. NEVER exposes order placement."""

    name: str = "base"

    @abstractmethod
    def is_configured(self) -> bool:
        ...

    @abstractmethod
    def token_status(self) -> dict[str, Any]:
        ...

    @abstractmethod
    async def get_live_quote(self, symbol: str) -> PaperQuote:
        ...

    @abstractmethod
    async def get_candles_since(self, symbol: str, since: datetime, timeframe: str = "1m") -> list[TerminalCandle]:
        ...

    async def get_option_chain(self, underlying: str) -> dict[str, Any]:
        return {
            "symbol": underlying.upper(),
            "status": "UNAVAILABLE",
            "source": self.name,
            "reason": "Broker option chain adapter not configured or token expired.",
            "strikes": [],
            "expiries": [],
        }


class UpstoxMarketDataAdapter(MarketDataAdapter):
    """Upstox API v2 read-only adapter (personal/owner use only — daily token expiry)."""

    name = "upstox"
    BASE_URL = "https://api.upstox.com/v2"

    def is_configured(self) -> bool:
        s = get_settings()
        return bool(s.upstox_access_token.strip())

    def token_status(self) -> dict[str, Any]:
        return {
            "provider": self.name,
            "configured": self.is_configured(),
            "note": "Daily OAuth2 token required (expires each trading day). Personal/owner use only.",
        }

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {get_settings().upstox_access_token.strip()}",
            "Accept": "application/json",
        }

    async def get_live_quote(self, symbol: str) -> PaperQuote:
        if not self.is_configured():
            raise RuntimeError("Upstox access token is not configured.")
        key = symbol.strip().upper()
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(
                f"{self.BASE_URL}/market-quote/ltp",
                params={"instrument_key": key},
                headers=self._headers(),
            )
        if r.status_code == 401:
            raise RuntimeError("TOKEN_EXPIRED: Upstox daily access token expired. Regenerate token in backend env.")
        r.raise_for_status()
        payload = r.json().get("data") or {}
        if not payload:
            raise RuntimeError(f"Upstox returned no quote for {key}.")
        entry = next(iter(payload.values()))
        ltp = entry.get("last_price")
        if ltp is None:
            raise RuntimeError(f"Upstox missing last_price for {key}.")
        return PaperQuote(
            symbol=key,
            price=Decimal(str(ltp)),
            source=self.name,
            data_state="LIVE",
            as_of=datetime.now(timezone.utc),
            currency="INR",
        )

    async def get_candles_since(self, symbol: str, since: datetime, timeframe: str = "1m") -> list[TerminalCandle]:
        if not self.is_configured():
            return []
        interval_map = {"1m": "1minute", "5m": "5minute", "15m": "15minute", "30m": "30minute", "1d": "day"}
        iv = interval_map.get(timeframe, "1minute")
        to_date = datetime.now(timezone.utc).date().isoformat()
        from_date = since.date().isoformat()
        key = symbol.strip().upper()
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.get(
                f"{self.BASE_URL}/historical-candle/{key}/{iv}/{to_date}/{from_date}",
                headers=self._headers(),
            )
        if r.status_code != 200:
            return []
        rows = (r.json().get("data") or {}).get("candles") or []
        out: list[TerminalCandle] = []
        for row in reversed(rows):
            if not isinstance(row, list) or len(row) < 6:
                continue
            ts_str = str(row[0])
            try:
                ts_dt = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
                if ts_dt < since:
                    continue
            except ValueError:
                continue
            out.append(
                TerminalCandle(
                    symbol=key,
                    exchange="NSE",
                    asset_class="equity",
                    timeframe=timeframe,
                    timestamp=ts_dt.astimezone(timezone.utc).isoformat(timespec="seconds"),
                    open=float(row[1]),
                    high=float(row[2]),
                    low=float(row[3]),
                    close=float(row[4]),
                    volume=float(row[5]),
                    currency="INR",
                    source=self.name,
                    data_state="LIVE",
                    as_of=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                )
            )
        return out

    async def get_option_chain(self, underlying: str) -> dict[str, Any]:
        if not self.is_configured():
            return await super().get_option_chain(underlying)
        key_map = {
            "NIFTY": "NSE_INDEX|Nifty 50",
            "BANKNIFTY": "NSE_INDEX|Nifty Bank",
            "SENSEX": "BSE_INDEX|SENSEX",
        }
        inst_key = key_map.get(underlying.upper())
        if not inst_key:
            return {
                "symbol": underlying.upper(),
                "status": "UNAVAILABLE",
                "source": self.name,
                "reason": "Paper options v1 supports NIFTY, BANKNIFTY, and SENSEX only.",
                "strikes": [],
                "expiries": [],
            }
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.get(
                f"{self.BASE_URL}/option/contract",
                params={"instrument_key": inst_key},
                headers=self._headers(),
            )
        if r.status_code == 401:
            return {
                "symbol": underlying.upper(),
                "status": "TOKEN_EXPIRED",
                "source": self.name,
                "reason": "Upstox daily access token expired.",
                "strikes": [],
                "expiries": [],
            }
        if r.status_code != 200:
            return {
                "symbol": underlying.upper(),
                "status": "UNAVAILABLE",
                "source": self.name,
                "reason": f"Upstox returned HTTP {r.status_code}.",
                "strikes": [],
                "expiries": [],
            }
        contracts = r.json().get("data") or []
        expiries = sorted({str(c.get("expiry")) for c in contracts if c.get("expiry")})
        return {
            "symbol": underlying.upper(),
            "status": "LIVE" if contracts else "UNAVAILABLE",
            "source": self.name,
            "expiries": expiries[:6],
            "strikes": contracts[:100],
            "as_of": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }


class AngelOneMarketDataAdapter(MarketDataAdapter):
    """Angel One SmartAPI read-only adapter (secondary IN provider — daily token/TOTP)."""

    name = "angelone"

    def is_configured(self) -> bool:
        s = get_settings()
        return bool(s.angelone_api_key.strip() and s.angelone_client_id.strip())

    def token_status(self) -> dict[str, Any]:
        return {
            "provider": self.name,
            "configured": self.is_configured(),
            "note": "Daily JWT/feed token required (supports TOTP automation). Personal/owner use only.",
        }

    async def get_live_quote(self, symbol: str) -> PaperQuote:
        raise RuntimeError(
            "Angel One SmartAPI live adapter requires daily TOTP login session token and Scrip Master token mapping."
        )

    async def get_candles_since(self, symbol: str, since: datetime, timeframe: str = "1m") -> list[TerminalCandle]:
        return []


class FyersMarketDataAdapter(MarketDataAdapter):
    """FYERS API v3 optional read-only adapter (daily token expiry)."""

    name = "fyers"
    BASE_URL = "https://api-t1.fyers.in/data"

    def is_configured(self) -> bool:
        s = get_settings()
        return bool(s.fyers_app_id.strip() and s.fyers_access_token.strip())

    def token_status(self) -> dict[str, Any]:
        return {
            "provider": self.name,
            "configured": self.is_configured(),
            "note": "FYERS Standard free tier (5 req/s, 5,000/day). Daily OAuth2 token required.",
        }

    async def get_live_quote(self, symbol: str) -> PaperQuote:
        if not self.is_configured():
            raise RuntimeError("FYERS credentials not configured.")
        s = get_settings()
        auth = f"{s.fyers_app_id.strip()}:{s.fyers_access_token.strip()}"
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(
                f"{self.BASE_URL}/quotes",
                params={"symbols": symbol.strip().upper()},
                headers={"Authorization": auth},
            )
        if r.status_code == 401:
            raise RuntimeError("TOKEN_EXPIRED: FYERS access token expired.")
        r.raise_for_status()
        d = r.json().get("d") or []
        if not d or "v" not in d[0] or d[0]["v"].get("lp") is None:
            raise RuntimeError(f"FYERS returned no quote for {symbol}.")
        return PaperQuote(
            symbol=symbol.strip().upper(),
            price=Decimal(str(d[0]["v"]["lp"])),
            source=self.name,
            data_state="LIVE",
            as_of=datetime.now(timezone.utc),
            currency="INR",
        )

    async def get_candles_since(self, symbol: str, since: datetime, timeframe: str = "1m") -> list[TerminalCandle]:
        return []


class CryptoPaperDataAdapter(MarketDataAdapter):
    """Multi-exchange public crypto adapter: Binance -> Bybit -> OKX (live Bid/Ask/Last, zero API key).

    Protects against Binance HTTP 451 geo-blocks on US cloud servers (e.g. Render free tier).
    NEVER falls back to yfinance, CoinGecko delayed cache, or invented prices.
    """

    name = "binance"
    BINANCE_URL = "https://api.binance.com/api/v3"
    BYBIT_URL = "https://api.bybit.com/v5/market"
    OKX_URL = "https://www.okx.com/api/v5/market"

    def is_configured(self) -> bool:
        return True

    def token_status(self) -> dict[str, Any]:
        return {
            "provider": "crypto_live",
            "configured": True,
            "note": "Public live crypto quotes with automatic failover: Binance -> Bybit -> OKX.",
        }

    def _to_okx_inst(self, pair: str) -> str:
        base = pair[:-4] if pair.endswith("USDT") else pair
        return f"{base}-USDT"

    async def get_live_quote(self, symbol: str) -> PaperQuote:
        sym = normalize_binance_symbol(symbol)
        errors: list[str] = []
        async with httpx.AsyncClient(timeout=5.0) as client:
            # 1. Binance
            try:
                r = await client.get(f"{self.BINANCE_URL}/ticker/price", params={"symbol": sym})
                if r.status_code == 200:
                    px = r.json().get("price")
                    if px is not None:
                        return PaperQuote(
                            symbol=sym,
                            price=Decimal(str(px)),
                            source="binance",
                            data_state="LIVE",
                            as_of=datetime.now(timezone.utc),
                            currency="USDT",
                        )
                errors.append(f"binance HTTP {r.status_code}")
            except Exception as exc:
                errors.append(f"binance: {str(exc)[:80]}")

            # 2. Bybit (returns live bid1/ask1/lastPrice — works in regions where Binance is geo-blocked)
            try:
                r = await client.get(f"{self.BYBIT_URL}/tickers", params={"category": "spot", "symbol": sym})
                if r.status_code == 200:
                    items = (r.json().get("result") or {}).get("list") or []
                    if items and items[0].get("lastPrice"):
                        return PaperQuote(
                            symbol=sym,
                            price=Decimal(str(items[0]["lastPrice"])),
                            source="bybit",
                            data_state="LIVE",
                            as_of=datetime.now(timezone.utc),
                            currency="USDT",
                        )
                errors.append(f"bybit HTTP {r.status_code}")
            except Exception as exc:
                errors.append(f"bybit: {str(exc)[:80]}")

            # 3. OKX (returns live last/askPx/bidPx)
            try:
                inst = self._to_okx_inst(sym)
                r = await client.get(f"{self.OKX_URL}/ticker", params={"instId": inst})
                if r.status_code == 200:
                    items = r.json().get("data") or []
                    if items and items[0].get("last"):
                        return PaperQuote(
                            symbol=sym,
                            price=Decimal(str(items[0]["last"])),
                            source="okx",
                            data_state="LIVE",
                            as_of=datetime.now(timezone.utc),
                            currency="USDT",
                        )
                errors.append(f"okx HTTP {r.status_code}")
            except Exception as exc:
                errors.append(f"okx: {str(exc)[:80]}")

        raise RuntimeError(f"Live crypto quote unavailable for {sym} ({'; '.join(errors)}).")

    async def get_candles_since(self, symbol: str, since: datetime, timeframe: str = "1m") -> list[TerminalCandle]:
        sym = normalize_binance_symbol(symbol)
        start_ms = int(since.timestamp() * 1000)
        now_iso = datetime.now(timezone.utc).isoformat(timespec="seconds")
        async with httpx.AsyncClient(timeout=6.0) as client:
            # 1. Binance klines
            try:
                r = await client.get(
                    f"{self.BINANCE_URL}/klines",
                    params={"symbol": sym, "interval": timeframe, "startTime": start_ms, "limit": 500},
                )
                if r.status_code == 200:
                    rows = r.json()
                    return [
                        TerminalCandle(
                            symbol=sym,
                            exchange="BINANCE",
                            asset_class="crypto",
                            timeframe=timeframe,
                            timestamp=datetime.fromtimestamp(row[0] / 1000.0, tz=timezone.utc).isoformat(timespec="seconds"),
                            open=float(row[1]),
                            high=float(row[2]),
                            low=float(row[3]),
                            close=float(row[4]),
                            volume=float(row[5]),
                            currency="USDT",
                            source="binance",
                            data_state="LIVE",
                            as_of=now_iso,
                        )
                        for row in rows
                    ]
            except Exception:
                pass

            # 2. Bybit klines fallback
            try:
                bybit_iv = {"1m": "1", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "1d": "D"}.get(timeframe, "1")
                r = await client.get(
                    f"{self.BYBIT_URL}/kline",
                    params={"category": "spot", "symbol": sym, "interval": bybit_iv, "start": start_ms, "limit": 200},
                )
                if r.status_code == 200 and r.json().get("retCode") == 0:
                    rows = (r.json().get("result") or {}).get("list") or []
                    out = [
                        TerminalCandle(
                            symbol=sym,
                            exchange="BYBIT",
                            asset_class="crypto",
                            timeframe=timeframe,
                            timestamp=datetime.fromtimestamp(int(row[0]) / 1000.0, tz=timezone.utc).isoformat(timespec="seconds"),
                            open=float(row[1]),
                            high=float(row[2]),
                            low=float(row[3]),
                            close=float(row[4]),
                            volume=float(row[5]),
                            currency="USDT",
                            source="bybit",
                            data_state="LIVE",
                            as_of=now_iso,
                        )
                        for row in rows
                    ]
                    out.reverse()
                    return out
            except Exception:
                pass
        return []


BinancePaperDataAdapter = CryptoPaperDataAdapter


class IndianPaperRouter:
    """Routes IN_LIVE paper calls across Upstox -> Angel One -> Fyers. NEVER uses yfinance."""

    def __init__(self) -> None:
        self.in_adapters: list[MarketDataAdapter] = [
            UpstoxMarketDataAdapter(),
            AngelOneMarketDataAdapter(),
            FyersMarketDataAdapter(),
        ]
        self.crypto_adapter = CryptoPaperDataAdapter()

    def provider_statuses(self) -> list[dict[str, Any]]:
        return [a.token_status() for a in self.in_adapters] + [self.crypto_adapter.token_status()]

    async def get_in_live_quote(self, symbol: str) -> PaperQuote:
        errors: list[str] = []
        for adapter in self.in_adapters:
            if not adapter.is_configured():
                continue
            try:
                return await adapter.get_live_quote(symbol)
            except Exception as exc:
                errors.append(f"{adapter.name}: {redact_secrets(str(exc))[:140]}")
        if not errors:
            raise RuntimeError(
                "No Indian broker data adapter configured (set UPSTOX_ACCESS_TOKEN, ANGELONE_*, or FYERS_* in backend env). "
                "Paper fills NEVER fall back to yfinance or stale quotes."
            )
        raise RuntimeError("Indian broker live data unavailable: " + "; ".join(errors))

    async def get_in_candles_since(self, symbol: str, since: datetime, timeframe: str = "1m") -> list[TerminalCandle]:
        for adapter in self.in_adapters:
            if not adapter.is_configured():
                continue
            try:
                bars = await adapter.get_candles_since(symbol, since, timeframe=timeframe)
                if bars:
                    return bars
            except Exception as exc:
                logger.info("Paper broker candles failed (%s): %s", adapter.name, redact_secrets(str(exc)))
        return []

    async def get_in_option_chain(self, underlying: str) -> dict[str, Any]:
        for adapter in self.in_adapters:
            if not adapter.is_configured():
                continue
            res = await adapter.get_option_chain(underlying)
            if res.get("status") == "LIVE":
                return res
        return {
            "symbol": underlying.upper(),
            "status": "UNAVAILABLE",
            "source": "none",
            "reason": "Configure Upstox or Fyers owner token for live NIFTY/BANKNIFTY/SENSEX option chains. Never invents premiums.",
            "strikes": [],
            "expiries": [],
        }

    async def get_replay_candles(
        self, symbol: str, *, timeframe: str = "1d", range_key: str = "1y", cursor_ts: datetime | None = None
    ) -> list[TerminalCandle]:
        """Strictly enforce >= 30 days age on IN_REPLAY so zero future candles ever reach the browser."""
        cutoff = datetime.now(timezone.utc) - timedelta(days=REPLAY_MIN_AGE_DAYS)
        effective_cutoff = min(cutoff, cursor_ts) if cursor_ts else cutoff
        resp = await data_router.get_candles(symbol, market="IN", timeframe=timeframe, range_key=range_key)
        safe: list[TerminalCandle] = []
        for c in resp.candles:
            try:
                ts_dt = datetime.fromisoformat(c.timestamp.replace("Z", "+00:00"))
                if ts_dt.tzinfo is None:
                    ts_dt = ts_dt.replace(tzinfo=timezone.utc)
                if ts_dt <= effective_cutoff:
                    safe.append(c.model_copy(update={"data_state": "HISTORICAL"}))
            except ValueError:
                continue
        return safe


paper_router = IndianPaperRouter()
