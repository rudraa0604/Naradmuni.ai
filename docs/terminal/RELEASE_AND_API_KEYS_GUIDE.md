# Narad Muni Terminal — Release, Deployment & Free API Keys Guide

> All keys below are **optional**. Without any key, Indian/Global charts (`existing_market_data` via yfinance) and Crypto live/backup charts (`Binance`, `Bybit`, `OKX`) already work out of the box.
> **Important:** The Anthropic (Claude) API key is **NOT needed** for the Terminal. Terminal Intelligence is 100% deterministic and rule-based.

---

## 1. Free Providers Requiring NO Key
- **Binance public REST & WebSocket (`wss://stream.binance.com:9443`)** — LIVE crypto ticks.
- **Bybit V5 public REST (`/v5/market/kline`)** — Crypto live backup.
- **OKX V5 public REST (`/api/v5/market/candles`)** — Crypto live backup.
- **yfinance (via existing `market_data.py`)** — Unofficial Yahoo Finance feed (India + Global, DELAYED ~15 min, personal/educational use).

---

## 2. Optional Free API Keys (Step-by-Step in English & Hindi)

### Order Checklist
- [ ] 1. Finnhub (`FINNHUB_API_KEY`) — Best for Global/US quotes
- [ ] 2. Twelve Data (`TWELVEDATA_API_KEY`) — Backup for Global & limited India symbols
- [ ] 3. Alpha Vantage (`ALPHAVANTAGE_API_KEY`) — Low-volume EOD backup (25/day)
- [ ] 4. CoinGecko Demo (`COINGECKO_API_KEY`) — Higher crypto fallback rate limit (100/min)

---

### A. Finnhub (`FINNHUB_API_KEY`)
- **Official site:** https://finnhub.io/register
- **Free plan limits (verified 2026-12-19):** 60 calls/min, 30 calls/sec, personal/non-commercial. US/global quotes work well; **direct India NSE/BSE quotes are restricted on the free tier**.
- **Steps (English / Hindi):**
  1. Open https://finnhub.io/register and create a free account. (फ्री अकाउंट बनाएं)
  2. Log in → go to Dashboard → copy your **API Key**. (डैशबोर्ड से API Key कॉपी करें)
  3. Add to backend `.env` locally (never commit) or Render Dashboard → Service → Environment:
     `FINNHUB_API_KEY=your_key_here`
  4. **Never** put this in Vercel or `NEXT_PUBLIC_*`.
- **If skipped:** Global quotes fall back to `existing_market_data`.
- **If leaked:** Open Finnhub Dashboard → regenerate/rotate the key immediately.

---

### B. Twelve Data (`TWELVEDATA_API_KEY`)
- **Official site:** https://twelvedata.com/pricing (choose **Basic / Free — $0**)
- **Free plan limits (verified 2026-12-19):** 8 credits/min, **800 requests/day** (resets midnight UTC). Non-commercial only.
- **Steps (English / Hindi):**
  1. Sign up free at https://twelvedata.com/register (no credit card). (फ्री साइन अप करें)
  2. Dashboard → **API Keys** → copy default key. (API Keys से key कॉपी करें)
  3. Add to backend `.env` / Render Environment:
     `TWELVEDATA_API_KEY=your_key_here`
- **If skipped:** Router automatically skips `twelvedata` and continues using `existing_market_data`.
- **If leaked:** Revoke and create a new key inside Twelve Data Dashboard.

---

### C. Alpha Vantage (`ALPHAVANTAGE_API_KEY`)
- **Official site:** https://www.alphavantage.co/support/#api-key
- **Free plan limits (verified 2026-12-19):** 5 req/min, **25 requests/day** hard cap. BSE EOD works better than NSE.
- **Steps (English / Hindi):**
  1. Open https://www.alphavantage.co/support/#api-key.
  2. Enter your email and click **GET FREE API KEY**. (ईमेल डालकर key जनरेट करें)
  3. Copy the displayed key into backend `.env` / Render Environment:
     `ALPHAVANTAGE_API_KEY=your_key_here`
- **If skipped:** Router safely skips `alphavantage` without errors.
- **If leaked:** Generate a fresh key from the same page and update Render Environment.

---

### D. CoinGecko Demo (`COINGECKO_API_KEY`)
- **Official site:** https://www.coingecko.com/en/api/pricing (Free Demo plan)
- **Free plan limits (verified 2026-12-19):** **100 calls/min**, **10,000 calls/month**.
- **Steps (English / Hindi):**
  1. Create a free account at https://www.coingecko.com and open Developer Dashboard.
  2. Create a **Demo API Key** and copy it.
  3. Add to backend `.env` / Render Environment:
     `COINGECKO_API_KEY=your_key_here`
- **If skipped:** Binance, Bybit, OKX, and keyless CoinGecko fallback still work.
- **If leaked:** Delete the Demo key in CoinGecko Developer Dashboard and create a new one.

---

### How to Test After Adding Keys
1. Restart backend (or click **Save & Redeploy** in Render).
2. Open `/terminal/data-health` as admin (or `/admin/terminal`).
3. Confirm each configured provider shows **`up`** (not `skipped`).
4. Click **Force Failover** on a primary provider in `/admin/terminal` to confirm live switching to the backup provider!

---

## 3. Cloud Deployment Checklist (Vercel + Render Free + Supabase)

### Backend — Render Free Web Service
Set Environment Variables (names only — never commit real values):
- `ENV=production`
- `DATABASE_URL` (Supabase Postgres **pooler** URL with `?sslmode=require`)
- `JWT_SECRET` (random 64-char secret)
- `ALLOWED_ORIGINS` (exact Vercel production domain, e.g. `https://naradmuni.vercel.app`)
- `ADMIN_ALLOWED_ORIGINS` (same exact Vercel production domain)
- `ENABLE_SCHEDULER=false` (recommended for Render free tier so Live Market refreshes on demand)
- `TERMINAL_ENABLED=true`
- Optional keys: `FINNHUB_API_KEY`, `TWELVEDATA_API_KEY`, `ALPHAVANTAGE_API_KEY`, `COINGECKO_API_KEY`

### Frontend — Vercel
Set Environment Variables (non-secret ONLY):
- `NEXT_PUBLIC_API_URL` (Render backend URL ending with `/api/v1`)
- `NEXT_PUBLIC_SITE_URL` (Vercel production domain)
- `NEXT_PUBLIC_BINANCE_WS_URL=wss://stream.binance.com:9443/ws`
- Optional: `NEXT_PUBLIC_ANALYTICS_ID`

### First-Time Admin Promotion (Run Locally Once)
```powershell
cd backend
$env:DATABASE_URL="postgresql://..."  # Your Supabase pooler URL
.\.venv\Scripts\python.exe -m app.scripts.make_admin your-email@example.com
```

### Free Backup Routine
1. **Manual Config Backup:** Open `/admin/terminal` → click **Export Backup** (downloads safe JSON of `feature_flags`, `audit_logs`, and provider status — zero passwords/secrets).
2. **Database Backup (Free):** Schedule a weekly local `pg_dump "$DATABASE_URL" > naradmuni_backup.sql` (stored encrypted/offline — never commit `.sql` dumps to git!).
