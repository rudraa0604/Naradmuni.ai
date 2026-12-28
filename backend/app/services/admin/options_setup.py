"""Educational Options Setup Study (CE/PE) — Admin Dashboard ONLY.

Uses official Jan 2026 lot sizes from `app/terminal/paper/lots.py` and real underlying prices.
NEVER invents fake option premiums when no live broker feed is configured.
"""

from __future__ import annotations

from typing import Any

from app.core.config import get_settings
from app.terminal.paper.lots import INDEX_LOT_SPECS, resolve_index_lot_spec

INDEX_STRIKE_STEPS: dict[str, int] = {
    "NIFTY": 50,
    "BANKNIFTY": 100,
    "FINNIFTY": 50,
    "MIDCPNIFTY": 25,
    "SENSEX": 100,
}


def has_live_broker_option_feed() -> bool:
    s = get_settings()
    return bool(
        (s.upstox_api_key and s.upstox_access_token)
        or (s.fyers_app_id and s.fyers_access_token)
        or (s.angelone_api_key and s.angelone_client_id)
    )


def _strike_step_for_price(symbol: str, spot: float) -> int:
    clean = symbol.strip().upper()
    meta = resolve_index_lot_spec(clean)
    if meta and meta.canonical in INDEX_STRIKE_STEPS:
        return INDEX_STRIKE_STEPS[meta.canonical]
    if spot >= 5000:
        return 100
    if spot >= 2000:
        return 50
    if spot >= 800:
        return 20
    if spot >= 300:
        return 10
    return 5


def build_option_setup(
    *,
    symbol: str,
    spot: float,
    bias: str,
    stop_loss: float,
    target: float,
    reason: str = "",
) -> dict[str, Any] | None:
    """Build an educational Call (CE) or Put (PE) paper-study card without inventing premiums."""
    if spot <= 0 or bias not in ("bullish", "bearish"):
        return None
    step = _strike_step_for_price(symbol, spot)
    atm_strike = int(round(spot / step) * step)
    option_type = "CE" if bias == "bullish" else "PE"
    action_label = f"BUY {option_type} (paper study)"
    meta = resolve_index_lot_spec(symbol)
    lot_size = int(meta.lot_size) if meta else None
    broker_live = has_live_broker_option_feed()
    underlying_risk = abs(spot - stop_loss)
    underlying_reward = abs(target - spot)
    rr = round(underlying_reward / underlying_risk, 2) if underlying_risk > 0 else None

    return {
        "symbol": symbol,
        "canonical": meta.canonical if meta else symbol.removesuffix(".NS"),
        "option_type": option_type,
        "action": action_label,
        "strike": atm_strike,
        "strike_step": step,
        "lot_size": lot_size,
        "spot_reference": round(spot, 2),
        "underlying_entry": round(spot, 2),
        "underlying_sl": round(stop_loss, 2),
        "underlying_target": round(target, 2),
        "underlying_rr": rr,
        "premium_status": "CONNECTED" if broker_live else "UNAVAILABLE",
        "premium_note": (
            "Check live option chain in broker/terminal for exact fill premium."
            if broker_live
            else "Live option premium unavailable (connect Upstox/Fyers/Angel One read-only token). Underlying levels shown — never fabricated."
        ),
        "reason": reason or f"{bias.title()} setup aligned around ATM {atm_strike} {option_type}.",
        "disclaimer": "Paper trading only. Educational. Not investment advice.",
    }


def build_index_option_snapshot() -> list[dict[str, Any]]:
    """Return lot-size & strike metadata for all supported Indian indices."""
    out = []
    seen: set[str] = set()
    for _, v in INDEX_LOT_SPECS.items():
        if v.canonical in INDEX_STRIKE_STEPS and v.canonical not in seen:
            seen.add(v.canonical)
            out.append({
                "canonical": v.canonical,
                "display_name": v.display_name,
                "lot_size": v.lot_size,
                "strike_step": INDEX_STRIKE_STEPS[v.canonical],
                "exchange": v.exchange,
            })
    return out
