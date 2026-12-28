# Admin Dashboard — Rules (`docs/admin/RULES.md`)

All 23 website rules in `docs/rules.md` continue to apply. Admin-specific rules:

1. **Generic 404 Guard:** Every `/api/v1/admin/*` route checks `ADM_DASHBOARD_ENABLED` and `user.role == "admin"` on the backend. Logged-out, non-admin, or flag-disabled requests return HTTP `404` with `{"detail": "Not found."}`.
2. **No-Store Caching:** Admin API responses include `Cache-Control: no-store, private`.
3. **Wording Split:**
   - Inside `/api/v1/admin/*` only: `"BUY (paper trading)"`, `"SELL (paper trading)"`, `"WATCH"`.
   - Every candidate / option / intraday card displays: `"Paper trading only. Educational. Not investment advice."`
   - Never write `"sure shot"`, `"guaranteed"`, or `"will definitely rise"`. Use `"candidate"`, `"setup"`, `"probability"`, `"reason"`.
   - Public endpoints must never emit BUY/SELL signal labels.
4. **Lock Immutability:** After a daily list is locked (manual or 08:30 IST auto-lock), `adm_picks` rows for that date cannot be modified or deleted. Later updates go strictly to `adm_pick_lists.post_lock_notes` with timestamps.
5. **No Fake Data:** If a source fails, show `"Not available"` or last good cached data with a `"stale"` badge. Never invent option premiums, news, or prices.
6. **Zero Order Duplication:** Paper trades execute exclusively via the existing `/terminal` paper trading engine.
7. **Secrets & Privacy:** Zero API keys or cron secrets in frontend code or responses. News stores headline, source, timestamp, link, and short snippet only.
8. **2FA Reminder:** Show a warning banner recommending 2FA until confirmed by the owner in Controls & Settings.
