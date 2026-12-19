# STEP 0 – Foundation: roles, feature flags, audit log, security additions, nav tab

Context: read docs/terminal/* and obey existing docs/*. Existing wins. Reuse existing auth (own JWT cookie + argon2), SQLAlchemy models, security middleware, admin page. Do NOT introduce Supabase Auth.

Build:
1. **Roles.** Add `role` to the users table (values `admin`, `public`, default `public`) with a migration (use the project's migration tool; if none exists, add Alembic and log it in memory.md). Add dependencies `get_current_user_optional`, `require_user`, `require_admin`. Tokens/cookies stay as they are.
2. **Owner becomes admin only via a one-time script** (`python -m app.scripts.make_admin <email>`), run locally with DATABASE_URL pointing to Supabase. No env-var auto-promotion, no sign-up path to admin. Last admin cannot be removed or demoted.
3. **Feature flags.** Table `feature_flags` (feature_key, enabled_for_public, allow_anonymous, config JSON, updated_by, updated_at). Dependency `require_feature("key")`: admin always passes; logged-in public only if enabled; anonymous only if `allow_anonymous`. Seed: chart_basic, indicators_basic, patterns_basic, intelligence_basic, show_trade_levels_public (OFF), scanner_basic, backtest_basic, risk_calculator, learn_mode, replay, calendar, heatmap, data_health_public (OFF).
4. **Audit log.** Table `audit_logs` + helper. Every admin action logs who, what, when, old and new value.
5. **Admin page.** Find the existing admin page/login and extend it (if unclear, ask me). Add Terminal admin section: feature flags with toggles, users with roles, audit log viewer. Warning text next to `show_trade_levels_public` (SEBI note from terminal-prd.md section 5).
6. **Security additions** (existing items stay): Origin-header check on state-changing admin routes (cookie auth means CSRF care), rate limits for terminal routes (terminal-rules.md #14), Pydantic validation on every new endpoint, generic errors with request IDs (existing handler), update CSP `connect-src` for Binance WebSocket (verify the current endpoint in Binance docs), keep other CSP rules strict.
7. **RLS on new tables.** Enable Row Level Security on every new table with no public policies, so Supabase's auto REST API cannot expose them. Backend uses its own DB connection. Test it.
8. **Nav + shell.** Add **Terminal** to the top tabs and to the mobile bottom bar (5 items, targets ≥ 44px). Create `/terminal` page shell using design.md tokens and the layout from terminal-design.md (top bar, left tools, center placeholder, right Intelligence panel placeholder, bottom tabs). Include the exact disclaimer. Add noindex meta for terminal data pages and `Disallow` for `/terminal/admin` in robots.
9. **Waking-up screen** for Render free: frontend pings `/health`, shows "Server is waking up, please wait" and retries with backoff.
10. Backend structure `backend/app/terminal/` (data, intelligence, strategies, risk, scanner, admin, core) with empty modules and routes under `/api/v1/terminal/`.

Tests (must pass): no token => 401 on protected terminal routes; public => 403 on admin routes; disabled flag => 403 for public and 200 for admin; admin toggle changes public behavior immediately; cannot self-promote to admin; Origin check blocks a forged cross-site admin write; rate limit triggers; RLS blocks anon access to new tables; no secrets in frontend bundle (existing grep check); existing tests still pass.

Finish: run everything, report (format in master prompt), update memory.md, STOP and wait for my approval.
