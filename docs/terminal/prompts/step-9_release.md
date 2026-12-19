# STEP 9 – Security review, tests, deploy, API key handover

Context: read docs/terminal/* and obey existing docs/*. Existing docs and code win on conflict. Reuse and extend existing services; do not rebuild or overwrite them.

Do in this order:
1. **Security review** against docs/rules.md (ALL 23 website rules, finance safety, coding rules) and terminal-rules.md, applied to every Terminal page and endpoint. Tick each with evidence in docs/memory.md: auth, roles, RLS, CORS, headers, rate limits, input validation, error handling, secrets scan (code, git history, frontend bundle), dependency audit (npm audit, pip audit). Fix every failure.
2. **Test suite:** run all unit and integration tests. Add missing tests for access control, failover, indicators, risk, backtest. Report coverage.
3. **Performance:** check chart with large history, many indicators, scanner size, cold start of Render free. Add caching or limits where needed. State realistic limits honestly (no "unlimited").
4. **Deployment:** frontend on Vercel, backend on Render free, database Supabase (already set up; add new env vars, run migrations, run make_admin once). List all new environment variables per service (names only), and update CORS/ADMIN_ALLOWED_ORIGINS/CSP for the real domain. Provide exact steps and a deployment checklist. Check current free-plan limits again and write them in docs/memory.md.
5. **Backup:** document a free backup routine for Supabase data.
6. **API KEY HANDOVER (very important).** I have no keys. Follow docs/terminal/prompts/API_KEYS_GUIDE.md and give me the full step-by-step guide in simple words (English and Hindi). Wait until I confirm I created and added the keys.
7. After I add the keys: run the full project, test every provider with its real key, test failover again with real providers, test public and admin flows end to end, and report results honestly (what works, what is delayed, what is unavailable).
8. Final report: what was built, what is verified, what is assumed, known limits, and a short "how to use" guide for me.
