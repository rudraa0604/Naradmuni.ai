from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from app.core.config import get_settings

Q4 = Decimal("0.0001")
Q2 = Decimal("0.01")


def _d(val: float | int | str | Decimal) -> Decimal:
    return Decimal(str(val))


def apply_slippage(price: Decimal, side: str, *, market_scope: str) -> Decimal:
    """Apply configurable adverse slippage to execution price (virtual fill realism)."""
    settings = get_settings()
    slip = _d(settings.paper_slippage_pct)
    if market_scope == "CRYPTO_LIVE":
        slip = min(slip, Decimal("0.0005"))
    if side == "BUY":
        return (price * (Decimal("1") + slip)).quantize(Q4, rounding=ROUND_HALF_UP)
    return (price * (Decimal("1") - slip)).quantize(Q4, rounding=ROUND_HALF_UP)


def compute_charges(
    gross_value: Decimal,
    side: str,
    *,
    market_scope: str,
    instrument_type: str = "EQ",
) -> tuple[Decimal, dict[str, str]]:
    """Compute realistic virtual charges in Decimal (INR equities/options or crypto maker/taker fee)."""
    gross = gross_value.quantize(Q4, rounding=ROUND_HALF_UP)
    if market_scope == "CRYPTO_LIVE":
        # Binance standard spot fee (~0.10%)
        fee = (gross * Decimal("0.001")).quantize(Q4, rounding=ROUND_HALF_UP)
        return fee, {"exchange_fee": str(fee), "total": str(fee)}

    settings = get_settings()
    flat = _d(settings.paper_brokerage_flat)
    brokerage = min(flat, (gross * Decimal("0.0003")).quantize(Q4, rounding=ROUND_HALF_UP)) if instrument_type == "EQ" else flat
    if gross == Decimal("0"):
        brokerage = Decimal("0")

    stt = (gross * _d(settings.paper_stt_sell_pct)).quantize(Q4, rounding=ROUND_HALF_UP) if side == "SELL" else Decimal("0")
    exch = (gross * _d(settings.paper_exchange_pct)).quantize(Q4, rounding=ROUND_HALF_UP)
    sebi = (gross * _d(settings.paper_sebi_pct)).quantize(Q4, rounding=ROUND_HALF_UP)
    stamp = (gross * _d(settings.paper_stamp_buy_pct)).quantize(Q4, rounding=ROUND_HALF_UP) if side == "BUY" else Decimal("0")
    gst = ((brokerage + exch + sebi) * _d(settings.paper_gst_pct)).quantize(Q4, rounding=ROUND_HALF_UP)
    total = (brokerage + stt + exch + sebi + stamp + gst).quantize(Q4, rounding=ROUND_HALF_UP)

    breakdown: dict[str, Any] = {
        "brokerage": str(brokerage.quantize(Q2, rounding=ROUND_HALF_UP)),
        "stt": str(stt.quantize(Q2, rounding=ROUND_HALF_UP)),
        "exchange": str(exch.quantize(Q2, rounding=ROUND_HALF_UP)),
        "sebi": str(sebi.quantize(Q2, rounding=ROUND_HALF_UP)),
        "stamp": str(stamp.quantize(Q2, rounding=ROUND_HALF_UP)),
        "gst": str(gst.quantize(Q2, rounding=ROUND_HALF_UP)),
        "total": str(total.quantize(Q2, rounding=ROUND_HALF_UP)),
    }
    return total, breakdown
