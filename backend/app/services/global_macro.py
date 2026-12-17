from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
import threading
import time as time_mod
from typing import Any
from urllib.parse import quote_plus

import feedparser
import httpx
import pandas as pd
import yfinance as yf

logger = logging.getLogger("naradmuni.global_macro")
IST = timezone(timedelta(hours=5, minutes=30))

GLOBAL_TICKERS: list[tuple[str, str]] = [
    ("^GSPC", "S&P 500"),
    ("^IXIC", "NASDAQ"),
    ("^DJI", "Dow Jones"),
    ("BZ=F", "Brent Crude"),
    ("USDINR=X", "USD/INR"),
    ("GC=F", "Gold"),
    ("^INDIAVIX", "India VIX"),
]

_macro_lock = threading.RLock()
_macro_cache: tuple[dict[str, Any], float] | None = None
_MACRO_TTL_SECONDS = 900.0  # 15 minutes


def _fetch_cues_sync() -> list[dict[str, Any]]:
    symbols = [t[0] for t in GLOBAL_TICKERS]
    labels = dict(GLOBAL_TICKERS)
    cues: list[dict[str, Any]] = []
    try:
        raw = yf.download(
            tickers=symbols,
            period="5d",
            interval="1d",
            group_by="ticker",
            auto_adjust=False,
            progress=False,
            threads=False,
        )
        if raw is None or raw.empty:
            return cues
        for sym in symbols:
            try:
                sub = raw[sym] if isinstance(raw.columns, pd.MultiIndex) else raw
                closes = sub["Close"].dropna()
                if closes.empty:
                    continue
                last = round(float(closes.iloc[-1]), 2)
                prev = round(float(closes.iloc[-2]), 2) if len(closes) >= 2 else last
                chg_pct = round(((last - prev) / prev) * 100.0, 2) if prev > 0 else 0.0
                cues.append(
                    {
                        "symbol": sym,
                        "name": labels[sym],
                        "price": last,
                        "change_pct": chg_pct,
                    }
                )
            except Exception:
                continue
    except Exception as exc:
        logger.warning("Global market cues fetch failed: %s", exc)
    return cues


async def _fetch_rss_titles(query: str, *, gl: str = "IN", hl: str = "en-IN", limit: int = 5) -> list[str]:
    url = (
        f"https://news.google.com/rss/search?q={quote_plus(query)}"
        f"&hl={hl}&gl={gl}&ceid={gl}:en"
    )
    try:
        async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as client:
            resp = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
            resp.raise_for_status()
        parsed = feedparser.parse(resp.text)
        out: list[str] = []
        seen: set[str] = set()
        for entry in parsed.entries or []:
            title = str(entry.get("title") or "").strip()
            if not title:
                continue
            key = title.lower()[:50]
            if key in seen:
                continue
            seen.add(key)
            out.append(title)
            if len(out) >= limit:
                break
        return out
    except Exception as exc:
        logger.warning("Macro RSS fetch failed (%s): %s", gl, exc)
        return []


async def get_global_macro_snapshot() -> dict[str, Any]:
    """Fetch free global market indices + international & Indian business RSS headlines (cached 15m)."""
    global _macro_cache
    now_m = time_mod.monotonic()
    with _macro_lock:
        if _macro_cache is not None and _macro_cache[1] > now_m:
            return dict(_macro_cache[0])

    cues, global_news, india_news = await asyncio.gather(
        asyncio.to_thread(_fetch_cues_sync),
        _fetch_rss_titles(
            "global stock market OR US Fed OR tariffs OR trade deal OR crude oil",
            gl="US",
            hl="en-US",
            limit=5,
        ),
        _fetch_rss_titles(
            "India stock market Nifty RBI NSE corporate deals",
            gl="IN",
            hl="en-IN",
            limit=5,
        ),
    )

    cue_parts = [f"{c['name']} {c['price']} ({c['change_pct']:+.2f}%)" for c in cues[:5]]
    snapshot = {
        "as_of": datetime.now(IST).isoformat(timespec="seconds"),
        "cues": cues,
        "global_headlines": global_news,
        "india_headlines": india_news,
        "summary": "; ".join(cue_parts) if cue_parts else "Global cues temporarily unavailable.",
    }
    with _macro_lock:
        _macro_cache = (dict(snapshot), time_mod.monotonic() + _MACRO_TTL_SECONDS)
    return snapshot
