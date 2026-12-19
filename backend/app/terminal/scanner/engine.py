"""On-demand bounded Scanner & Breadth/Heatmap engine (reuses existing scanner snapshot safely)."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Literal

from app.services import scanner as existing_scanner
from app.terminal.data.models import TerminalCandle
from app.terminal.indicators_engine import compute_indicators
from app.terminal.intelligence.engine import EXACT_DISCLAIMER
from app.terminal.patterns_engine import detect_candlestick_patterns
from app.terminal.indicators_engine import candles_to_df

ConditionType = Literal[
    "rsi_above",
    "rsi_below",
    "ema_cross_up",
    "volume_spike",
    "breakout",
    "bullish_pattern",
    "bearish_pattern",
]


def evaluate_conditions(
    candles: list[TerminalCandle],
    conditions: list[dict[str, Any]],
    logic: Literal["AND", "OR"] = "AND",
    *,
    symbol: str,
    timeframe: str = "1d",
) -> tuple[bool, list[str]]:
    if len(candles) < 22 or not conditions:
        return False, []

    ind_res, _ = compute_indicators(
        candles,
        [
            {"id": "rsi", "params": {"length": 14}},
            {"id": "ema", "params": {"length": 20}},
            {"id": "rvol", "params": {"length": 20}},
        ],
        symbol=symbol,
        timeframe=timeframe,
    )
    rsi_pts = ((ind_res.get("rsi") or {}).get("lines") or {}).get("rsi") or []
    ema_pts = ((ind_res.get("ema") or {}).get("lines") or {}).get("ema") or []
    rvol_pts = ((ind_res.get("rvol") or {}).get("lines") or {}).get("rvol") or []

    last_c = candles[-1].close
    prev_c = candles[-2].close
    last_rsi = rsi_pts[-1]["value"] if rsi_pts else None
    last_ema = ema_pts[-1]["value"] if ema_pts else None
    prev_ema = ema_pts[-2]["value"] if len(ema_pts) >= 2 else None
    last_rvol = rvol_pts[-1]["value"] if rvol_pts else None
    prior_high20 = max(c.high for c in candles[-21:-1])

    df_pats = None
    matched: list[str] = []
    results: list[bool] = []

    for cond in conditions:
        ctype = str(cond.get("type", ""))
        val = float(cond.get("value", 0.0) or 0.0)
        ok = False
        desc = ctype

        if ctype == "rsi_above" and last_rsi is not None:
            ok = last_rsi > val
            desc = f"RSI {last_rsi:.1f} > {val}"
        elif ctype == "rsi_below" and last_rsi is not None:
            ok = last_rsi < val
            desc = f"RSI {last_rsi:.1f} < {val}"
        elif ctype == "ema_cross_up" and last_ema is not None and prev_ema is not None:
            ok = prev_c <= prev_ema and last_c > last_ema
            desc = f"Crossed above EMA20 ({last_ema:.2f})"
        elif ctype == "volume_spike" and last_rvol is not None:
            ok = last_rvol >= (val or 1.5)
            desc = f"RVOL {last_rvol:.2f}x >= {val or 1.5}x"
        elif ctype == "breakout":
            ok = last_c > prior_high20
            desc = f"Close {last_c:.2f} > 20-bar high {prior_high20:.2f}"
        elif ctype in ("bullish_pattern", "bearish_pattern"):
            if df_pats is None:
                df_pats = detect_candlestick_patterns(candles_to_df(candles), max_lookback=30)
            want = "bullish" if ctype == "bullish_pattern" else "bearish"
            hits = [p for p in df_pats[-3:] if p["direction"] == want]
            ok = len(hits) > 0
            if ok:
                desc = f"{hits[-1]['pattern']} ({hits[-1]['status']})"

        results.append(ok)
        if ok:
            matched.append(desc)

    passed = all(results) if logic == "AND" else any(results)
    return passed, matched


def compute_breadth_and_heatmap() -> dict[str, Any]:
    """Derive India breadth & sector heatmap honestly from existing scanner snapshot."""
    payload = existing_scanner.get_all_snapshots_payload()
    seen: dict[str, dict[str, Any]] = {}
    for bucket in ("gainers", "losers", "highs52", "lows52", "volume-spikes", "signals"):
        for item in payload.get(bucket, []) or []:
            sym = item.get("symbol")
            if sym and sym not in seen:
                seen[sym] = item

    adv = 0
    dec = 0
    unch = 0
    sectors: dict[str, list[float]] = defaultdict(list)

    for item in seen.values():
        chg = float(item.get("change_pct", 0.0) or 0.0)
        if chg > 0.05:
            adv += 1
        elif chg < -0.05:
            dec += 1
        else:
            unch += 1
        sec = str(item.get("sector") or "Other")
        sectors[sec].append(chg)

    heatmap = [
        {
            "sector": sec,
            "count": len(vals),
            "avg_change_pct": round(sum(vals) / len(vals), 2),
        }
        for sec, vals in sorted(sectors.items(), key=lambda x: sum(x[1]) / len(x[1]), reverse=True)
    ]

    status = existing_scanner.get_market_status()
    has_data = len(seen) > 0
    return {
        "market": "IN",
        "source": "existing_scanner_snapshot",
        "data_state": "DELAYED" if has_data else "UNAVAILABLE",
        "as_of": status.last_snapshot_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "breadth": {
            "total_sampled": len(seen),
            "advancing": adv,
            "declining": dec,
            "unchanged": unch,
        },
        "sectors": heatmap[:14],
        "disclaimer": EXACT_DISCLAIMER,
    }
