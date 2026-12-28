# Admin Dashboard — Track Record Evaluation Rules (`docs/admin/EVALUATION_RULES.md`)

Fixed, no-look-ahead rules applied automatically by the **16:30 IST** evaluator job (and manually via System Health).

1. **Immutability:** Locked picks (`adm_picks`) and their parent list (`adm_pick_lists.list_hash`) can never be edited or deleted once locked. Evaluation writes strictly to `adm_pick_results`.
2. **Entry Fill Rule (No Look-Ahead):**
   - Only daily candles **strictly after** the lock date (or the trading date's session bar if locked before `09:00 IST`) are evaluated.
   - Entry price = session `Open` if `entry_low <= Open <= entry_high`; else if session `Low <= entry_high` and `High >= entry_low`, fill at `entry_mid`. If price never touches the entry zone (e.g., extreme gap-away), mark `SKIPPED_NO_FILL`.
3. **Intraday Hit Ordering (Conservative):**
   - For **BUY (paper trading)**:
     - If both `Low <= stop_loss` and `High >= target` happen on the same daily candle without intraday sequence data, conservatively mark **`SL_HIT`** (never assume target hit first).
     - Else `Low <= stop_loss` → `SL_HIT`; `High >= target` → `TARGET_HIT`; else `OPEN` / `EXPIRED_CLOSE` at horizon end.
   - For **SELL (paper trading)**: mirror rules (`High >= stop_loss`, `Low <= target`).
4. **Horizons:** Evaluated independently at **1D**, **3D**, and **5D** trading days after entry.
5. **Benchmark:** Record Nifty 50 (`^NSEI`) return over the same exact window (`vs_nifty_pct = return_pct - nifty_return_pct`).
6. **Sample-Size Honesty:** Group breakdowns (by signal type, pattern, news category, sector, weekday) display **`"Not enough data yet (need ≥ 30 picks)"`** until at least 30 closed picks exist for that group.
7. **Disclaimer:** Every Track Record view shows *"Past results do not predict future results."*
