"""Official NSE/BSE Index F&O lot sizes (Jan 2026 contract cycle) and margin helpers.

Sources verified Dec 2026:
- NIFTY 50: 65 (NSE circular Jan 2026 cycle)
- BANKNIFTY: 30
- FINNIFTY: 60
- MIDCPNIFTY: 120
- NIFTYNXT50: 25
- SENSEX: 20 (BSE; note scheduled update to 25 for Jan 2027 expiries)
- BANKEX: 30
- SENSEX50: 75

Virtual margin rule for index futures replay/simulation (`FUT`):
- Realistic ~12.5% SPAN+Exposure margin estimate so a ₹10,00,000 virtual wallet can
  simulate index lot contracts while P&L tracks exact `(exit - entry) * lots * lot_size`.
- Equity shares (`EQ`), Option buying (`OPT`), and Crypto spot (`CRYPTO_LIVE`) stay 100% cash.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

INDEX_FUT_MARGIN_RATE = Decimal("0.125")


@dataclass(frozen=True)
class IndexLotSpec:
    canonical: str
    display_name: str
    exchange: str
    lot_size: int
    margin_rate: Decimal = INDEX_FUT_MARGIN_RATE


INDEX_LOT_SPECS: dict[str, IndexLotSpec] = {
    "NIFTY": IndexLotSpec("NIFTY", "NIFTY 50", "NSE", 65),
    "^NSEI": IndexLotSpec("NIFTY", "NIFTY 50", "NSE", 65),
    "NIFTY50": IndexLotSpec("NIFTY", "NIFTY 50", "NSE", 65),
    "BANKNIFTY": IndexLotSpec("BANKNIFTY", "BANK NIFTY", "NSE", 30),
    "^NSEBANK": IndexLotSpec("BANKNIFTY", "BANK NIFTY", "NSE", 30),
    "FINNIFTY": IndexLotSpec("FINNIFTY", "FINNIFTY", "NSE", 60),
    "NIFTY_FIN_SERVICE.NS": IndexLotSpec("FINNIFTY", "FINNIFTY", "NSE", 60),
    "MIDCPNIFTY": IndexLotSpec("MIDCPNIFTY", "MIDCAP NIFTY", "NSE", 120),
    "MIDCAPNIFTY": IndexLotSpec("MIDCPNIFTY", "MIDCAP NIFTY", "NSE", 120),
    "^NSEMDCP50": IndexLotSpec("MIDCPNIFTY", "MIDCAP NIFTY", "NSE", 120),
    "NIFTYNXT50": IndexLotSpec("NIFTYNXT50", "NIFTY NEXT 50", "NSE", 25),
    "SENSEX": IndexLotSpec("SENSEX", "BSE SENSEX", "BSE", 20),
    "^BSESN": IndexLotSpec("SENSEX", "BSE SENSEX", "BSE", 20),
    "BANKEX": IndexLotSpec("BANKEX", "BSE BANKEX", "BSE", 30),
    "SENSEX50": IndexLotSpec("SENSEX50", "BSE SENSEX 50", "BSE", 75),
}


def resolve_index_lot_spec(symbol: str) -> IndexLotSpec | None:
    """Return IndexLotSpec if symbol is an NSE/BSE index or option contract referencing one."""
    up = symbol.strip().upper().replace(" ", "")
    if up in INDEX_LOT_SPECS:
        return INDEX_LOT_SPECS[up]
    prefix = up.split("-", 1)[0]
    if prefix in INDEX_LOT_SPECS:
        return INDEX_LOT_SPECS[prefix]
    for key in ("BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "NIFTYNXT50", "SENSEX50", "BANKEX", "SENSEX", "NIFTY"):
        if up.startswith(key):
            return INDEX_LOT_SPECS[key]
    return None


def resolve_contract_terms(
    symbol: str,
    instrument_type: str,
    requested_lot_size: int = 1,
    market_scope: str = "IN_REPLAY",
) -> tuple[str, int, Decimal]:
    """Normalize (instrument_type, lot_size, margin_rate) for any virtual order.

    - Indian index symbols (`NIFTY`, `^NSEI`, `BANKNIFTY`, `^NSEBANK`, `FINNIFTY`, `SENSEX`, etc.)
      never trade as 1-piece equity — they resolve to lot-wise `FUT` (with official lot size and
      12.5% virtual margin) or `OPT` (with official lot size and 100% premium).
    - If a caller supplies an explicit `lot_size > 1` on an `OPT` contract (e.g., broker live
      option chain contract or test fixture), that explicit lot size is respected.
    """
    if market_scope == "CRYPTO_LIVE":
        return "EQ", 1, Decimal("1")

    spec = resolve_index_lot_spec(symbol)
    if spec is None:
        return instrument_type, max(1, requested_lot_size), Decimal("1")

    if instrument_type == "OPT":
        lot = requested_lot_size if requested_lot_size > 1 else spec.lot_size
        return "OPT", lot, Decimal("1")

    # Convert spot index EQ orders -> official lot-wise Index Futures (FUT)
    return "FUT", spec.lot_size, spec.margin_rate


def margin_rate_for_instrument(instrument_type: str) -> Decimal:
    return INDEX_FUT_MARGIN_RATE if instrument_type == "FUT" else Decimal("1")


def public_lot_sizes_table() -> list[dict[str, object]]:
    seen: set[str] = set()
    rows: list[dict[str, object]] = []
    for spec in INDEX_LOT_SPECS.values():
        if spec.canonical in seen:
            continue
        seen.add(spec.canonical)
        rows.append(
            {
                "symbol": spec.canonical,
                "name": spec.display_name,
                "exchange": spec.exchange,
                "lot_size": spec.lot_size,
                "margin_pct": float((spec.margin_rate * Decimal("100")).quantize(Decimal("0.1"))),
            }
        )
    return rows
