from __future__ import annotations

import asyncio
from datetime import datetime, time, timedelta, timezone
import gc
import json
import logging
from pathlib import Path
import threading
from typing import Any

import pandas as pd
import yfinance as yf

from app.core.config import get_settings
from app.schemas.market import MarketStatusResponse, ScannerItem, ScannerListResponse
from app.services.symbols import load_symbols, symbol_map

logger = logging.getLogger("naradmuni.scanner")

IST = timezone(timedelta(hours=5, minutes=30))
DATA_DIR = Path(__file__).resolve().parents[2] / "data"
HOLIDAYS_PATH = DATA_DIR / "nse_holidays.json"
SNAPSHOT_PATH = DATA_DIR / "scanner_snapshot.json"

_state_lock = threading.RLock()
_snapshots: dict[str, list[ScannerItem]] = {
    "gainers": [],
    "losers": [],
    "lows52": [],
    "highs52": [],
    "volume-spikes": [],
    "signals": [],
}
_last_snapshot_at: str | None = None
_universe_count: int = 0
_sse_subscribers: set[asyncio.Queue[str]] = set()
_refresh_in_flight = False


def is_snapshot_stale() -> bool:
    """Return True if snapshot is missing or stale (supports sleeping free-tier hosts)."""
    with _state_lock:
        snap_at = _last_snapshot_at
        has_items = any(_snapshots.values())
    if not snap_at or not has_items:
        return True
    try:
        dt = datetime.fromisoformat(snap_at)
        age_sec = (datetime.now(IST) - dt).total_seconds()
        status = get_market_status()
        max_age = 300 if status.is_open else 21600
        return age_sec > max_age
    except Exception:
        return True


def trigger_wake_refresh_if_stale() -> None:
    """When a free backend host wakes from sleep, refresh snapshot on demand in background."""
    global _refresh_in_flight
    if _refresh_in_flight or not is_snapshot_stale():
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return

    async def _run() -> None:
        global _refresh_in_flight
        if _refresh_in_flight:
            return
        _refresh_in_flight = True
        try:
            await refresh_scanner(force=True)
        finally:
            _refresh_in_flight = False

    loop.create_task(_run())


def load_nse_holidays() -> set[str]:
    if not HOLIDAYS_PATH.exists():
        return set()
    try:
        data = json.loads(HOLIDAYS_PATH.read_text(encoding="utf-8"))
        return {str(d).strip() for d in data.get("holidays", [])}
    except Exception:
        return set()


def _next_open_dt(now_ist: datetime, holidays: set[str]) -> datetime:
    candidate = now_ist.replace(hour=9, minute=15, second=0, microsecond=0)
    if now_ist.time() > time(15, 30) or now_ist.weekday() >= 5 or now_ist.strftime("%Y-%m-%d") in holidays:
        candidate = candidate + timedelta(days=1)
    while candidate.weekday() >= 5 or candidate.strftime("%Y-%m-%d") in holidays:
        candidate = candidate + timedelta(days=1)
    return candidate


def get_market_status(now: datetime | None = None) -> MarketStatusResponse:
    now_ist = (now or datetime.now(IST)).astimezone(IST)
    holidays = load_nse_holidays()
    today_str = now_ist.strftime("%Y-%m-%d")

    is_holiday = today_str in holidays
    is_weekend = now_ist.weekday() >= 5
    in_hours = time(9, 15) <= now_ist.time() <= time(15, 30)

    if is_holiday:
        is_open = False
        status_label = "NSE Holiday"
        reason = "NSE is closed today for a scheduled exchange holiday."
    elif is_weekend:
        is_open = False
        status_label = "Market Closed"
        reason = "Weekend — NSE trades Monday to Friday, 9:15 AM to 3:30 PM IST."
    elif not in_hours:
        is_open = False
        status_label = "Market Closed"
        reason = "Outside market hours (9:15 AM – 3:30 PM IST)."
    else:
        is_open = True
        status_label = "Market Open"
        reason = "NSE regular session is active (free quotes delayed ~15 min)."

    next_open = _next_open_dt(now_ist, holidays)
    with _state_lock:
        snap_at = _last_snapshot_at
        u_size = _universe_count or len(load_symbols())

    return MarketStatusResponse(
        is_open=is_open,
        status_label=status_label,  # type: ignore[arg-type]
        reason=reason,
        ist_now=now_ist.isoformat(timespec="seconds"),
        next_open_ist=next_open.isoformat(timespec="seconds"),
        last_snapshot_at=snap_at,
        universe_size=u_size,
    )


def _compute_item_metrics(sym: str, df: pd.DataFrame) -> ScannerItem | None:
    if df is None or df.empty or len(df) < 10:
        return None
    sub = df.dropna(subset=["Close"]).copy()
    if len(sub) < 10:
        return None

    close = sub["Close"].astype(float)
    high = sub["High"].astype(float)
    low = sub["Low"].astype(float)
    vol = sub["Volume"].astype(float).fillna(0.0)

    price = float(close.iloc[-1])
    prev_close = float(close.iloc[-2])
    if prev_close <= 0 or price <= 0:
        return None

    change_pct = round(((price - prev_close) / prev_close) * 100.0, 2)
    vol_now = int(vol.iloc[-1])
    vol_avg_20 = float(vol.tail(21).iloc[:-1].mean()) if len(vol) >= 21 else float(vol.mean())
    vol_ratio = round(vol_now / vol_avg_20, 2) if vol_avg_20 > 0 else 1.0

    w52_high = float(high.tail(252).max())
    w52_low = float(low.tail(252).min())
    pct_high = round(((price - w52_high) / w52_high) * 100.0, 2) if w52_high > 0 else 0.0
    pct_low = round(((price - w52_low) / w52_low) * 100.0, 2) if w52_low > 0 else 0.0

    sma20 = float(close.tail(20).mean())
    sma50 = float(close.tail(50).mean()) if len(close) >= 50 else sma20

    # Quick technical/momentum score (0-100) for fast market scanning
    score = 45
    if price > sma20:
        score += 12
    else:
        score -= 8
    if price > sma50:
        score += 12
    else:
        score -= 8
    if sma20 > sma50:
        score += 8
    if change_pct > 1.0:
        score += 8
    elif change_pct < -1.5:
        score -= 8
    if vol_ratio >= 1.5 and change_pct > 0:
        score += 10
    if pct_high >= -5.0:
        score += 5
    elif pct_low <= 5.0:
        score -= 5
    score = max(0, min(100, score))

    if score >= 65:
        sig_label = "Bullish"
        reason = f"Above SMA20/50 with {vol_ratio:.1f}x volume and {change_pct:+.2f}% move."
    elif score <= 39:
        sig_label = "Bearish"
        reason = f"Trading below moving averages ({change_pct:+.2f}% today)."
    else:
        sig_label = "Neutral"
        reason = f"Consolidating near moving averages ({change_pct:+.2f}% today)."

    entry = symbol_map().get(sym)
    spark = [round(float(x), 2) for x in close.tail(12).tolist()]
    breakout = round(float(high.tail(20).max()), 2)
    breakdown = round(float(low.tail(20).min()), 2)

    return ScannerItem(
        symbol=sym,
        name=entry.name if entry else sym,
        sector=entry.sector if entry else "NSE Equity",
        price=round(price, 2),
        change_pct=change_pct,
        volume=vol_now,
        volume_ratio=vol_ratio,
        pct_from_52w_high=pct_high,
        pct_from_52w_low=pct_low,
        quick_score=score,
        signal_label=sig_label,  # type: ignore[arg-type]
        one_line_reason=reason,
        sparkline=spark,
        breakout_level=breakout,
        breakdown_level=breakdown,
    )


def build_lists_from_items(items: list[ScannerItem]) -> dict[str, list[ScannerItem]]:
    if not items:
        return {k: [] for k in _snapshots}
    gainers = sorted(items, key=lambda x: x.change_pct, reverse=True)[:20]
    losers = sorted(items, key=lambda x: x.change_pct)[:20]
    lows52 = sorted(items, key=lambda x: x.pct_from_52w_low)[:20]
    highs52 = sorted(items, key=lambda x: x.pct_from_52w_high, reverse=True)[:20]
    vol_spikes = sorted(items, key=lambda x: x.volume_ratio, reverse=True)[:20]
    signals = sorted(
        [x for x in items if x.quick_score >= 65],
        key=lambda x: (x.quick_score, x.volume_ratio),
        reverse=True,
    )[:20]
    return {
        "gainers": gainers,
        "losers": losers,
        "lows52": lows52,
        "highs52": highs52,
        "volume-spikes": vol_spikes,
        "signals": signals,
    }


def _scan_batch_sync(max_symbols: int | None = None) -> tuple[dict[str, list[ScannerItem]], str, int]:
    limit = max_symbols or (100 if get_settings().is_production else 200)
    entries = load_symbols()[:limit]
    tickers = [e.symbol for e in entries]
    items: list[ScannerItem] = []

    # Small sequential chunks keep peak Pandas/yfinance memory well under Render's 512 MB limit.
    chunk_size = 20
    for i in range(0, len(tickers), chunk_size):
        chunk = tickers[i : i + chunk_size]
        raw = None
        try:
            raw = yf.download(
                tickers=chunk,
                period="1y",
                interval="1d",
                group_by="ticker",
                auto_adjust=False,
                progress=False,
                threads=False,
            )
            if raw is None or raw.empty:
                continue
            if isinstance(raw.columns, pd.MultiIndex):
                available_syms = set(raw.columns.get_level_values(0))
                for sym in chunk:
                    if sym in available_syms:
                        item = _compute_item_metrics(sym, raw[sym])
                        if item is not None:
                            items.append(item)
            elif len(chunk) == 1:
                item = _compute_item_metrics(chunk[0], raw)
                if item is not None:
                    items.append(item)
        except Exception as exc:
            logger.warning("Batch download failed on chunk %s: %s", i, exc)
        finally:
            del raw
            gc.collect()

    now_str = datetime.now(IST).isoformat(timespec="seconds")
    lists = build_lists_from_items(items)
    return lists, now_str, len(items)


def _save_snapshot_disk(lists: dict[str, list[ScannerItem]], ts: str, count: int) -> None:
    try:
        payload = {
            "last_snapshot_at": ts,
            "universe_size": count,
            "lists": {k: [item.model_dump() for item in v] for k, v in lists.items()},
        }
        SNAPSHOT_PATH.write_text(json.dumps(payload), encoding="utf-8")
    except Exception as exc:
        logger.warning("Failed to persist scanner snapshot: %s", exc)


def load_snapshot_disk() -> None:
    global _last_snapshot_at, _universe_count
    if not SNAPSHOT_PATH.exists():
        return
    try:
        raw = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
        lists_raw = raw.get("lists", {})
        loaded: dict[str, list[ScannerItem]] = {}
        for k in _snapshots:
            loaded[k] = [ScannerItem(**row) for row in lists_raw.get(k, [])]
        with _state_lock:
            _snapshots.update(loaded)
            _last_snapshot_at = raw.get("last_snapshot_at")
            _universe_count = int(raw.get("universe_size") or 0)
    except Exception as exc:
        logger.warning("Failed to load cached scanner snapshot: %s", exc)


async def refresh_scanner(force: bool = False) -> bool:
    status = get_market_status()
    if not force and not status.is_open:
        return False

    lists, ts, count = await asyncio.to_thread(_scan_batch_sync)
    if count == 0:
        return False

    global _last_snapshot_at, _universe_count
    with _state_lock:
        _snapshots.update(lists)
        _last_snapshot_at = ts
        _universe_count = count

    await asyncio.to_thread(_save_snapshot_disk, lists, ts, count)
    await broadcast_sse_update()
    return True


def get_scanner_list(list_name: str) -> ScannerListResponse:
    status = get_market_status()
    with _state_lock:
        items = list(_snapshots.get(list_name, []))
        snap_ts = _last_snapshot_at or status.ist_now
    return ScannerListResponse(
        list_name=list_name,
        market_open=status.is_open,
        status_label=status.status_label,
        last_updated=snap_ts,
        items=items,
    )


def get_all_snapshots_payload() -> dict[str, Any]:
    status = get_market_status()
    with _state_lock:
        lists_dump = {k: [item.model_dump() for item in v] for k, v in _snapshots.items()}
        snap_ts = _last_snapshot_at or status.ist_now
    return {
        "status": status.model_dump(),
        "last_updated": snap_ts,
        "lists": lists_dump,
    }


async def broadcast_sse_update() -> None:
    if not _sse_subscribers:
        return
    msg = json.dumps(get_all_snapshots_payload())
    dead: list[asyncio.Queue[str]] = []
    for q in list(_sse_subscribers):
        try:
            q.put_nowait(msg)
        except Exception:
            dead.append(q)
    for q in dead:
        _sse_subscribers.discard(q)


def subscribe_sse() -> asyncio.Queue[str]:
    q: asyncio.Queue[str] = asyncio.Queue(maxsize=10)
    _sse_subscribers.add(q)
    return q


def unsubscribe_sse(q: asyncio.Queue[str]) -> None:
    _sse_subscribers.discard(q)


_brief_lock = threading.RLock()
_brief_cache_date: str = ""
_brief_cache_payload: dict[str, Any] | None = None


async def get_morning_brief() -> dict[str, Any]:
    """Generate and cache a daily market brief once per IST day (1 LLM call max)."""
    global _brief_cache_date, _brief_cache_payload
    today = datetime.now(IST).strftime("%Y-%m-%d")
    with _brief_lock:
        if _brief_cache_date == today and _brief_cache_payload is not None:
            return _brief_cache_payload

    from pydantic import BaseModel
    from app.schemas.analysis import DISCLAIMER_TEXT
    from app.services.llm import generate_json_with_meta
    from app.services.llm.guards import contains_banned_language, numbers_grounded_in_input

    status = get_market_status()
    gainers = get_scanner_list("gainers").items[:3]
    losers = get_scanner_list("losers").items[:3]
    signals = get_scanner_list("signals").items[:3]

    payload = {
        "date": today,
        "market_status": status.status_label,
        "top_gainers": [{"symbol": x.symbol, "change_pct": x.change_pct, "price": x.price} for x in gainers],
        "top_losers": [{"symbol": x.symbol, "change_pct": x.change_pct, "price": x.price} for x in losers],
        "bullish_signals": [{"symbol": x.symbol, "quick_score": x.quick_score} for x in signals],
    }

    class _BriefOut(BaseModel):
        headline: str
        summary: str
        highlights: list[str]

    def _rules_brief() -> dict[str, Any]:
        g_txt = ", ".join(f"{x.symbol.removesuffix('.NS')} ({x.change_pct:+.2f}%)" for x in gainers) or "No snapshot yet"
        l_txt = ", ".join(f"{x.symbol.removesuffix('.NS')} ({x.change_pct:+.2f}%)" for x in losers) or "No snapshot yet"
        s_txt = ", ".join(f"{x.symbol.removesuffix('.NS')} ({x.quick_score})" for x in signals) or "No strong signals yet"
        return {
            "headline": f"Market Brief ({today}) — {status.status_label}",
            "summary": f"Top movers from the latest NSE scan. Leaders: {g_txt}.",
            "highlights": [
                f"Top Gainers: {g_txt}",
                f"Top Losers: {l_txt}",
                f"Bullish Scanner Signals: {s_txt}",
            ],
        }

    def _validate_brief(d: dict[str, Any]) -> bool:
        texts = [str(d.get("headline") or ""), str(d.get("summary") or ""), *[str(h) for h in (d.get("highlights") or [])]]
        if any(contains_banned_language(t) for t in texts):
            return False
        ok, _ = numbers_grounded_in_input(texts, payload)
        return ok

    system = (
        "Summarize today's Indian market scanner snapshot in 2-3 calm sentences + 3 bullet highlights. "
        "Use ONLY numbers in the input JSON. Never say buy, sell, sure, or guaranteed. "
        'Return JSON: {"headline":"...","summary":"...","highlights":[3 strings]}'
    )
    out, provider = await generate_json_with_meta(
        system,
        json.dumps(payload),
        _BriefOut,
        task="morning_brief",
        public_data_only=True,
        validator=_validate_brief,
        rules_fallback=_rules_brief,
    )

    brief = {
        "date": today,
        "market_status": status.status_label,
        "headline": out.get("headline") or _rules_brief()["headline"],
        "summary": out.get("summary") or _rules_brief()["summary"],
        "highlights": out.get("highlights") or _rules_brief()["highlights"],
        "provider_used": provider,
        "as_of": status.last_snapshot_at or status.ist_now,
        "disclaimer": DISCLAIMER_TEXT,
    }
    with _brief_lock:
        _brief_cache_date = today
        _brief_cache_payload = brief
    return brief
