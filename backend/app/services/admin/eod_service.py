"""Phase A2: EOD snapshot, 52-week board, daily pattern scan & Pattern Lab scorecard.

Reuses existing `market_data`, `symbols`, `patterns_engine`, and `scanner` modules.
Never duplicates indicator/pattern algorithms.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session
from ta.trend import EMAIndicator
from ta.volatility import AverageTrueRange
from ta.momentum import RSIIndicator

from app.models.admin_dashboard import AdmAlert, AdmEodSnapshot, AdmPatternEvent, AdmPatternStat
from app.services import market_data, symbols
from app.terminal.data.models import TerminalCandle
from app.terminal.patterns_engine import detect_candlestick_patterns, detect_chart_patterns_and_structure

logger = logging.getLogger("naradmuni.admin.eod")
IST = timezone(timedelta(hours=5, minutes=30))

CORE_IN_UNIVERSE = [
    "RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "ICICIBANK.NS", "INFY.NS", "SBIN.NS",
    "BHARTIARTL.NS", "ITC.NS", "LT.NS", "KOTAKBANK.NS", "AXISBANK.NS", "HINDUNILVR.NS",
    "BAJFINANCE.NS", "MARUTI.NS", "SUNPHARMA.NS", "TITAN.NS", "ASIANPAINT.NS", "NTPC.NS",
    "POWERGRID.NS", "ONGC.NS", "COALINDIA.NS", "TATASTEEL.NS", "TATAPOWER.NS", "M&M.NS",
    "ADANIENT.NS", "ADANIPORTS.NS", "WIPRO.NS", "HCLTECH.NS", "JSWSTEEL.NS", "HINDALCO.NS",
    "ULTRACEMCO.NS", "CIPLA.NS", "DRREDDY.NS", "HEROMOTOCO.NS", "EICHERMOT.NS", "GRASIM.NS",
    "INDUSINDBK.NS", "TRENT.NS", "HAL.NS", "BEL.NS", "DLF.NS", "PNB.NS", "BANKBARODA.NS",
    "CANBK.NS", "FEDERALBNK.NS", "IRCTC.NS", "VEDL.NS", "INDIGO.NS", "BAJAJ-AUTO.NS",
    "TECHM.NS", "APOLLOHOSP.NS", "DIVISLAB.NS", "BRITANNIA.NS", "NESTLEIND.NS", "SHREECEM.NS",
    "TATACONSUM.NS", "BPCL.NS", "IOC.NS", "GAIL.NS", "SIEMENS.NS", "ABB.NS",
]


def ist_today_str() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d")


def _df_to_terminal_candles(df: pd.DataFrame) -> list[TerminalCandle]:
    out: list[TerminalCandle] = []
    for idx, row in df.iterrows():
        ts = idx.isoformat() if hasattr(idx, "isoformat") else str(idx)
        out.append(
            TerminalCandle(
                timestamp=ts,
                open=float(row["Open"]),
                high=float(row["High"]),
                low=float(row["Low"]),
                close=float(row["Close"]),
                volume=float(row.get("Volume", 0.0) or 0.0),
            )
        )
    return out


def compute_setup_levels(
    *,
    direction: str,
    close: float,
    atr: float | None,
    invalidation: float | None = None,
) -> tuple[float, float, float, float, float]:
    """Return (entry_low, entry_high, stop_loss, target, rr)."""
    entry_low = round(close * 0.996, 2)
    entry_high = round(close * 1.004, 2)
    entry_mid = close
    raw_dist = (atr * 1.5) if (atr and atr > 0) else (close * 0.025)
    min_dist = close * 0.008
    max_dist = close * 0.06
    dist = max(min_dist, min(max_dist, raw_dist))

    if direction == "bearish":
        sl = round(entry_mid + dist, 2)
        if invalidation and entry_mid < invalidation <= entry_mid + max_dist:
            sl = round(invalidation, 2)
        risk = max(0.01, sl - entry_mid)
        target = round(entry_mid - risk * 2.0, 2)
        rr = round((entry_mid - target) / risk, 2)
    else:
        sl = round(entry_mid - dist, 2)
        if invalidation and entry_mid - max_dist <= invalidation < entry_mid:
            sl = round(invalidation, 2)
        risk = max(0.01, entry_mid - sl)
        target = round(entry_mid + risk * 2.0, 2)
        rr = round((target - entry_mid) / risk, 2)
    return entry_low, entry_high, sl, target, rr


def _create_pattern_alert_if_new(
    db: Session,
    *,
    seen_alert_keys: set[str],
    trade_date: str,
    symbol: str,
    pattern_name: str,
    direction: str,
    timeframe: str,
    entry_low: float,
    entry_high: float,
    stop_loss: float,
    target: float,
    close_price: float,
) -> bool:
    dedupe_key = f"pat:{trade_date}:{timeframe}:{symbol}:{pattern_name}"
    if dedupe_key in seen_alert_keys:
        return False
    if db.query(AdmAlert.id).filter(AdmAlert.dedupe_key == dedupe_key).first():
        seen_alert_keys.add(dedupe_key)
        return False
    label = "BUY setup (paper trading)" if direction == "bullish" else "SELL setup (paper trading)"
    sev = "green" if direction == "bullish" else "red"
    db.add(
        AdmAlert(
            alert_type="pattern",
            severity=sev,
            symbol=symbol,
            title=f"{symbol}: {pattern_name} ({timeframe})",
            message=(
                f"{label} detected at ₹{close_price:.2f}. "
                f"Entry ₹{entry_low:.2f}–₹{entry_high:.2f} | SL ₹{stop_loss:.2f} | Target ₹{target:.2f}. "
                "Paper trading only. Educational. Not investment advice."
            ),
            payload={
                "pattern": pattern_name,
                "direction": direction,
                "timeframe": timeframe,
                "entry_low": entry_low,
                "entry_high": entry_high,
                "stop_loss": stop_loss,
                "target": target,
            },
            dedupe_key=dedupe_key,
        )
    )
    seen_alert_keys.add(dedupe_key)
    return True


def _update_pattern_stats_from_df(
    pattern_buckets: dict[tuple[str, str], list[tuple[float | None, float | None, float | None]]],
    df: pd.DataFrame,
    work_patterns: list[dict[str, Any]],
) -> None:
    n = len(df)
    closes = df["Close"].astype(float).tolist()
    vols = df["Volume"].astype(float).tolist() if "Volume" in df.columns else [0.0] * n
    vol_ma = pd.Series(vols).rolling(20).mean().tolist()
    offset = max(0, n - min(180, n))

    for p in work_patterns:
        if p.get("status") == "invalidated":
            continue
        pname = str(p.get("pattern") or "")
        if not pname:
            continue
        idx = int(p.get("index", -1)) + offset
        if idx < 0 or idx >= n - 1:
            continue
        base = closes[idx]
        if base <= 0:
            continue
        r1 = ((closes[idx + 1] - base) / base) * 100.0 if idx + 1 < n else None
        r3 = ((closes[idx + 3] - base) / base) * 100.0 if idx + 3 < n else None
        r5 = ((closes[idx + 5] - base) / base) * 100.0 if idx + 5 < n else None
        pattern_buckets.setdefault((pname, "all"), []).append((r1, r3, r5))
        vr = (vols[idx] / vol_ma[idx]) if (vol_ma[idx] and vol_ma[idx] > 0) else 0.0
        if p.get("trend_context") == "with trend" and vr >= 1.1:
            pattern_buckets.setdefault((pname, "confirmed_vol_trend"), []).append((r1, r3, r5))


def _save_pattern_stats(
    db: Session,
    buckets: dict[tuple[str, str], list[tuple[float | None, float | None, float | None]]],
) -> int:
    count = 0
    for (pname, fkey), rows in buckets.items():
        if not rows:
            continue
        r1s = [r[0] for r in rows if r[0] is not None]
        r3s = [r[1] for r in rows if r[1] is not None]
        r5s = [r[2] for r in rows if r[2] is not None]

        def _up_pct(vals: list[float]) -> float | None:
            return round((sum(1 for v in vals if v > 0) / len(vals)) * 100.0, 1) if vals else None

        def _avg(vals: list[float]) -> float | None:
            return round(sum(vals) / len(vals), 2) if vals else None

        existing = (
            db.query(AdmPatternStat)
            .filter(AdmPatternStat.pattern_name == pname, AdmPatternStat.filter_key == fkey)
            .first()
        )
        if existing is None:
            existing = AdmPatternStat(pattern_name=pname, filter_key=fkey)
            db.add(existing)
        existing.sample_count = len(rows)
        existing.up_1d_pct = _up_pct(r1s)
        existing.up_3d_pct = _up_pct(r3s)
        existing.up_5d_pct = _up_pct(r5s)
        existing.avg_1d_pct = _avg(r1s)
        existing.avg_3d_pct = _avg(r3s)
        existing.avg_5d_pct = _avg(r5s)
        count += 1
    return count


async def run_eod_scan(
    db: Session,
    *,
    trade_date: str | None = None,
    universe: list[str] | None = None,
    max_symbols: int = 40,
) -> dict[str, Any]:
    """Pull daily OHLCV, save `adm_eod_snapshots`, scan patterns, update `adm_pattern_stats`."""
    tdate = trade_date or ist_today_str()
    targets = (universe or CORE_IN_UNIVERSE)[:max_symbols]
    sym_lookup = symbols.symbol_map()

    snap_saved = 0
    events_saved = 0
    alerts_created = 0
    errors = 0
    pattern_buckets: dict[tuple[str, str], list[tuple[float | None, float | None, float | None]]] = {}
    seen_pattern_keys: set[tuple[str, str, str, str]] = set()
    seen_alert_keys: set[str] = set()
    sem = asyncio.Semaphore(6)

    async def _fetch_one(sym: str) -> tuple[str, pd.DataFrame | None, str]:
        async with sem:
            try:
                df, src = await market_data.fetch_daily_df(sym, yf_period="1y")
                return sym, df, str(src or "existing_market_data")
            except Exception as exc:
                logger.debug("EOD fetch failed %s: %s", sym, exc)
                return sym, None, "error"

    results = await asyncio.gather(*(_fetch_one(s) for s in targets))

    for sym, df, src in results:
        if df is None or df.empty or len(df) < 25:
            errors += 1
            continue
        try:
            close_s = df["Close"].astype(float)
            high_s = df["High"].astype(float)
            low_s = df["Low"].astype(float)
            open_s = df["Open"].astype(float)
            vol_s = df["Volume"].astype(float) if "Volume" in df.columns else pd.Series([0.0] * len(df))

            close = float(close_s.iloc[-1])
            prev_close = float(close_s.iloc[-2]) if len(close_s) >= 2 else close
            chg_pct = round(((close - prev_close) / prev_close) * 100.0, 2) if prev_close > 0 else 0.0
            vol = float(vol_s.iloc[-1] or 0.0)
            avg_vol_20 = float(vol_s.tail(21).iloc[:-1].mean() or 0.0) if len(vol_s) >= 21 else float(vol_s.mean() or 0.0)
            vol_ratio = round(vol / avg_vol_20, 2) if avg_vol_20 > 0 else 0.0
            turnover_cr = round((close * vol) / 1e7, 2)

            high_52 = float(high_s.tail(252).max())
            low_52 = float(low_s.tail(252).min())
            pct_from_hi = round(((close - high_52) / high_52) * 100.0, 2) if high_52 > 0 else None
            pct_from_lo = round(((close - low_52) / low_52) * 100.0, 2) if low_52 > 0 else None
            base_1y = float(close_s.iloc[max(0, len(close_s) - 252)])
            ret_1y = round(((close - base_1y) / base_1y) * 100.0, 2) if base_1y > 0 else None

            atr14 = float(AverageTrueRange(high_s, low_s, close_s, window=14).average_true_range().iloc[-1])
            rsi14 = float(RSIIndicator(close_s, window=14).rsi().iloc[-1])
            ema20 = float(EMAIndicator(close_s, window=20).ema_indicator().iloc[-1])
            ema50 = float(EMAIndicator(close_s, window=50).ema_indicator().iloc[-1]) if len(close_s) >= 50 else None

            entry = sym_lookup.get(sym)
            snap = (
                db.query(AdmEodSnapshot)
                .filter(AdmEodSnapshot.trade_date == tdate, AdmEodSnapshot.symbol == sym)
                .first()
            )
            if snap is None:
                snap = AdmEodSnapshot(trade_date=tdate, symbol=sym)
                db.add(snap)
            snap.company_name = entry.name if entry else sym
            snap.sector = entry.sector if entry else "NSE Equity"
            snap.open_price = round(float(open_s.iloc[-1]), 2)
            snap.high_price = round(float(high_s.iloc[-1]), 2)
            snap.low_price = round(float(low_s.iloc[-1]), 2)
            snap.close_price = round(close, 2)
            snap.change_pct = chg_pct
            snap.volume = vol
            snap.volume_ratio = vol_ratio
            snap.turnover_cr = turnover_cr
            snap.high_52w = round(high_52, 2)
            snap.low_52w = round(low_52, 2)
            snap.pct_from_52w_high = pct_from_hi
            snap.pct_from_52w_low = pct_from_lo
            snap.return_1y_pct = ret_1y
            snap.atr14 = round(atr14, 2) if pd.notna(atr14) else None
            snap.rsi14 = round(rsi14, 2) if pd.notna(rsi14) else None
            snap.ema20 = round(ema20, 2) if pd.notna(ema20) else None
            snap.ema50 = round(ema50, 2) if ema50 is not None and pd.notna(ema50) else None
            snap.source = src
            snap_saved += 1

            # Pattern scan using existing patterns_engine
            p_df = df.reset_index().rename(columns={"index": "Timestamp", "Date": "Timestamp", "Datetime": "Timestamp"})
            if "Timestamp" not in p_df.columns:
                p_df["Timestamp"] = [str(x) for x in df.index]
            else:
                p_df["Timestamp"] = p_df["Timestamp"].astype(str)
            cs_patterns = detect_candlestick_patterns(p_df, max_lookback=180)
            _update_pattern_stats_from_df(pattern_buckets, p_df.reset_index(drop=True), cs_patterns)

            recent_cs = [
                p for p in cs_patterns
                if p.get("index", -1) >= min(180, len(p_df)) - 2
                and p.get("status") != "invalidated"
                and p.get("direction") in ("bullish", "bearish")
            ]
            # Also capture chart patterns
            try:
                chart_pats, _ = detect_chart_patterns_and_structure(p_df.tail(120).reset_index(drop=True))
            except Exception:
                chart_pats = []

            at_level = None
            if pct_from_hi is not None and pct_from_hi >= -3.0:
                at_level = "Near 52W High"
            elif pct_from_lo is not None and pct_from_lo <= 3.0:
                at_level = "Near 52W Low"

            for pat in recent_cs[-2:]:
                pname = str(pat["pattern"])
                direction = str(pat["direction"])
                pkey = (tdate, sym, pname, "1d")
                inval = float(pat["invalidation"]) if pat.get("invalidation") is not None else None
                el, eh, sl, tgt, rr = compute_setup_levels(
                    direction=direction, close=close, atr=snap.atr14, invalidation=inval
                )
                if pkey not in seen_pattern_keys:
                    seen_pattern_keys.add(pkey)
                    existing_ev = (
                        db.query(AdmPatternEvent.id)
                        .filter(
                            AdmPatternEvent.event_date == tdate,
                            AdmPatternEvent.symbol == sym,
                            AdmPatternEvent.pattern_name == pname,
                            AdmPatternEvent.timeframe == "1d",
                        )
                        .first()
                    )
                    if existing_ev is None:
                        db.add(
                            AdmPatternEvent(
                                event_date=tdate,
                                symbol=sym,
                                timeframe="1d",
                                pattern_name=pname,
                                direction=direction,
                                status=str(pat.get("status", "confirmed")),
                                close_price=round(close, 2),
                                entry_low=el,
                                entry_high=eh,
                                stop_loss=sl,
                                target=tgt,
                                volume_ratio=vol_ratio,
                                trend_context=str(pat.get("trend_context") or ""),
                                at_level=at_level,
                                details={"meaning": pat.get("meaning"), "rule": pat.get("rule"), "rr": rr},
                            )
                        )
                        events_saved += 1
                if pat.get("is_major"):
                    if _create_pattern_alert_if_new(
                        db,
                        seen_alert_keys=seen_alert_keys,
                        trade_date=tdate,
                        symbol=sym,
                        pattern_name=pname,
                        direction=direction,
                        timeframe="1d",
                        entry_low=el,
                        entry_high=eh,
                        stop_loss=sl,
                        target=tgt,
                        close_price=close,
                    ):
                        alerts_created += 1

            for cp in chart_pats[:1]:
                pname = str(cp.get("pattern") or "Chart Pattern")
                direction = str(cp.get("direction") or "neutral")
                if direction not in ("bullish", "bearish"):
                    continue
                pkey = (tdate, sym, pname, "1d")
                if pkey in seen_pattern_keys:
                    continue
                seen_pattern_keys.add(pkey)
                el, eh, sl, tgt, rr = compute_setup_levels(direction=direction, close=close, atr=snap.atr14)
                exists_cp = (
                    db.query(AdmPatternEvent.id)
                    .filter(
                        AdmPatternEvent.event_date == tdate,
                        AdmPatternEvent.symbol == sym,
                        AdmPatternEvent.pattern_name == pname,
                        AdmPatternEvent.timeframe == "1d",
                    )
                    .first()
                )
                if not exists_cp:
                    db.add(
                        AdmPatternEvent(
                            event_date=tdate,
                            symbol=sym,
                            timeframe="1d",
                            pattern_name=pname,
                            direction=direction,
                            status=str(cp.get("status") or "confirmed"),
                            close_price=round(close, 2),
                            entry_low=el,
                            entry_high=eh,
                            stop_loss=sl,
                            target=tgt,
                            volume_ratio=vol_ratio,
                            trend_context="chart_structure",
                            at_level=at_level,
                            details={"meaning": cp.get("meaning"), "rr": rr},
                        )
                    )
                    events_saved += 1
        except Exception as exc:
            logger.debug("EOD process failed %s: %s", sym, exc)
            errors += 1

    stats_updated = _save_pattern_stats(db, pattern_buckets)
    db.commit()
    return {
        "trade_date": tdate,
        "snapshots_saved": snap_saved,
        "pattern_events_saved": events_saved,
        "pattern_stats_updated": stats_updated,
        "alerts_created": alerts_created,
        "errors": errors,
        "universe_size": len(targets),
    }


def get_52week_board(
    db: Session,
    *,
    sector: str | None = None,
    min_turnover_cr: float = 0.0,
    limit: int = 40,
) -> dict[str, Any]:
    latest = db.query(AdmEodSnapshot.trade_date).order_by(AdmEodSnapshot.trade_date.desc()).first()
    if not latest:
        return {
            "trade_date": None,
            "highs_52w": [],
            "lows_52w": [],
            "near_high_3pct": [],
            "near_low_3pct": [],
            "top_gainers_1y": [],
            "top_losers_1y": [],
            "sectors": [],
        }
    tdate = latest[0]
    q = db.query(AdmEodSnapshot).filter(AdmEodSnapshot.trade_date == tdate)
    if sector and sector.strip().lower() != "all":
        q = q.filter(AdmEodSnapshot.sector == sector.strip())
    if min_turnover_cr > 0:
        q = q.filter((AdmEodSnapshot.turnover_cr.is_(None)) | (AdmEodSnapshot.turnover_cr >= min_turnover_cr))
    rows = q.all()

    sectors = sorted(
        {r[0] for r in db.query(AdmEodSnapshot.sector).filter(AdmEodSnapshot.trade_date == tdate).distinct().all() if r[0]}
    )

    def _ser(r: AdmEodSnapshot) -> dict[str, Any]:
        return {
            "symbol": r.symbol,
            "company_name": r.company_name or r.symbol,
            "sector": r.sector or "NSE Equity",
            "close": r.close_price,
            "change_pct": r.change_pct,
            "volume_ratio": r.volume_ratio,
            "turnover_cr": r.turnover_cr,
            "high_52w": r.high_52w,
            "low_52w": r.low_52w,
            "pct_from_52w_high": r.pct_from_52w_high,
            "pct_from_52w_low": r.pct_from_52w_low,
            "return_1y_pct": r.return_1y_pct,
            "rsi14": r.rsi14,
            "vol_confirms": bool(r.volume_ratio and r.volume_ratio >= 1.3),
        }

    highs = sorted([r for r in rows if r.pct_from_52w_high is not None and r.pct_from_52w_high >= -0.5], key=lambda x: x.pct_from_52w_high or -99, reverse=True)[:limit]
    lows = sorted([r for r in rows if r.pct_from_52w_low is not None and r.pct_from_52w_low <= 0.5], key=lambda x: x.pct_from_52w_low or 99)[:limit]
    near_hi = sorted([r for r in rows if r.pct_from_52w_high is not None and r.pct_from_52w_high >= -3.0], key=lambda x: x.pct_from_52w_high or -99, reverse=True)[:limit]
    near_lo = sorted([r for r in rows if r.pct_from_52w_low is not None and r.pct_from_52w_low <= 3.0], key=lambda x: x.pct_from_52w_low or 99)[:limit]
    gainers_1y = sorted([r for r in rows if r.return_1y_pct is not None], key=lambda x: x.return_1y_pct or -999, reverse=True)[:limit]
    losers_1y = sorted([r for r in rows if r.return_1y_pct is not None], key=lambda x: x.return_1y_pct or 999)[:limit]

    return {
        "trade_date": tdate,
        "highs_52w": [_ser(r) for r in highs],
        "lows_52w": [_ser(r) for r in lows],
        "near_high_3pct": [_ser(r) for r in near_hi],
        "near_low_3pct": [_ser(r) for r in near_lo],
        "top_gainers_1y": [_ser(r) for r in gainers_1y],
        "top_losers_1y": [_ser(r) for r in losers_1y],
        "sectors": sectors,
    }
