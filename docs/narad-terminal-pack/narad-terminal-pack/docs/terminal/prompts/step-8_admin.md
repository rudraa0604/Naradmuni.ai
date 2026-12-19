# STEP 8 – Full admin panel

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Goal: the owner controls everything from the Terminal section of the existing admin page (`/terminal/admin`, admin only, noindex).

Build:
1. Feature management: every feature flag (public on/off, config values such as limits). Includes `show_trade_levels_public` with a clear warning text about SEBI rules before enabling.
2. Providers: enable/disable, reorder priority per market, view health, request budgets, last errors, force failover test.
3. Indicators and patterns: enable/disable for public, edit Learn mode text.
4. Strategies: create/edit definitions from the data format, version them, run backtests, compare, mark as private or published to public.
5. Users: list, change role, disable user. Cannot remove the last admin.
6. Audit log viewer with filters.
7. System: error log view (generic for users, detailed for admin, no secrets), API usage, data quality summary, backup instructions and a manual export button for key tables.
8. All admin routes protected in backend and covered by tests. Every change writes an audit entry.
9. Formula builder is NOT included now. If added later, it must use a whitelist expression parser (never eval or exec).

Tests: only admin reaches admin routes; each toggle changes public behavior immediately; audit entries created; last-admin protection.

Finish: run, report (format in master prompt), update docs/memory.md (Terminal section), STOP and wait for my approval.
