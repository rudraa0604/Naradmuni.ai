"""Deterministic Position Sizing & Risk Calculator (analysis only — no orders, no virtual account)."""

from __future__ import annotations

from typing import Any, Literal

from app.terminal.intelligence.engine import EXACT_DISCLAIMER

StopModel = Literal["fixed_pct", "fixed_points", "atr", "swing", "sr"]
TargetModel = Literal["fixed_rr", "atr", "fib", "prev_hl"]


def calculate_risk(
    *,
    capital: float,
    risk_per_trade_pct: float,
    entry_price: float,
    stop_loss_price: float | None = None,
    target_price: float | None = None,
    stop_model: StopModel = "fixed_pct",
    target_model: TargetModel = "fixed_rr",
    stop_pct: float = 2.0,
    stop_points: float = 10.0,
    atr_value: float | None = None,
    atr_multiplier: float = 1.5,
    target_rr: float = 2.0,
    lot_size: int = 1,
    cost_pct_per_side: float = 0.001,
    slippage_pct_per_side: float = 0.0005,
) -> dict[str, Any]:
    if capital <= 0 or entry_price <= 0:
        raise ValueError("Capital and entry price must be greater than zero.")
    if lot_size < 1:
        lot_size = 1

    # Determine stop distance
    if stop_loss_price is not None and stop_loss_price > 0:
        stop_dist = abs(entry_price - stop_loss_price)
        sl_ref = stop_loss_price
    elif stop_model == "fixed_points":
        stop_dist = max(0.01, stop_points)
        sl_ref = entry_price - stop_dist
    elif stop_model == "atr" and atr_value and atr_value > 0:
        stop_dist = max(0.01, atr_value * atr_multiplier)
        sl_ref = entry_price - stop_dist
    else:
        stop_dist = max(0.01, entry_price * (stop_pct / 100.0))
        sl_ref = entry_price - stop_dist

    if stop_dist <= 0:
        raise ValueError("Stop-loss distance must be positive.")

    # Determine target distance
    if target_price is not None and target_price > 0:
        tgt_dist = abs(target_price - entry_price)
        tgt_ref = target_price
    elif target_model == "atr" and atr_value and atr_value > 0:
        tgt_dist = atr_value * (atr_multiplier * max(1.0, target_rr))
        tgt_ref = entry_price + tgt_dist
    elif target_model == "fib":
        tgt_dist = stop_dist * 1.618
        tgt_ref = entry_price + tgt_dist
    else:
        tgt_dist = stop_dist * max(0.5, target_rr)
        tgt_ref = entry_price + tgt_dist

    total_friction_per_unit = entry_price * 2.0 * (cost_pct_per_side + slippage_pct_per_side)
    risk_budget = capital * (risk_per_trade_pct / 100.0)
    effective_loss_per_unit = stop_dist + total_friction_per_unit

    raw_units = risk_budget / effective_loss_per_unit
    lots = int(raw_units // lot_size)
    units = max(0, lots * lot_size)
    capital_required = units * entry_price
    capped_by_capital = False
    if capital_required > capital and entry_price > 0:
        max_lots = int((capital // entry_price) // lot_size)
        lots = max(0, max_lots)
        units = lots * lot_size
        capital_required = units * entry_price
        capped_by_capital = True

    potential_loss = round(units * effective_loss_per_unit, 2)
    potential_reward = round(max(0.0, units * (tgt_dist - total_friction_per_unit)), 2)
    rr_ratio = round(potential_reward / potential_loss, 2) if potential_loss > 0 else 0.0

    warnings: list[str] = []
    if risk_per_trade_pct > 2.0:
        warnings.append("Risk per trade exceeds 2% of capital — elevated drawdown risk.")
    if rr_ratio < 1.2:
        warnings.append("Risk/reward ratio is below 1.2 after fees and slippage.")
    if capped_by_capital:
        warnings.append("Position size was capped to available capital (no leverage assumed).")
    if units == 0:
        warnings.append("Risk budget or capital is too small for even 1 lot at this stop distance.")

    if risk_per_trade_pct > 2.5 or rr_ratio < 1.0:
        risk_level = "High"
    elif risk_per_trade_pct > 1.2 or rr_ratio < 1.8:
        risk_level = "Medium"
    else:
        risk_level = "Low"

    return {
        "entry_price": round(entry_price, 4),
        "stop_loss_ref": round(sl_ref, 4),
        "target_ref": round(tgt_ref, 4),
        "stop_distance": round(stop_dist, 4),
        "target_distance": round(tgt_dist, 4),
        "estimated_friction_per_unit": round(total_friction_per_unit, 4),
        "risk_budget": round(risk_budget, 2),
        "lot_size": lot_size,
        "lots": lots,
        "position_size_units": units,
        "capital_required": round(capital_required, 2),
        "potential_loss": potential_loss,
        "potential_reward": potential_reward,
        "risk_reward_ratio": rr_ratio,
        "risk_level": risk_level,
        "warnings": warnings,
        "note": "Educational calculation only — places no orders and keeps no virtual account.",
        "disclaimer": EXACT_DISCLAIMER,
    }
