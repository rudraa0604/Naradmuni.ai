from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout
from datetime import datetime, timedelta, timezone
import logging
import threading
import time as time_mod
from typing import Any

from cachetools import TTLCache
import pandas as pd
import yfinance as yf

from app.schemas.stocks import (
    IntervalEnum,
    OHLCVBar,
    PeriodEnum,
    StockHistoryResponse,
    StockOverviewResponse,
)
from app.services.symbols import get_symbol_entry, normalize_universal_symbol

logger = logging.getLogger("naradmuni.market_data")

IST = timezone(timedelta(hours=5, minutes=30))

LEGACY_SYMBOL_MAP = {
    "TATAMOTORS.NS": "TMPV.NS",
    "ZOMATO.NS": "ETERNAL.NS",
}

INDEX_SYMBOL_MAP = {
    "NIFTY": "^NSEI",
    "NIFTY50": "^NSEI",
    "NIFTY 50": "^NSEI",
    "^NSEI": "^NSEI",
    "BANKNIFTY": "^NSEBANK",
    "BANK NIFTY": "^NSEBANK",
    "^NSEBANK": "^NSEBANK",
    "FINNIFTY": "NIFTY_FIN_SERVICE.NS",
    "FIN NIFTY": "NIFTY_FIN_SERVICE.NS",
    "NIFTY_FIN_SERVICE.NS": "NIFTY_FIN_SERVICE.NS",
    "MIDCPNIFTY": "^NSEMDCP50",
    "MIDCAPNIFTY": "^NSEMDCP50",
    "^NSEMDCP50": "^NSEMDCP50",
    "SENSEX": "^BSESN",
    "^BSESN": "^BSESN",
    "INDIAVIX": "^INDIAVIX",
    "^INDIAVIX": "^INDIAVIX",
}

DEFAULT_INTERVAL_BY_PERIOD: dict[PeriodEnum, IntervalEnum] = {
    PeriodEnum.D1: IntervalEnum.M5,
    PeriodEnum.W1: IntervalEnum.M15,
    PeriodEnum.M1: IntervalEnum.D1,
    PeriodEnum.M6: IntervalEnum.D1,
    PeriodEnum.Y1: IntervalEnum.D1,
    PeriodEnum.Y5: IntervalEnum.WK1,
}

INTRADAY_INTERVALS = {
    IntervalEnum.M1,
    IntervalEnum.M2,
    IntervalEnum.M3,
    IntervalEnum.M5,
    IntervalEnum.M7,
    IntervalEnum.M10,
    IntervalEnum.M14,
    IntervalEnum.M15,
    IntervalEnum.M30,
    IntervalEnum.H1,
}

RESAMPLE_1M_MINUTES: dict[IntervalEnum, int] = {
    IntervalEnum.M3: 3,
    IntervalEnum.M7: 7,
    IntervalEnum.M10: 10,
    IntervalEnum.M14: 14,
}

YF_PERIOD_MAP: dict[PeriodEnum, str] = {
    PeriodEnum.D1: "5d",
    PeriodEnum.W1: "5d",
    PeriodEnum.M1: "1mo",
    PeriodEnum.M6: "6mo",
    PeriodEnum.Y1: "1y",
    PeriodEnum.Y5: "5y",
}

_cache_lock = threading.RLock()
_quote_cache: TTLCache[str, dict[str, Any]] = TTLCache(maxsize=200, ttl=300)
_history_cache: TTLCache[str, tuple[pd.DataFrame, str]] = TTLCache(maxsize=120, ttl=300)
_info_cache: TTLCache[str, tuple[dict[str, Any], str]] = TTLCache(maxsize=200, ttl=1800)
_nse_price_cache: TTLCache[str, float | None] = TTLCache(maxsize=200, ttl=300)
_inflight_locks: dict[str, threading.Lock] = {}
_nse_fail_streak: int = 0
_nse_blocked_until: float = 0.0


def _get_key_lock(key: str) -> threading.Lock:
    with _cache_lock:
        if len(_inflight_locks) > 400:
            idle_keys = [k for k, lk in _inflight_locks.items() if not lk.locked()]
            for k in idle_keys[:200]:
                _inflight_locks.pop(k, None)
        lock = _inflight_locks.get(key)
        if lock is None:
            lock = threading.Lock()
            _inflight_locks[key] = lock
        return lock


def ist_now_iso() -> str:
    return datetime.now(IST).isoformat(timespec="seconds")


def resolve_fetch_symbol(symbol: str) -> str:
    sym = symbol.strip().upper()
    if sym in INDEX_SYMBOL_MAP:
        return INDEX_SYMBOL_MAP[sym]
    norm = normalize_universal_symbol(sym)
    return LEGACY_SYMBOL_MAP.get(norm, norm)


def _safe_float(val: Any) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
        if pd.isna(f):
            return None
        return round(f, 2)
    except (TypeError, ValueError):
        return None


def _safe_int(val: Any) -> int | None:
    if val is None:
        return None
    try:
        if pd.isna(val):
            return None
        return int(val)
    except (TypeError, ValueError):
        return None


INDEX_FRIENDLY_NAMES = {
    "^NSEI": "NIFTY 50",
    "^NSEBANK": "BANK NIFTY",
    "NIFTY_FIN_SERVICE.NS": "FINNIFTY",
    "^NSEMDCP50": "MIDCAP NIFTY",
    "^BSESN": "SENSEX",
    "^INDIAVIX": "INDIA VIX",
}

def _clean_ohlcv_df(df: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """Drop NaN closes, duplicate timestamps, and zero-volume bad historical bars."""
    if df is None or df.empty:
        return pd.DataFrame(), 0
    before = len(df)
    work = df.copy()
    work = work[~work.index.duplicated(keep="last")]
    work = work.dropna(subset=["Open", "High", "Low", "Close"])
    if "Volume" in work.columns and len(work) > 5:
        vol = work["Volume"].fillna(0)
        # Skip zero-volume holiday/bad-tick bars on equities (avoid dropping valid index series)
        non_zero = (vol > 0) | (work.index == work.index[-1])
        if non_zero.sum() >= max(5, int(len(work) * 0.5)):
            work = work[non_zero]
    skipped = max(0, before - len(work))
    return work, skipped


def _fetch_nse_price_sync(symbol: str) -> float | None:
    """Cross-check latest NSE price via nsepython with fast circuit breaker for cloud IPs."""
    global _nse_fail_streak, _nse_blocked_until
    if not symbol.endswith(".NS") or symbol.startswith("NIFTY_"):
        return None
    now_m = time_mod.monotonic()
    with _cache_lock:
        if symbol in _nse_price_cache:
            return _nse_price_cache[symbol]
        if now_m < _nse_blocked_until:
            return None

    base = symbol.removesuffix(".NS")

    def _query() -> float | None:
        try:
            from nsepython import nse_eq  # type: ignore

            data = nse_eq(base)
            if isinstance(data, dict):
                price_info = data.get("priceInfo") or {}
                lp = _safe_float(price_info.get("lastPrice"))
                if lp and lp > 0:
                    return lp
        except Exception:
            return None
        return None

    val: float | None = None
    pool = ThreadPoolExecutor(max_workers=1)
    fut = pool.submit(_query)
    try:
        val = fut.result(timeout=0.9)
    except (FuturesTimeout, Exception):
        val = None
    finally:
        pool.shutdown(wait=False, cancel_futures=True)

    with _cache_lock:
        if val is None:
            _nse_fail_streak += 1
            if _nse_fail_streak >= 2:
                _nse_blocked_until = time_mod.monotonic() + 1800.0
        else:
            _nse_fail_streak = 0
        _nse_price_cache[symbol] = val
    return val


def _compute_data_quality(
    df: pd.DataFrame,
    price: float | None,
    market_cap: float | None,
    mismatch_warning: str | None,
    nse_price: float | None,
) -> str:
    if price is None or df.empty:
        return "stale"
    try:
        last_dt = df.index[-1].date() if hasattr(df.index[-1], "date") else None
        if last_dt is not None:
            age_days = (datetime.now(IST).date() - last_dt).days
            if age_days > 5:
                return "stale"
    except Exception:
        pass
    if mismatch_warning or market_cap is None:
        return "partial"
    if nse_price is not None:
        return "fresh"
    return "delayed"


def _resample_from_1m(df: pd.DataFrame, minutes: int) -> pd.DataFrame:
    """Resample 1-minute OHLCV candles into exact 3m/7m/10m/14m bars aligned to IST market sessions."""
    if df is None or df.empty:
        return pd.DataFrame()
    work = df.copy()
    if hasattr(work.index, "tz_convert") and work.index.tz is not None:
        work.index = work.index.tz_convert(IST)
    parts: list[pd.DataFrame] = []
    for _, day_df in work.groupby(work.index.date):
        agg = (
            day_df.resample(f"{minutes}min", origin="start")
            .agg(
                {
                    "Open": "first",
                    "High": "max",
                    "Low": "min",
                    "Close": "last",
                    "Volume": "sum",
                }
            )
            .dropna(subset=["Open", "High", "Low", "Close"])
        )
        if not agg.empty:
            parts.append(agg)
    return pd.concat(parts) if parts else pd.DataFrame()


def _download_history_sync(
    symbol: str,
    period: PeriodEnum,
    interval: IntervalEnum,
    *,
    fresh: bool = False,
) -> tuple[pd.DataFrame, str]:
    fetch_sym = resolve_fetch_symbol(symbol)
    cache_key = f"{fetch_sym}:{period.value}:{interval.value}"
    if not fresh:
        with _cache_lock:
            cached = _history_cache.get(cache_key)
            if cached is not None:
                return cached[0].copy(), cached[1]

    # Reuse shared 2Y daily window for 1M/6M/1Y daily charts to avoid extra Yahoo hits
    if interval == IntervalEnum.D1 and period in (PeriodEnum.M1, PeriodEnum.M6, PeriodEnum.Y1):
        full_df, as_of = _download_daily_window_sync(fetch_sym, yf_period="2y", auto_adjust=False)
        if not full_df.empty:
            days_map = {PeriodEnum.M1: 31, PeriodEnum.M6: 185, PeriodEnum.Y1: 366}
            cutoff = full_df.index[-1] - pd.Timedelta(days=days_map[period])
            sliced = full_df[full_df.index >= cutoff].copy()
            with _cache_lock:
                _history_cache[cache_key] = (sliced.copy(), as_of)
            return sliced, as_of

    # Resample custom minute timeframes (3m, 7m, 10m, 14m) cleanly from 5d of raw 1m bars
    resample_mins = RESAMPLE_1M_MINUTES.get(interval)
    yf_interval = "1m" if resample_mins else interval.value
    if interval in (IntervalEnum.M1, IntervalEnum.M2) or resample_mins:
        yf_period = "5d"
    elif interval in (IntervalEnum.M15, IntervalEnum.M30):
        yf_period = "1mo"
    elif interval == IntervalEnum.H1:
        yf_period = "3mo"
    else:
        yf_period = YF_PERIOD_MAP[period]

    df = pd.DataFrame()
    for attempt in range(2):
        try:
            ticker = yf.Ticker(fetch_sym)
            df = ticker.history(period=yf_period, interval=yf_interval, auto_adjust=False)
            if df is not None and not df.empty:
                break
        except Exception as exc:
            logger.warning("yfinance history attempt %s failed for %s: %s", attempt + 1, fetch_sym, exc)

    # Fallback to .BO if .NS returned empty
    if (df is None or df.empty) and fetch_sym.endswith(".NS") and not fetch_sym.startswith("NIFTY_"):
        bo_sym = f"{fetch_sym[:-3]}.BO"
        try:
            df = yf.Ticker(bo_sym).history(period=yf_period, interval=yf_interval, auto_adjust=False)
        except Exception as exc:
            logger.warning("yfinance .BO fallback failed for %s: %s", bo_sym, exc)

    if df is None:
        df = pd.DataFrame()

    if not df.empty:
        df, _ = _clean_ohlcv_df(df)
        if resample_mins:
            df = _resample_from_1m(df, resample_mins)
        elif interval == IntervalEnum.M1 and len(df) > 750:
            # Keep latest ~2 NSE trading sessions of 1m bars so indicators & scroll pan stay snappy
            df = df.tail(750)
        # For default 1D 5m view, slice latest session cleanly when 1D selected without explicit minute override
        elif period == PeriodEnum.D1 and interval == IntervalEnum.M5 and isinstance(df.index, pd.DatetimeIndex) and not df.empty:
            last_date = df.index[-1].date()
            df = df[df.index.date == last_date]

    as_of = ist_now_iso()
    if not df.empty:
        with _cache_lock:
            _history_cache[cache_key] = (df.copy(), as_of)
    return df, as_of


def _fetch_info_sync(symbol: str) -> tuple[dict[str, Any], str]:
    fetch_sym = resolve_fetch_symbol(symbol)
    with _cache_lock:
        cached = _info_cache.get(fetch_sym)
        if cached is not None:
            return dict(cached[0]), cached[1]

    # Singleflight lock so overview and fundamentals share one Yahoo .info call
    with _get_key_lock(f"info:{fetch_sym}"):
        with _cache_lock:
            cached = _info_cache.get(fetch_sym)
            if cached is not None:
                return dict(cached[0]), cached[1]

        info: dict[str, Any] = {}
        for attempt in range(2):
            try:
                raw = yf.Ticker(fetch_sym).info
                if isinstance(raw, dict) and raw:
                    info = raw
                    break
            except Exception as exc:
                logger.warning("yfinance info attempt %s failed for %s: %s", attempt + 1, fetch_sym, exc)

        as_of = ist_now_iso()
        if info:
            with _cache_lock:
                _info_cache[fetch_sym] = (dict(info), as_of)
        return info, as_of


def _fetch_overview_sync(symbol: str) -> StockOverviewResponse:
    fetch_sym = resolve_fetch_symbol(symbol)
    with _cache_lock:
        cached = _quote_cache.get(fetch_sym)
        if cached is not None:
            return StockOverviewResponse(**cached)

    entry = get_symbol_entry(fetch_sym)
    with ThreadPoolExecutor(max_workers=3) as pool:
        f_info = pool.submit(_fetch_info_sync, fetch_sym)
        f_df = pool.submit(_download_history_sync, fetch_sym, PeriodEnum.M1, IntervalEnum.D1)
        f_nse = pool.submit(_fetch_nse_price_sync, fetch_sym)
        info, as_of = f_info.result()
        df, hist_as_of = f_df.result()
        nse_price = f_nse.result()

    price = _safe_float(info.get("currentPrice") or info.get("regularMarketPrice"))
    prev_close = _safe_float(info.get("previousClose") or info.get("regularMarketPreviousClose"))
    open_px = _safe_float(info.get("open") or info.get("regularMarketOpen"))
    day_high = _safe_float(info.get("dayHigh") or info.get("regularMarketDayHigh"))
    day_low = _safe_float(info.get("dayLow") or info.get("regularMarketDayLow"))
    volume = _safe_int(info.get("volume") or info.get("regularMarketVolume"))
    week52_high = _safe_float(info.get("fiftyTwoWeekHigh"))
    week52_low = _safe_float(info.get("fiftyTwoWeekLow"))

    if not df.empty:
        latest = df.iloc[-1]
        if price is None:
            price = _safe_float(latest.get("Close"))
        if prev_close is None and len(df) >= 2:
            prev_close = _safe_float(df.iloc[-2].get("Close"))
        if open_px is None:
            open_px = _safe_float(latest.get("Open"))
        if day_high is None:
            day_high = _safe_float(latest.get("High"))
        if day_low is None:
            day_low = _safe_float(latest.get("Low"))
        if volume is None:
            volume = _safe_int(latest.get("Volume"))

    change: float | None = None
    change_pct: float | None = None
    if price is not None and prev_close is not None and prev_close != 0:
        change = round(price - prev_close, 2)
        change_pct = round((change / prev_close) * 100.0, 2)

    mismatch_warning: str | None = None
    if price is not None and nse_price is not None and max(price, nse_price) > 0:
        diff_pct = abs(price - nse_price) / max(price, nse_price)
        if diff_pct > 0.01:
            mismatch_warning = (
                f"Price differs by {diff_pct * 100:.1f}% across free sources "
                f"(yfinance ₹{price} vs NSE ₹{nse_price})."
            )

    _, skipped_bars = _clean_ohlcv_df(df)
    market_cap = _safe_float(info.get("marketCap"))
    quality = _compute_data_quality(df, price, market_cap, mismatch_warning, nse_price)

    def _resolve_exchange(sym: str, info_dict: dict[str, Any]) -> str:
        if sym.endswith(".BO"):
            return "BSE"
        if sym.endswith(".NS"):
            return "NSE"
        if sym.endswith("-USD"):
            return "CRYPTO"
        if sym.endswith("=F"):
            return str(info_dict.get("exchange") or "COMEX")
        if sym.endswith("=X"):
            return "FOREX"
        if sym.startswith("^"):
            return "INDEX"
        return str(info_dict.get("exchange") or "GLOBAL")

    def _resolve_currency(sym: str, info_dict: dict[str, Any]) -> str:
        cur = str(info_dict.get("currency") or "").strip().upper()
        if cur:
            return cur
        if sym.endswith((".NS", ".BO")) or sym in INDEX_FRIENDLY_NAMES:
            return "INR"
        if sym.endswith("INR=X"):
            return "INR"
        if sym.endswith(("-USD", "=F")) or not sym.startswith("^"):
            return "USD"
        return "PTS"

    data_available = price is not None
    payload = StockOverviewResponse(
        symbol=fetch_sym,
        name=(
            INDEX_FRIENDLY_NAMES.get(fetch_sym)
            or (entry.name if entry else None)
            or info.get("longName")
            or info.get("shortName")
            or fetch_sym
        ),
        sector=("Market Index" if fetch_sym in INDEX_FRIENDLY_NAMES else (entry.sector if entry else info.get("sector"))),
        price=price,
        change=change,
        change_pct=change_pct,
        prev_close=prev_close,
        open=open_px,
        day_high=day_high,
        day_low=day_low,
        volume=volume,
        market_cap=market_cap,
        week52_high=week52_high,
        week52_low=week52_low,
        currency=_resolve_currency(fetch_sym, info),
        exchange=_resolve_exchange(fetch_sym, info),
        as_of=as_of if info else hist_as_of,
        is_delayed=(quality != "fresh"),
        data_quality=quality,  # type: ignore[arg-type]
        nse_cross_price=nse_price,
        data_mismatch_warning=mismatch_warning,
        skipped_bad_bars=skipped_bars,
        data_available=data_available,
    )
    if data_available:
        with _cache_lock:
            _quote_cache[fetch_sym] = payload.model_dump()
    return payload


async def fetch_ohlcv_df(
    symbol: str,
    period: PeriodEnum = PeriodEnum.Y1,
    interval: IntervalEnum | None = None,
    *,
    fresh: bool = False,
) -> tuple[pd.DataFrame, IntervalEnum, str]:
    chosen_interval = interval or DEFAULT_INTERVAL_BY_PERIOD[period]
    df, as_of = await asyncio.to_thread(
        _download_history_sync, symbol, period, chosen_interval, fresh=fresh
    )
    return df, chosen_interval, as_of


def _download_daily_window_sync(
    symbol: str, yf_period: str = "2y", *, auto_adjust: bool = False
) -> tuple[pd.DataFrame, str]:
    fetch_sym = resolve_fetch_symbol(symbol)
    cache_key = f"{fetch_sym}:daily:{yf_period}:adj={int(auto_adjust)}"
    with _cache_lock:
        cached = _history_cache.get(cache_key)
        if cached is not None:
            return cached[0].copy(), cached[1]

    # Singleflight lock avoids duplicate parallel Yahoo Finance hits for the same ticker
    with _get_key_lock(cache_key):
        with _cache_lock:
            cached = _history_cache.get(cache_key)
            if cached is not None:
                return cached[0].copy(), cached[1]

        df = pd.DataFrame()
        for attempt in range(2):
            try:
                df = yf.Ticker(fetch_sym).history(
                    period=yf_period, interval="1d", auto_adjust=auto_adjust
                )
                if df is not None and not df.empty:
                    break
            except Exception as exc:
                logger.warning("yfinance daily window attempt %s failed for %s: %s", attempt + 1, fetch_sym, exc)
        if (df is None or df.empty) and fetch_sym.endswith(".NS"):
            bo_sym = f"{fetch_sym[:-3]}.BO"
            try:
                df = yf.Ticker(bo_sym).history(
                    period=yf_period, interval="1d", auto_adjust=auto_adjust
                )
            except Exception:
                pass
        if df is None:
            df = pd.DataFrame()
        if not df.empty:
            df, _ = _clean_ohlcv_df(df)
        as_of = ist_now_iso()
        if not df.empty:
            with _cache_lock:
                _history_cache[cache_key] = (df.copy(), as_of)
        return df, as_of


async def fetch_daily_df(
    symbol: str, yf_period: str = "2y", *, auto_adjust: bool = False
) -> tuple[pd.DataFrame, str]:
    return await asyncio.to_thread(_download_daily_window_sync, symbol, yf_period, auto_adjust=auto_adjust)


async def get_info(symbol: str) -> tuple[dict[str, Any], str]:
    return await asyncio.to_thread(_fetch_info_sync, symbol)


async def get_overview(symbol: str) -> StockOverviewResponse:
    return await asyncio.to_thread(_fetch_overview_sync, symbol)


async def get_history(
    symbol: str,
    period: PeriodEnum = PeriodEnum.Y1,
    interval: IntervalEnum | None = None,
    *,
    fresh: bool = False,
) -> StockHistoryResponse:
    fetch_sym = resolve_fetch_symbol(symbol)
    df, chosen_interval, as_of = await fetch_ohlcv_df(fetch_sym, period, interval, fresh=fresh)
    bars: list[OHLCVBar] = []
    if not df.empty:
        intraday = chosen_interval in INTRADAY_INTERVALS
        for idx, row in df.iterrows():
            o = _safe_float(row.get("Open"))
            h = _safe_float(row.get("High"))
            l = _safe_float(row.get("Low"))
            c = _safe_float(row.get("Close"))
            v = _safe_int(row.get("Volume")) or 0
            if None in (o, h, l, c):
                continue
            if hasattr(idx, "tz_convert") and idx.tzinfo is not None:
                dt = idx.tz_convert(IST)
            elif hasattr(idx, "to_pydatetime"):
                dt = idx.to_pydatetime()
            else:
                dt = idx
            time_str = (
                dt.strftime("%Y-%m-%d %H:%M")
                if intraday and hasattr(dt, "strftime")
                else (dt.strftime("%Y-%m-%d") if hasattr(dt, "strftime") else str(idx))
            )
            bars.append(OHLCVBar(time=time_str, open=o, high=h, low=l, close=c, volume=v))

    return StockHistoryResponse(
        symbol=fetch_sym,
        period=period,
        interval=chosen_interval,
        bars=bars,
        as_of=as_of,
        data_available=len(bars) > 0,
    )
