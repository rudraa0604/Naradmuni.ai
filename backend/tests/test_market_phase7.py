from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
import numpy as np
import pandas as pd

from app.main import app
from app.services import scanner

client = TestClient(app)
IST = timezone(timedelta(hours=5, minutes=30))


def test_market_status_hours_and_holiday() -> None:
    open_dt = datetime(2026, 12, 16, 10, 30, tzinfo=IST)  # Wednesday 10:30 IST
    st_open = scanner.get_market_status(open_dt)
    assert st_open.is_open is True
    assert st_open.status_label == "Market Open"

    closed_dt = datetime(2026, 12, 16, 18, 0, tzinfo=IST)  # Wednesday 18:00 IST
    st_closed = scanner.get_market_status(closed_dt)
    assert st_closed.is_open is False
    assert st_closed.status_label == "Market Closed"

    holiday_dt = datetime(2026, 12, 25, 11, 0, tzinfo=IST)  # Christmas NSE holiday
    st_hol = scanner.get_market_status(holiday_dt)
    assert st_hol.is_open is False
    assert st_hol.status_label == "NSE Holiday"


def test_scanner_lists_computation_and_endpoints() -> None:
    idx = pd.date_range("2026-06-01", periods=60, freq="B")
    items = []
    for sym, mult, spike in [("TCS.NS", 1.05, 2.2), ("INFY.NS", 0.94, 1.1)]:
        close = np.linspace(100.0, 100.0 * mult, 60)
        df = pd.DataFrame(
            {
                "Open": close - 0.5,
                "High": close + 1.0,
                "Low": close - 1.0,
                "Close": close,
                "Volume": [100_000] * 59 + [int(100_000 * spike)],
            },
            index=idx,
        )
        item = scanner._compute_item_metrics(sym, df)
        assert item is not None
        items.append(item)

    lists = scanner.build_lists_from_items(items)
    with scanner._state_lock:
        scanner._snapshots.update(lists)
        scanner._last_snapshot_at = datetime.now(IST).isoformat()
        scanner._last_wake_trigger = 9e18

    for ep in ["status", "gainers", "losers", "lows52", "highs52", "volume-spikes", "signals"]:
        r = client.get(f"/api/v1/market/{ep}")
        assert r.status_code == 200
