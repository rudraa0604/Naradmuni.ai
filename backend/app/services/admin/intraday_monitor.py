"""Intraday Real-Time Check & Instant Pattern/Options Alert Engine (Admin Only).

Runs on demand or every 5 min during 09:15–15:30 IST.
Uses existing `MarketDataRouter` / `market_data` fallback chain + `patterns_engine`.
Never invents live prices or option premiums.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session
from ta.volatility import AverageTrueRange

from app.models.admin_dashboard import AdmAlert, AdmPick
from app.services.admin.eod_service import compute_setup_levels, ist_today_str
from app.services.admin.options_setup import build_option_setup
from app.terminal.data.router import data_router
from app.terminal.patterns_engine import detect_candlestick_patterns

logger = logging.getLogger("naradmuni.admin.intraday")
IST = timezone(timedelta(hours=5, minutes=30))

INTRADAY_FOCUS_INDICES = ["^NSEI", "^NSEBANK", "NIFTY_FIN_SERVICE.NS", "^BSESN"]


async def _fetch_intraday_df_via_router(symbol: str, *, timeframe: str = "15m", range_key: str = "5d") -> tuple[pd.DataFrame | None, str]:
    resp = await data_router.get_candles(symbol, "IN", timeframe=timeframe, range_key=range_key)
    if not resp.candles:
        return None, str(resp.source or "none")
    rows = [
        {
            "Timestamp": c.timestamp,
            "Open": float(c.open),
            "High": float(c.high),
            "Low": float(c.low),
            "Close": float(c.close),
            "Volume": float(c.volume or 0.0),
        }
        for c in resp.candles
    ]
    return pd.DataFrame(rows), str(resp.source or "router")


async def run_intraday_check(db: Session, *, trade_date: str | None = None) -> dict[str, Any]:
    """Check locked picks vs latest intraday price + detect 15m index setups + create alerts."""
    tdate = trade_date or ist_today_str()
    picks = db.query(AdmPick).filter(AdmPick.trade_date == tdate).all()
    pick_updates: list[dict[str, Any]] = []
    alerts_added = 0

    # 1. Monitor locked picks
    for p in picks[:15]:
        try:
            df, src = await _fetch_intraday_df_via_router(p.symbol, timeframe="5m", range_key="5d")
            if df is None or df.empty:
                continue
            ltp = float(df["Close"].iloc[-1])
            status_hit = "ACTIVE"
            if p.bias == "bullish":
                if p.target and ltp >= p.target:
                    status_hit = "TARGET_TOUCHED"
                elif p.stop_loss and ltp <= p.stop_loss:
                    status_hit = "SL_TOUCHED"
            elif p.bias == "bearish":
                if p.target and ltp <= p.target:
                    status_hit = "TARGET_TOUCHED"
                elif p.stop_loss and ltp >= p.stop_loss:
                    status_hit = "SL_TOUCHED"
            pick_updates.append({"symbol": p.symbol, "ltp": round(ltp, 2), "status": status_hit, "source": src})
            if status_hit in ("TARGET_TOUCHED", "SL_TOUCHED"):
                dk = f"intra:{tdate}:{p.symbol}:{status_hit}"
                if not db.query(AdmAlert.id).filter(AdmAlert.dedupe_key == dk).first():
                    db.add(
                        AdmAlert(
                            alert_type="intraday",
                            severity="green" if status_hit == "TARGET_TOUCHED" else "red",
                            symbol=p.symbol,
                            title=f"{p.symbol}: {status_hit.replace('_', ' ')} (₹{ltp:.2f})",
                            message=f"Locked {p.signal} hit ₹{ltp:.2f} (SL ₹{p.stop_loss} / Target ₹{p.target}). Paper trading only.",
                            payload={"ltp": ltp, "status": status_hit},
                            dedupe_key=dk,
                        )
                    )
                    alerts_added += 1
        except Exception as exc:
            logger.debug("Intraday pick check failed %s: %s", p.symbol, exc)

    # 2. Detect live 15m candlestick setups on NSE indices for instant option CE/PE study alerts
    index_setups: list[dict[str, Any]] = []
    for sym in INTRADAY_FOCUS_INDICES:
        try:
            df, src = await _fetch_intraday_df_via_router(sym, timeframe="15m", range_key="5d")
            if df is None or len(df) < 20:
                continue
            p_df = df.copy()
            pats = detect_candlestick_patterns(p_df, max_lookback=100)
            close = float(df["Close"].iloc[-1])
            atr_val = float(AverageTrueRange(df["High"].astype(float), df["Low"].astype(float), df["Close"].astype(float), window=14).average_true_range().iloc[-1])
            recent = [x for x in pats if x.get("index", -1) >= min(100, len(p_df)) - 3 and x.get("direction") in ("bullish", "bearish") and x.get("status") != "invalidated"]
            if not recent:
                continue
            top = recent[-1]
            direction = str(top["direction"])
            el, eh, sl, tgt, rr = compute_setup_levels(direction=direction, close=close, atr=atr_val if atr_val > 0 else None)
            opt = build_option_setup(
                symbol=sym,
                spot=close,
                bias=direction,
                stop_loss=sl,
                target=tgt,
                reason=f"15m {top['pattern']} ({top.get('status')})",
            )
            item = {
                "symbol": sym,
                "pattern": top["pattern"],
                "direction": direction,
                "status": top.get("status"),
                "spot": round(close, 2),
                "entry_low": el,
                "entry_high": eh,
                "stop_loss": sl,
                "target": tgt,
                "rr": rr,
                "option_setup": opt,
                "source": src,
                "timestamp": top.get("timestamp"),
            }
            index_setups.append(item)

            dk = f"idx15m:{tdate}:{sym}:{top['pattern']}:{str(top.get('timestamp'))[:16]}"
            if not db.query(AdmAlert.id).filter(AdmAlert.dedupe_key == dk).first():
                opt_label = f"{opt['action']} {opt['strike']} {opt['option_type']}" if opt else f"{direction} setup"
                db.add(
                    AdmAlert(
                        alert_type="option",
                        severity="green" if direction == "bullish" else "red",
                        symbol=sym,
                        title=f"Intraday 15m {top['pattern']} → {opt_label}",
                        message=(
                            f"Spot ₹{close:.2f} | Entry ₹{el:.2f}–₹{eh:.2f} | SL ₹{sl:.2f} | Target ₹{tgt:.2f} (R:R {rr}). "
                            "Paper trading only. Educational. Not investment advice."
                        ),
                        payload=item,
                        dedupe_key=dk,
                    )
                )
                alerts_added += 1
        except Exception as exc:
            logger.debug("Intraday index scan failed %s: %s", sym, exc)

    db.commit()
    return {
        "trade_date": tdate,
        "checked_at": datetime.now(IST).isoformat(timespec="seconds"),
        "locked_picks_checked": len(pick_updates),
        "pick_updates": pick_updates,
        "index_option_setups": index_setups,
        "alerts_created": alerts_added,
    }


async def run_preopen_gap_check(db: Session, *, trade_date: str | None = None) -> dict[str, Any]:
    """Mark locked candidates that gapped far outside entry zone as gap_risk."""
    tdate = trade_date or ist_today_str()
    picks = db.query(AdmPick).filter(AdmPick.trade_date == tdate).all()
    flagged = 0
    for p in picks:
        try:
            df, _ = await _fetch_intraday_df_via_router(p.symbol, timeframe="5m", range_key="5d")
            if df is None or df.empty:
                continue
            open_px = float(df["Open"].iloc[0])
            if p.entry_high and p.entry_low:
                if open_px > p.entry_high * 1.02 or open_px < p.entry_low * 0.98:
                    p.gap_risk = True
                    p.gap_note = f"Opened at ₹{open_px:.2f} (>2% outside entry zone ₹{p.entry_low:.2f}–₹{p.entry_high:.2f})"
                    flagged += 1
        except Exception:
            continue
    db.commit()
    return {"trade_date": tdate, "checked": len(picks), "gap_risk_flagged": flagged}
