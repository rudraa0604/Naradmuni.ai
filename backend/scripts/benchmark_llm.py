"""Benchmark configured free LLM providers on 20 sample NSE stock analysis payloads."""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.config import get_settings
from app.schemas.analysis import VerdictOutput
from app.services.ai_verdict import VERDICT_SYSTEM_PROMPT
from app.services.llm.guards import contains_banned_language, numbers_grounded_in_input
from app.services.llm.providers import (
    build_openai_compat_provider,
    call_gemini,
    get_provider_keys,
    is_provider_configured,
)

DOCS_OUT = ROOT.parent / "docs" / "llm_benchmark.md"

SAMPLE_SYMBOLS = [
    "TCS.NS", "RELIANCE.NS", "HDFCBANK.NS", "INFY.NS", "TMPV.NS",
    "ICICIBANK.NS", "SBIN.NS", "ITC.NS", "LT.NS", "BHARTIARTL.NS",
    "BAJFINANCE.NS", "MARUTI.NS", "TATASTEEL.NS", "TATAPOWER.NS", "WIPRO.NS",
    "HCLTECH.NS", "SUNPHARMA.NS", "TITAN.NS", "HAL.NS", "NTPC.NS",
]


def _make_20_payloads() -> list[dict]:
    payloads: list[dict] = []
    for i, sym in enumerate(SAMPLE_SYMBOLS):
        score = 30 + (i * 3) % 65
        label = "Bullish" if score >= 65 else ("Neutral" if score >= 40 else "Bearish")
        price = round(500.0 + i * 115.5, 2)
        payloads.append(
            {
                "symbol": sym,
                "name": sym.removesuffix(".NS"),
                "as_of": "2026-12-17T15:30:00+05:30",
                "score": score,
                "computed_label": label,
                "confidence": "Medium",
                "breakdown": {"technical": 24, "fundamental": 18, "news": 12, "backtest": 6},
                "indicators": {
                    "close": price,
                    "sma20": round(price * 0.98, 2),
                    "sma50": round(price * 0.95, 2),
                    "sma200": round(price * 0.90, 2),
                    "rsi14": round(42.0 + (i % 25), 1),
                    "macd": 4.2,
                    "macd_signal": 3.1,
                    "trend_state": "Uptrend" if score >= 65 else "Sideways",
                },
                "levels": {"support": [round(price * 0.95, 2)], "resistance": [round(price * 1.05, 2)]},
                "fundamentals": {"pe_ratio": 22.5, "sector_pe_median": 25.0, "roe_pct": 18.4, "debt_to_equity": 0.35},
                "data_coverage_pct": 90.0,
            }
        )
    return payloads


def _rules_simulate(p: dict) -> str:
    return json.dumps(
        {
            "label": p["computed_label"],
            "confidence": p["confidence"],
            "summary": f"{p['name']} scores {p['score']}/100 ({p['computed_label']} signal).",
            "reasons_for": [
                f"Price ₹{p['indicators']['close']} is compared with SMA50 ₹{p['indicators']['sma50']}.",
                f"RSI is {p['indicators']['rsi14']} with {p['data_coverage_pct']}% data coverage.",
                f"ROE stands at {p['fundamentals']['roe_pct']}% and Debt/Equity is {p['fundamentals']['debt_to_equity']}.",
            ],
            "risks": [
                f"Valuation P/E is {p['fundamentals']['pe_ratio']} vs sector median {p['fundamentals']['sector_pe_median']}.",
                "Market prices can move against historical indicator trends.",
                f"A close below support ₹{p['levels']['support'][0]} weakens this setup.",
            ],
            "invalidation": f"Daily close below ₹{p['levels']['support'][0]}.",
            "plain_explainers": {
                "rsi": f"RSI is {p['indicators']['rsi14']}.",
                "macd": "MACD is above signal.",
                "trend": f"Trend is {p['indicators']['trend_state']}.",
            },
        }
    )


async def benchmark_provider(provider: str, payloads: list[dict]) -> dict:
    settings = get_settings()
    if provider != "rules" and not is_provider_configured(provider, settings, public_data_only=True):
        return {
            "provider": provider,
            "status": "not configured (no key)",
            "avg_ms": "-",
            "json_valid": "-",
            "number_pass": "-",
            "banned_rate": "-",
        }

    latencies: list[float] = []
    valid_json = 0
    num_pass = 0
    banned_hits = 0

    for p in payloads:
        t0 = time.perf_counter()
        raw = ""
        try:
            if provider == "rules":
                raw = _rules_simulate(p)
            elif provider == "gemini":
                key = get_provider_keys("gemini", settings)[0]
                raw = await call_gemini(
                    api_key=key,
                    model=settings.gemini_model,
                    system=VERDICT_SYSTEM_PROMPT,
                    user=json.dumps(p),
                )
            else:
                compat = build_openai_compat_provider(provider, settings)
                key = get_provider_keys(provider, settings)[0]
                raw = await compat.complete_json(  # type: ignore[union-attr]
                    api_key=key, system=VERDICT_SYSTEM_PROMPT, user=json.dumps(p)
                )
            latencies.append((time.perf_counter() - t0) * 1000.0)
            parsed = VerdictOutput.model_validate_json(raw)
            valid_json += 1
            texts = [
                parsed.summary,
                parsed.invalidation,
                *parsed.reasons_for,
                *parsed.risks,
                parsed.plain_explainers.rsi,
                parsed.plain_explainers.macd,
                parsed.plain_explainers.trend,
            ]
            if any(contains_banned_language(t) for t in texts):
                banned_hits += 1
            ok, _ = numbers_grounded_in_input(texts, p)
            if ok:
                num_pass += 1
        except Exception:
            latencies.append((time.perf_counter() - t0) * 1000.0)

    n = len(payloads)
    avg_ms = round(sum(latencies) / max(1, len(latencies)), 2)
    return {
        "provider": provider,
        "status": "tested (20 inputs)",
        "avg_ms": f"{avg_ms} ms",
        "json_valid": f"{round((valid_json / n) * 100)}%",
        "number_pass": f"{round((num_pass / n) * 100)}%",
        "banned_rate": f"{round((banned_hits / n) * 100)}%",
    }


async def main() -> None:
    payloads = _make_20_payloads()
    order = ["gemini", "cerebras", "groq", "openrouter", "cloudflare", "nvidia", "mistral", "huggingface", "rules"]
    rows = []
    for p in order:
        rows.append(await benchmark_provider(p, payloads))

    lines = [
        "# Free LLM Benchmark Report (`scripts/benchmark_llm.py`)",
        "",
        f"Generated: {datetime.now(timezone.utc).isoformat(timespec='seconds')} · Inputs: 20 NSE analysis payloads",
        "",
        "| Provider | Status | Avg Latency | JSON Valid | Number Check Pass | Banned-Word Rate |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        lines.append(
            f"| {r['provider']} | {r['status']} | {r['avg_ms']} | {r['json_valid']} | {r['number_pass']} | {r['banned_rate']} |"
        )
    lines.extend(
        [
            "",
            "## Routing Order Rationale",
            "- **verdict**: `gemini -> cerebras -> groq -> openrouter -> cloudflare -> nvidia -> rules` (Gemini free tier prioritizes structured JSON quality; Cerebras & Groq provide fast backups; `rules` guarantees 100% JSON & number grounding offline).",
            "- **voice_intent / explain_simple / ask_stock**: `groq -> cerebras -> gemini -> rules` (low-latency inference first for interactive UX).",
            "- **news_summary / morning_brief**: `gemini -> groq -> cerebras -> rules`.",
            "- Re-run `python scripts/benchmark_llm.py` after adding your free keys in `backend/.env` to measure live latencies.",
        ]
    )
    DOCS_OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote benchmark report to {DOCS_OUT}")


if __name__ == "__main__":
    asyncio.run(main())
