# Free LLM Benchmark Report (`scripts/benchmark_llm.py`)

Generated: 2026-12-17T13:51:36+00:00 · Inputs: 20 NSE analysis payloads

| Provider | Status | Avg Latency | JSON Valid | Number Check Pass | Banned-Word Rate |
|---|---|---|---|---|---|
| gemini | not configured (no key) | - | - | - | - |
| cerebras | not configured (no key) | - | - | - | - |
| groq | not configured (no key) | - | - | - | - |
| openrouter | not configured (no key) | - | - | - | - |
| cloudflare | not configured (no key) | - | - | - | - |
| nvidia | not configured (no key) | - | - | - | - |
| mistral | not configured (no key) | - | - | - | - |
| huggingface | not configured (no key) | - | - | - | - |
| rules | tested (20 inputs) | 0.02 ms | 100% | 100% | 0% |

## Routing Order Rationale
- **verdict**: `gemini -> cerebras -> groq -> openrouter -> cloudflare -> nvidia -> rules` (Gemini free tier prioritizes structured JSON quality; Cerebras & Groq provide fast backups; `rules` guarantees 100% JSON & number grounding offline).
- **voice_intent / explain_simple / ask_stock**: `groq -> cerebras -> gemini -> rules` (low-latency inference first for interactive UX).
- **news_summary / morning_brief**: `gemini -> groq -> cerebras -> rules`.
- Re-run `python scripts/benchmark_llm.py` after adding your free keys in `backend/.env` to measure live latencies.
