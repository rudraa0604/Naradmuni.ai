"""Deterministic Rule-Based Intelligence Engine for Narad Muni Terminal.

Follows docs/terminal/terminal-brain.md and docs/rules.md B1/B5:
- Zero paid LLM dependency (optional wording interface designed, OFF by default).
- Strictly NO Buy/Sell/sure-shot/guaranteed/call/put wording.
- Public vs Admin serialization happens here on the backend, never only in UI.
- Closed-candle alerts only for confirmed status; deduplicated via AlertLog.
"""

from __future__ import annotations

from typing import Any, Protocol

from sqlalchemy.orm import Session

from app.models.terminal import AlertLog
from app.terminal.data.models import TerminalCandle
from app.terminal.indicators_engine import compute_indicators
from app.terminal.patterns_engine import analyze_patterns

EXACT_DISCLAIMER = (
    "Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. "
    "Markets carry risk. Invest at your own risk."
)


class OptionalWordingEnhancer(Protocol):
    """Interface only (kept OFF). Deterministic text always works alone."""

    def rephrase(self, text: str) -> str: ...


def _latest_line_val(results: dict[str, Any], ind_id: str, line_key: str) -> tuple[float | None, str | None]:
    entry = results.get(ind_id) or {}
    if not entry.get("available"):
        return None, None
    pts = (entry.get("lines") or {}).get(line_key) or []
    if not pts:
        return None, None
    return float(pts[-1]["value"]), str(pts[-1]["timestamp"])


def build_intelligence_report(
    candles: list[TerminalCandle],
    *,
    symbol: str,
    market: str,
    timeframe: str,
    source: str,
    data_state: str,
    as_of: str,
    include_trade_levels: bool = False,
    switched_from: str | None = None,
) -> dict[str, Any]:
    """Generate deterministic intelligence report with backend-enforced public/admin split."""
    sym = symbol.upper()
    if len(candles) < 25 or data_state == "UNAVAILABLE":
        return {
            "symbol": sym,
            "market": market,
            "timeframe": timeframe,
            "label": "Neutral",
            "marker": "–",
            "status": "insufficient data",
            "score": 0,
            "trend": {"state": "insufficient data", "rule": "Requires at least 25 valid candles."},
            "momentum": "insufficient data",
            "volatility": "insufficient data",
            "latest_pattern": None,
            "supporting_indicators": [],
            "conflicting_signals": [],
            "levels": {"support": [], "resistance": [], "pivots": {}},
            "invalidation": "Analysis incomplete — not enough recent candles to calculate reliable levels.",
            "why_signal": [
                f"Only {len(candles)} valid candle(s) available; minimum required is 25."
            ],
            "data_status": {
                "source": source,
                "data_state": data_state,
                "as_of": as_of,
                "switched_from": switched_from,
                "incomplete": True,
            },
            "disclaimer": EXACT_DISCLAIMER,
        }

    # Evaluate on the latest closed candle when multiple candles exist
    last_bar = candles[-1]
    closed_bar = candles[-2]
    close_val = float(closed_bar.close)

    ind_res, _ = compute_indicators(
        candles,
        [
            {"id": "ema", "params": {"length": 20}},
            {"id": "sma", "params": {"length": 50}},
            {"id": "adx", "params": {"length": 14}},
            {"id": "rsi", "params": {"length": 14}},
            {"id": "macd", "params": {"fast": 12, "slow": 26, "signal": 9}},
            {"id": "atr", "params": {"length": 14}},
            {"id": "rvol", "params": {"length": 20}},
            {"id": "pivots_classic"},
            {"id": "support_resistance"},
        ],
        symbol=sym,
        timeframe=timeframe,
    )
    pat_res = analyze_patterns(candles)

    ema20, ema20_ts = _latest_line_val(ind_res, "ema", "ema")
    sma50, sma50_ts = _latest_line_val(ind_res, "sma", "sma")
    adx_val, adx_ts = _latest_line_val(ind_res, "adx", "adx")
    rsi_val, rsi_ts = _latest_line_val(ind_res, "rsi", "rsi")
    macd_hist, macd_ts = _latest_line_val(ind_res, "macd", "hist")
    atr_val, atr_ts = _latest_line_val(ind_res, "atr", "atr")
    rvol_val, rvol_ts = _latest_line_val(ind_res, "rvol", "rvol")

    pivots = (ind_res.get("pivots_classic") or {}).get("levels") or {}
    sr_levels = (ind_res.get("support_resistance") or {}).get("levels") or {}
    supports = list(sr_levels.get("support") or [])
    resistances = list(sr_levels.get("resistance") or [])

    # Signed scoring across independent signal groups
    score = 0
    bull_notes: list[str] = []
    bear_notes: list[str] = []
    why_rules: list[str] = []

    # 1. Trend group
    if ema20 is not None and sma50 is not None:
        if close_val > ema20 and ema20 > sma50:
            score += 2
            trend_state = "up"
            bull_notes.append(f"Trend: price ({close_val:.2f}) above EMA20 ({ema20:.2f}) and SMA50 ({sma50:.2f}).")
            why_rules.append("Trend rule +2: close > EMA20 > SMA50.")
        elif close_val < ema20 and ema20 < sma50:
            score -= 2
            trend_state = "down"
            bear_notes.append(f"Trend: price ({close_val:.2f}) below EMA20 ({ema20:.2f}) and SMA50 ({sma50:.2f}).")
            why_rules.append("Trend rule -2: close < EMA20 < SMA50.")
        else:
            trend_state = "sideways"
            why_rules.append("Trend rule 0: moving averages mixed (sideways).")
    elif ema20 is not None:
        trend_state = "up" if close_val > ema20 else "down"
        score += 1 if close_val > ema20 else -1
        why_rules.append(f"Trend rule: close compared to EMA20 ({ema20:.2f}).")
    else:
        trend_state = "sideways"

    # 2. Momentum group (RSI + MACD histogram)
    if rsi_val is not None:
        if rsi_val >= 55:
            score += 1
            bull_notes.append(f"Momentum: RSI14 is {rsi_val:.1f} (firm upward pace).")
            why_rules.append(f"RSI rule +1: RSI14 ({rsi_val:.1f}) >= 55.")
        elif rsi_val <= 45:
            score -= 1
            bear_notes.append(f"Momentum: RSI14 is {rsi_val:.1f} (elevated downward pressure).")
            why_rules.append(f"RSI rule -1: RSI14 ({rsi_val:.1f}) <= 45.")
        momentum_state = "strong up" if rsi_val >= 60 else ("leaning up" if rsi_val >= 52 else ("strong down" if rsi_val <= 40 else ("leaning down" if rsi_val <= 48 else "balanced")))
    else:
        momentum_state = "insufficient data"

    if macd_hist is not None:
        if macd_hist > 0:
            score += 1
            bull_notes.append(f"MACD histogram is positive ({macd_hist:.4f}).")
            why_rules.append(f"MACD rule +1: histogram ({macd_hist:.4f}) > 0.")
        elif macd_hist < 0:
            score -= 1
            bear_notes.append(f"MACD histogram is negative ({macd_hist:.4f}).")
            why_rules.append(f"MACD rule -1: histogram ({macd_hist:.4f}) < 0.")

    # 3. Volatility state
    if atr_val is not None and close_val > 0:
        atr_pct = (atr_val / close_val) * 100.0
        volatility_state = f"{'high' if atr_pct >= 3.0 else ('normal' if atr_pct >= 1.2 else 'low')} (ATR {atr_pct:.2f}%)"
    else:
        volatility_state = "insufficient data"

    # 4. Volume confirmation
    if rvol_val is not None:
        if rvol_val >= 1.3:
            why_rules.append(f"Volume rule: Relative Volume {rvol_val:.2f}x confirms stronger participation.")
        else:
            why_rules.append(f"Volume rule: Relative Volume {rvol_val:.2f}x is normal/muted.")

    # 5. Latest confirmed candle pattern
    cs_list = pat_res.get("candlestick_patterns") or []
    confirmed_cs = [p for p in cs_list if p.get("status") == "confirmed"]
    latest_pat = confirmed_cs[-1] if confirmed_cs else (cs_list[-1] if cs_list else None)
    if latest_pat and latest_pat.get("status") == "confirmed":
        if latest_pat["direction"] == "bullish":
            score += 1
            bull_notes.append(f"Confirmed pattern: {latest_pat['pattern']} ({latest_pat['trend_context']}).")
            why_rules.append(f"Pattern rule +1: confirmed {latest_pat['pattern']}.")
        elif latest_pat["direction"] == "bearish":
            score -= 1
            bear_notes.append(f"Confirmed pattern: {latest_pat['pattern']} ({latest_pat['trend_context']}).")
            why_rules.append(f"Pattern rule -1: confirmed {latest_pat['pattern']}.")

    # Determine label, marker, conflicts, and status
    has_conflict = bool(bull_notes and bear_notes)
    conflicting_signals: list[str] = []
    if has_conflict:
        conflicting_signals = [f"Bullish factor: {bull_notes[0]}", f"Bearish factor: {bear_notes[0]}"]

    if score >= 2:
        label, marker = "Bullish", "▲"
    elif score <= -2:
        label, marker = "Bearish", "▼"
    else:
        label, marker = "Neutral", "–"

    if has_conflict and abs(score) <= 2:
        status_val = "conflicting"
    elif latest_pat and latest_pat.get("status") == "developing":
        status_val = "developing"
    elif latest_pat and latest_pat.get("status") == "invalidated":
        status_val = "invalidated"
    elif abs(score) >= 2:
        status_val = "confirmed"
    else:
        status_val = "unconfirmed"

    # Invalidation level & condition
    atr_buf = atr_val if atr_val is not None else close_val * 0.015
    if label == "Bullish":
        inv_price = supports[0] if supports else round(close_val - 1.5 * atr_buf, 2)
        invalidation_text = f"Closing below {inv_price:.2f} invalidates the current bullish structure."
    elif label == "Bearish":
        inv_price = resistances[0] if resistances else round(close_val + 1.5 * atr_buf, 2)
        invalidation_text = f"Closing above {inv_price:.2f} invalidates the current bearish structure."
    else:
        sup_ref = supports[0] if supports else round(close_val - atr_buf, 2)
        res_ref = resistances[0] if resistances else round(close_val + atr_buf, 2)
        inv_price = sup_ref
        invalidation_text = f"Range neutral until a confirmed close below {sup_ref:.2f} or above {res_ref:.2f}."

    supporting_indicators = []
    for ind_name, val, ts in (
        ("EMA20", ema20, ema20_ts),
        ("SMA50", sma50, sma50_ts),
        ("ADX14", adx_val, adx_ts),
        ("RSI14", rsi_val, rsi_ts),
        ("MACD Hist", macd_hist, macd_ts),
        ("ATR14", atr_val, atr_ts),
        ("RVOL20", rvol_val, rvol_ts),
    ):
        if val is not None:
            supporting_indicators.append({"name": ind_name, "value": round(val, 4), "timestamp": ts})

    payload: dict[str, Any] = {
        "symbol": sym,
        "market": market,
        "timeframe": timeframe,
        "label": label,
        "marker": marker,
        "status": status_val,
        "score": score,
        "closed_candle_timestamp": closed_bar.timestamp,
        "latest_candle_timestamp": last_bar.timestamp,
        "trend": {
            "state": trend_state,
            "rule": "Close compared with EMA20 and SMA50 (confirmed closed candle).",
        },
        "momentum": momentum_state,
        "volatility": volatility_state,
        "latest_pattern": latest_pat,
        "supporting_indicators": supporting_indicators,
        "conflicting_signals": conflicting_signals,
        "levels": {
            "support": supports[:3],
            "resistance": resistances[:3],
            "pivots": pivots,
            "invalidation_price": round(float(inv_price), 2),
        },
        "invalidation": invalidation_text,
        "why_signal": why_rules,
        "data_status": {
            "source": source,
            "data_state": data_state,
            "as_of": as_of,
            "switched_from": switched_from,
            "incomplete": False,
        },
        "disclaimer": EXACT_DISCLAIMER,
    }

    # Backend-enforced Admin / Flag-gated trade levels block
    if include_trade_levels:
        if label == "Bullish":
            sl = round(inv_price, 2)
            tgt = round(resistances[0] if resistances else close_val + 2.5 * atr_buf, 2)
            risk = max(abs(close_val - sl), 0.01)
            reward = max(abs(tgt - close_val), 0.0)
        elif label == "Bearish":
            sl = round(inv_price, 2)
            tgt = round(supports[0] if supports else close_val - 2.5 * atr_buf, 2)
            risk = max(abs(sl - close_val), 0.01)
            reward = max(abs(close_val - tgt), 0.0)
        else:
            sl = round(close_val - atr_buf, 2)
            tgt = round(close_val + atr_buf, 2)
            risk = max(atr_buf, 0.01)
            reward = atr_buf

        payload["trade_levels"] = {
            "entry_zone": [round(close_val - 0.35 * atr_buf, 2), round(close_val + 0.35 * atr_buf, 2)],
            "stop_loss_ref": sl,
            "target_ref": tgt,
            "risk_reward": round(reward / risk, 2),
            "note": "Reference study levels only — not an order recommendation.",
        }

    return payload


def record_closed_candle_alert(db: Session, report: dict[str, Any]) -> AlertLog | None:
    """Persist deduplicated alert ONLY when status is confirmed on a closed candle."""
    if report.get("status") != "confirmed":
        return None
    closed_ts = report.get("closed_candle_timestamp")
    if not closed_ts:
        return None
    sym = str(report["symbol"])
    mkt = str(report["market"])
    tf = str(report["timeframe"])
    label = str(report["label"])
    dedupe_key = f"{mkt}:{sym}:{tf}:{closed_ts}:{label}"

    existing = db.query(AlertLog).filter(AlertLog.dedupe_key == dedupe_key).first()
    if existing is not None:
        return existing

    title = f"{report['marker']} {sym} ({tf}) — {label} [confirmed]"
    msg = (
        f"{report['invalidation']} "
        f"Source: {report['data_status']['source']} ({report['data_status']['data_state']}). "
        f"{EXACT_DISCLAIMER}"
    )
    entry = AlertLog(
        dedupe_key=dedupe_key,
        symbol=sym,
        market=mkt,
        timeframe=tf,
        candle_timestamp=str(closed_ts),
        label=label,
        status="confirmed",
        title=title,
        message=msg,
        source=str(report["data_status"]["source"]),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
