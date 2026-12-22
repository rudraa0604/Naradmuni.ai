from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
import json
import math
from pathlib import Path

from app.terminal.data.models import MarketType, QualityReport, TerminalCandle

IST = timezone(timedelta(hours=5, minutes=30))
HOLIDAYS_PATH = Path(__file__).resolve().parents[3] / "data" / "nse_holidays.json"

TIMEFRAME_SECONDS: dict[str, int] = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "4h": 14400,
    "1d": 86400,
    "1w": 604800,
    "1mo": 2592000,
}


def _load_nse_holidays() -> set[str]:
    if not HOLIDAYS_PATH.exists():
        return set()
    try:
        data = json.loads(HOLIDAYS_PATH.read_text(encoding="utf-8"))
        return {str(d).strip() for d in data.get("holidays", [])}
    except Exception:
        return set()


def get_session_label(market: MarketType, now: datetime | None = None) -> tuple[str, bool]:
    """Return (label, is_open) for the given market."""
    now_utc = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    if market == "CRYPTO":
        return "24x7 open", True
    if market == "IN":
        now_ist = now_utc.astimezone(IST)
        holidays = _load_nse_holidays()
        if now_ist.strftime("%Y-%m-%d") in holidays:
            return "NSE holiday", False
        if now_ist.weekday() >= 5:
            return "NSE weekend closed", False
        if time(9, 15) <= now_ist.time() <= time(15, 30):
            return "NSE open", True
        return "NSE closed", False
    # Global equities (approximate US NYSE/NASDAQ UTC session reference)
    if now_utc.weekday() >= 5:
        return "Global weekend closed", False
    if time(13, 30) <= now_utc.time() <= time(21, 0):
        return "Global regular session", True
    return "Global off-hours", False


def _parse_ts(ts: str) -> datetime | None:
    try:
        s = ts.replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def inspect_candles(
    candles: list[TerminalCandle],
    *,
    market: MarketType,
    timeframe: str,
    now: datetime | None = None,
) -> tuple[list[TerminalCandle], QualityReport]:
    """Validate OHLC integrity, detect duplicates/gaps/outliers/staleness without inventing bars."""
    now_utc = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    session_label, session_open = get_session_label(market, now_utc)
    issues: list[str] = []

    if not candles:
        issues.append("No candles returned.")
        return [], QualityReport(
            total_candles=0,
            is_stale=True,
            market_session=session_label,
            issues=issues,
        )

    tf_sec = TIMEFRAME_SECONDS.get(timeframe.lower(), 86400)
    seen_ts: set[str] = set()
    duplicates = 0
    invalid_ohlc = 0
    valid_candles: list[TerminalCandle] = []

    for c in sorted(candles, key=lambda item: item.timestamp):
        dt = _parse_ts(c.timestamp)
        if dt is None:
            invalid_ohlc += 1
            continue
        ts_norm = dt.isoformat(timespec="seconds")
        if ts_norm in seen_ts:
            duplicates += 1
            continue

        vals = (c.open, c.high, c.low, c.close, c.volume)
        if any(not math.isfinite(v) for v in vals):
            invalid_ohlc += 1
            continue
        if c.open <= 0 or c.high <= 0 or c.low <= 0 or c.close <= 0 or c.volume < 0:
            invalid_ohlc += 1
            continue
        if c.high < max(c.open, c.close) or c.low > min(c.open, c.close) or c.high < c.low:
            invalid_ohlc += 1
            continue

        seen_ts.add(ts_norm)
        valid_candles.append(c.model_copy(update={"timestamp": ts_norm}))

    gaps = 0
    outliers = 0
    prev_dt: datetime | None = None
    prev_close: float | None = None

    for c in valid_candles:
        dt = _parse_ts(c.timestamp)
        if prev_dt is not None and dt is not None:
            delta = (dt - prev_dt).total_seconds()
            # Allow weekends/holidays on non-crypto daily+ bars
            gap_threshold = tf_sec * (4.5 if market != "CRYPTO" and tf_sec >= 86400 else 2.5)
            if delta > gap_threshold:
                gaps += 1
        if prev_close is not None and prev_close > 0:
            move_pct = abs(c.close - prev_close) / prev_close
            if move_pct >= 0.45:
                outliers += 1
        prev_dt = dt
        prev_close = c.close

    stale_age_seconds: int | None = None
    is_stale = False
    if valid_candles:
        last_dt = _parse_ts(valid_candles[-1].timestamp)
        if last_dt is not None:
            stale_age_seconds = max(0, int((now_utc - last_dt).total_seconds()))
            if market == "CRYPTO":
                stale_limit = max(tf_sec * 3, 600)
                is_stale = stale_age_seconds > stale_limit
            elif session_open:
                stale_limit = max(tf_sec * 3, 3600)
                is_stale = stale_age_seconds > stale_limit
            else:
                # Off-hours: flag only if older than 5 days for daily/intraday
                is_stale = stale_age_seconds > 5 * 86400

    if duplicates:
        issues.append(f"Removed {duplicates} duplicate candle(s).")
    if invalid_ohlc:
        issues.append(f"Flagged/dropped {invalid_ohlc} invalid OHLC candle(s).")
    if gaps:
        issues.append(f"Detected {gaps} time gap(s) in series.")
    if outliers:
        issues.append(f"Flagged {outliers} large price outlier jump(s) (>=45%).")
    if is_stale and stale_age_seconds is not None:
        issues.append(f"Series appears stale (age {stale_age_seconds}s).")

    return valid_candles, QualityReport(
        total_candles=len(valid_candles),
        duplicates_found=duplicates,
        gaps_found=gaps,
        invalid_ohlc_found=invalid_ohlc,
        outliers_found=outliers,
        is_stale=is_stale,
        stale_age_seconds=stale_age_seconds,
        market_session=session_label,
        issues=issues,
    )
