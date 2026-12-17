# Naradmuni.ai

**Naradmuni.ai** is a **100% free**, AI-assisted stock research platform for Indian equities (NSE/BSE).
It runs locally on your laptop with **zero paid APIs and zero credit cards required**, and supports smart multi-provider routing across 8 optional free AI tiers plus a local `rules` engine.

> **Disclaimer:** Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. Markets carry risk. Invest at your own risk.

---

## Features

- **Search & Deep Research (`/search`)**:
  - Autocomplete across 500 Nifty 500 stocks + Hindi/Hinglish spoken aliases (`aliases.json`).
  - **Simple Mode ("Explain like I'm new" vs "Detailed")** + **English / Hinglish / Hindi** toggle.
  - **Dual-source price check** (`yfinance` vs `nsepython`) with `fresh / delayed / partial / stale` badge and >1% mismatch warning.
  - Interactive `lightweight-charts` candlesticks + SMA/EMA/Bollinger overlays, technicals, fundamentals, local news sentiment + 1D/5D/20D reaction, adjusted-price `vectorbt` backtesting, and **Ask Naradmuni** follow-up chat (max 10/hr, grounded in computed JSON).
- **Compare Two Shares (`/compare`)**: Side-by-side scores, technicals, fundamentals, and test-period backtests.
- **Live Market Scanner (`/live`)**: Daily Morning Brief (1 LLM call/day), Gainers, Losers, 52W High/Low, Volume Spikes, Signals, SSE + wake-up refresh.
- **Watchlist & Free Browser Alerts (`/watchlist`)**: `argon2id` accounts, saved shares, and browser `Notification` triggers near support/resistance or new candlestick patterns.
- **Hello Narad Voice Assistant (`VoiceOrb`)**: Browser wake word -> local speaker check -> `faster-whisper` STT -> rule-first Hinglish intent parser -> spoken summary.
- **LLM Monitor (`/admin/llm` & `/api/v1/health/llm`)**: Daily usage counters (persisted in DB), per-minute limiter, circuit breaker (3 fails -> 10m cooldown), key rotation, and `scripts/benchmark_llm.py`.

---

## Free Services Used

Running locally with empty keys is **100% free** via the built-in `rules` provider. Optional free cloud services:

| Service | What for | Free limit | Where to check it |
|---|---|---|---|
| **Google AI Studio (Gemini)** | Main verdict & morning brief | Free tier rate-limited (no card; varies by model) | https://aistudio.google.com/apikey & https://ai.google.dev/pricing |
| **Groq** | Fast voice intent, simple mode, Ask Narad | ~30 RPM, ~1,000 RPD/model, ~8K TPM free | https://console.groq.com/docs/rate-limits |
| **Cerebras** | Fast inference backup | ~30 RPM, ~1M tokens/day free | https://cloud.cerebras.ai & https://inference-docs.cerebras.ai |
| **OpenRouter (`:free` only)** | Backup router (`:free` suffix enforced) | 20 RPM, 50 RPD free (1,000 RPD with $10+ lifetime credit) | https://openrouter.ai/docs/api-reference/limits |
| **Cloudflare Workers AI** | Extra backup | 10,000 Neurons/day free (resets 00:00 UTC) | https://developers.cloudflare.com/workers-ai/platform/pricing/ |
| **NVIDIA NIM** | Extra backup | Free prototyping tier, RPM-limited (no card) | https://build.nvidia.com |
| **Mistral (`MISTRAL_ALLOWED=false`)** | Opt-in public-data backup | Free Experiment tier (may require data-training opt-in; OFF by default) | https://docs.mistral.ai/getting-started/models/models_overview/ |
| **Hugging Face Router** | Optional fallback | Free community serverless tier (rate-limited) | https://huggingface.co/docs/inference-providers/pricing |
| **Local `rules` engine** | Offline fallback (`LLM_PROVIDERS=...,rules`) | Unlimited (0 API calls) | `backend/app/services/ai_verdict.py` |
| **yfinance + nsepython** | Prices, history, cross-check, fundamentals | Free, delayed/public endpoints | Yahoo Finance / `nseindia.com` |
| **Google News RSS + local lexicon** | Headlines & VADER/Hinglish sentiment | Unlimited (local CPU) | `backend/app/services/sentiment.py` |
| **faster-whisper + Web Speech API** | Local STT, wake phrase, TTS | Unlimited (local CPU/Browser) | `backend/app/services/voice_stt.py` |
| **SQLite / Neon Free** | Users, watchlist, voiceprint, LLM counters | Unlimited locally; Neon free tier if hosted | https://neon.tech/pricing |
| **GA4 / Cloudflare Web Analytics** | Optional analytics after consent | Free | https://www.cloudflare.com/web-analytics/ |

### How to pick current free model IDs (never hardcode deprecated IDs)
- **Gemini**: Visit https://ai.google.dev/pricing for models marked **"Free of charge"** and set `GEMINI_MODEL`. If left blank with `GEMINI_API_KEY` set, Naradmuni auto-discovers a live `generateContent` flash/hydrogen model from `/v1beta/models`.
- **Groq / Cerebras / OpenRouter / Cloudflare / NVIDIA / Mistral / HF**: Check each provider's live model list and set `<PROVIDER>_MODEL` in `backend/.env` (OpenRouter strictly requires a `:free` suffix).
- **Key rotation**: Pass comma-separated keys (e.g., `GROQ_API_KEY=key1,key2`) for round-robin rotation.

---

## How to Run Locally (Default 100% Free Setup)

### 1. Environment Variables
Copy `.env.example` to `backend/.env`. You can leave all API keys empty to run in 100% offline `rules` mode.

### 2. Start Both Backend + Frontend (One Command)

From the root folder (`Naradmuni.Ai/`):
```powershell
npm run dev
```
This launches both the FastAPI backend on `:8000` and the Next.js frontend on `:3000` together. Press `Ctrl + C` to stop both.

*(Or start them separately: `cd backend && .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000` and `cd frontend && npm run dev`.)*

Open **http://localhost:3000** in your browser.

### 4. Tests & Benchmark
```powershell
cd backend; .\.venv\Scripts\python.exe -m pytest -v
cd backend; .\.venv\Scripts\python.exe scripts\benchmark_llm.py
cd frontend; npm run lint; npx tsc --noEmit; npm run build
```
