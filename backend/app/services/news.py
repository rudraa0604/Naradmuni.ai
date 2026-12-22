from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import logging
import threading
from urllib.parse import quote_plus

from cachetools import TTLCache
import feedparser
import httpx
import pandas as pd
import yfinance as yf

from app.schemas.fundamentals_news import NewsItem, NewsResponse
from app.services import market_data, sentiment
from app.services.symbols import get_symbol_entry

logger = logging.getLogger("naradmuni.news")
IST = timezone(timedelta(hours=5, minutes=30))

_news_lock = threading.RLock()
_news_cache: TTLCache[str, NewsResponse] = TTLCache(maxsize=150, ttl=900)


def _compute_price_reactions(
    df: pd.DataFrame, pub_dt: datetime
) -> tuple[float | None, float | None, float | None]:
    if df is None or df.empty:
        return None, None, None
    pub_date = pub_dt.astimezone(IST).date()
    dates = [idx.date() if hasattr(idx, "date") else pd.Timestamp(idx).date() for idx in df.index]
    base_idx = None
    for i, d in enumerate(dates):
        if d >= pub_date:
            base_idx = i
            break
    if base_idx is None:
        return None, None, None

    # Use prior close if available, else base day open/close
    ref_idx = max(0, base_idx - 1) if base_idx > 0 else base_idx
    base_close = float(df["Close"].iloc[ref_idx])
    if base_close <= 0:
        return None, None, None

    def _move_after(offset: int) -> float | None:
        target = base_idx + offset - (1 if offset == 1 and base_idx > 0 else 0)
        if offset == 1:
            target = base_idx
        else:
            target = base_idx + offset - 1
        if target < len(df):
            target_close = float(df["Close"].iloc[target])
            return round(((target_close - base_close) / base_close) * 100.0, 2)
        return None

    return _move_after(1), _move_after(5), _move_after(20)


async def _fetch_rss_entries(query: str, *, gl: str = "IN", hl: str = "en-IN") -> list[dict]:
    url = (
        f"https://news.google.com/rss/search?q={quote_plus(query)}"
        f"&hl={hl}&gl={gl}&ceid={gl}:en"
    )
    try:
        async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as client:
            resp = await client.get(url, headers={"User-Agent": "Mozilla/5.0"})
            resp.raise_for_status()
            parsed = feedparser.parse(resp.text)
            return list(parsed.entries or [])
    except Exception as exc:
        logger.debug("RSS query failed (%s): %s", query, exc)
        return []


def _fetch_yf_news_sync(fetch_sym: str) -> list[dict]:
    """Pull free Yahoo Finance ticker news as extra backup (bounded 1.8s timeout)."""
    def _query() -> list[dict]:
        try:
            raw = yf.Ticker(fetch_sym).news or []
            out: list[dict] = []
            for item in raw[:6]:
                content = item.get("content") if isinstance(item, dict) else None
                title = (
                    (content.get("title") if isinstance(content, dict) else None)
                    or (item.get("title") if isinstance(item, dict) else None)
                    or ""
                )
                if not title:
                    continue
                pub_date = (
                    (content.get("pubDate") if isinstance(content, dict) else None)
                    or ""
                )
                link = (
                    ((content.get("canonicalUrl") or {}).get("url") if isinstance(content, dict) else None)
                    or (item.get("link") if isinstance(item, dict) else None)
                    or ""
                )
                provider = (
                    ((content.get("provider") or {}).get("displayName") if isinstance(content, dict) else None)
                    or (item.get("publisher") if isinstance(item, dict) else None)
                    or "Yahoo Finance"
                )
                out.append({"title": title, "published": pub_date, "link": link, "source": {"title": provider}})
            return out
        except Exception:
            return []

    pool = ThreadPoolExecutor(max_workers=1)
    fut = pool.submit(_query)
    try:
        return fut.result(timeout=1.8)
    except (FuturesTimeout, Exception):
        return []
    finally:
        pool.shutdown(wait=False, cancel_futures=True)


async def get_news(symbol: str, limit: int = 15) -> NewsResponse:
    fetch_sym = market_data.resolve_fetch_symbol(symbol)
    with _news_lock:
        cached = _news_cache.get(fetch_sym)
        if cached is not None:
            return cached

    entry = get_symbol_entry(fetch_sym)
    is_non_in = fetch_sym.endswith(("-USD", "=F", "=X")) or (
        not fetch_sym.endswith((".NS", ".BO")) and fetch_sym not in market_data.INDEX_FRIENDLY_NAMES
    )
    company_name = (
        entry.name.replace(" Ltd.", "").replace(" Limited", "").replace(" (COMEX)", "").strip()
        if entry
        else fetch_sym.removesuffix(".NS").removesuffix(".BO")
    )
    if fetch_sym.endswith("-USD"):
        query_primary = f"{company_name} crypto price news"
        query_secondary = f"{company_name} market outlook"
        gl, hl = "US", "en-US"
    elif fetch_sym.endswith("=F"):
        query_primary = f"{company_name} price news"
        query_secondary = f"{company_name} global market"
        gl, hl = "US", "en-US"
    elif is_non_in:
        query_primary = f"{company_name} stock market news"
        query_secondary = f"{company_name} earnings outlook"
        gl, hl = "US", "en-US"
    else:
        query_primary = f"{company_name} share NSE"
        query_secondary = f'"{company_name}" (deal OR order OR partnership OR contract OR tie-up OR export)'
        gl, hl = "IN", "en-IN"

    as_of = market_data.ist_now_iso()

    india_entries, deal_entries = await asyncio.gather(
        _fetch_rss_entries(query_primary, gl=gl, hl=hl),
        _fetch_rss_entries(query_secondary, gl=gl, hl=hl),
    )
    yf_entries: list[dict] = []
    if not india_entries and not deal_entries:
        yf_entries = await asyncio.to_thread(_fetch_yf_news_sync, fetch_sym)
    raw_entries: list[dict] = [*india_entries, *deal_entries, *yf_entries]
    if not raw_entries:
        return NewsResponse(
            symbol=fetch_sym,
            items=[],
            recent_14d_sentiment=None,
            has_recent_news=False,
            as_of=as_of,
            data_available=False,
        )

    cutoff = datetime.now(IST) - timedelta(days=90)
    seen_titles: set[str] = set()
    cleaned: list[tuple[str, str, datetime, str]] = []

    for item in raw_entries:
        raw_title = str(item.get("title") or "").strip()
        if not raw_title:
            continue
        # Google News often appends " - Source Name"
        if " - " in raw_title:
            title_part, source_part = raw_title.rsplit(" - ", 1)
        else:
            title_part, source_part = raw_title, str(item.get("source", {}).get("title") or "News")

        norm_key = "".join(ch for ch in title_part.lower() if ch.isalnum())[:60]
        if norm_key in seen_titles:
            continue
        seen_titles.add(norm_key)

        pub_raw = item.get("published")
        try:
            pub_dt = parsedate_to_datetime(pub_raw) if pub_raw else datetime.now(IST)
            if pub_dt.tzinfo is None:
                pub_dt = pub_dt.replace(tzinfo=timezone.utc)
            pub_dt = pub_dt.astimezone(IST)
        except Exception:
            pub_dt = datetime.now(IST)

        if pub_dt < cutoff:
            continue
        link = str(item.get("link") or "").strip()
        cleaned.append((title_part.strip(), source_part.strip(), pub_dt, link))
        if len(cleaned) >= limit:
            break

    if not cleaned:
        resp = NewsResponse(
            symbol=fetch_sym,
            items=[],
            recent_14d_sentiment=None,
            has_recent_news=False,
            as_of=as_of,
            data_available=True,
        )
        with _news_lock:
            _news_cache[fetch_sym] = resp
        return resp

    titles = [c[0] for c in cleaned]
    sentiments = await sentiment.classify_headlines(titles)
    df, _ = await market_data.fetch_daily_df(fetch_sym, yf_period="1y")

    now_ist = datetime.now(IST)
    cutoff_14d = now_ist - timedelta(days=14)
    weighted_sum = 0.0
    weight_total = 0.0
    items: list[NewsItem] = []

    for idx, (title_part, source_part, pub_dt, link) in enumerate(cleaned):
        s_info = sentiments[idx]
        sent_score = float(s_info["sentiment"])
        m1, m5, m20 = _compute_price_reactions(df, pub_dt)
        items.append(
            NewsItem(
                title=title_part,
                source=source_part,
                published_at=pub_dt.isoformat(timespec="seconds"),
                url=link,
                sentiment=sent_score,
                event_type=s_info["event_type"],
                one_line=s_info["one_line"],
                move_1d_pct=m1,
                move_5d_pct=m5,
                move_20d_pct=m20,
            )
        )
        if pub_dt >= cutoff_14d:
            age_days = max(0.0, (now_ist - pub_dt).total_seconds() / 86400.0)
            weight = 1.0 / (1.0 + age_days / 3.0)
            weighted_sum += sent_score * weight
            weight_total += weight

    recent_sent = round(weighted_sum / weight_total, 2) if weight_total > 0 else None
    result = NewsResponse(
        symbol=fetch_sym,
        items=items,
        recent_14d_sentiment=recent_sent,
        has_recent_news=weight_total > 0,
        as_of=as_of,
        data_available=True,
    )
    with _news_lock:
        _news_cache[fetch_sym] = result
    return result
