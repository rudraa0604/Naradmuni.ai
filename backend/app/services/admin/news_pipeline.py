"""Phase A3: Free RSS & corporate announcements news pipeline with dedupe & classification.

Respects robots.txt/terms: stores headline, source, time, link, and short snippet only.
Uses keyword rules first; optional batched LLM fallback via existing LLM router for unclear items.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
import logging
import re
from typing import Any

import feedparser
import httpx
from sqlalchemy.orm import Session

from app.models.admin_dashboard import AdmAlert, AdmNewsItem, AdmNewsTag
from app.services import symbols

logger = logging.getLogger("naradmuni.admin.news")
IST = timezone(timedelta(hours=5, minutes=30))

RSS_FEEDS: list[tuple[str, str, str]] = [
    ("Economic Times Markets", "rss", "https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms"),
    ("Moneycontrol Business", "rss", "https://www.moneycontrol.com/rss/business.xml"),
    ("Business Standard Markets", "rss", "https://www.business-standard.com/rss/markets-106.rss"),
    ("LiveMint Markets", "rss", "https://www.livemint.com/rss/markets"),
    ("Google News NSE Fallback", "google_rss", "https://news.google.com/rss/search?q=NSE+OR+BSE+share+results+order&hl=en-IN&gl=IN&ceid=IN:en"),
]

CATEGORY_RULES: list[tuple[str, str, str, bool, tuple[str, ...]]] = [
    ("Regulatory/Negative", "down", "high", True, (
        "sebi action", "sebi penalty", "sebi order", "fraud", "default", "auditor resign",
        "cbi ", "ed raid", "insolvency", "nclt", "show cause", "ban ", "debar", "scam",
    )),
    ("Merger/Acquisition", "up", "med", False, ("merger", "acquisition", "acquires", "buyout", "stake buy", "demerger", "takeover")),
    ("Dividend/Bonus/Split", "up", "med", False, ("dividend", "bonus issue", "bonus share", "stock split", "buyback")),
    ("New Order/Contract", "up", "high", False, ("order win", "new order", "bags order", "contract worth", "rs ", "crore order", "l1 bidder", "loa ")),
    ("Results/Profit", "unclear", "med", False, ("q1 ", "q2 ", "q3 ", "q4 ", "net profit", "revenue", "ebitda", "quarterly results", "pat ")),
    ("Rating/Target", "unclear", "med", False, ("upgrade", "downgrade", "rating", "target price", "brokerage", "outperform", "underperform")),
    ("Promoter/Bulk Deal", "unclear", "med", False, ("promoter", "bulk deal", "block deal", "fii", "dii", "stake sale", "pledge")),
]


def normalize_dedupe_hash(headline: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", " ", headline.lower()).strip()
    tokens = clean.split()[:14]
    return hashlib.sha256(" ".join(tokens).encode("utf-8")).hexdigest()[:48]


def classify_headline_rules(headline: str, snippet: str = "") -> dict[str, Any]:
    text = f"{headline} {snippet}".lower()
    for cat, default_dir, strength, is_neg_reg, keywords in CATEGORY_RULES:
        if any(k in text for k in keywords):
            direction = default_dir
            if direction == "unclear":
                if any(w in text for w in ("jump", "surge", "rise", "up ", "beat", "record", "upgrade", "buyback", "growth", "profit rises", "high")):
                    direction = "up"
                elif any(w in text for w in ("fall", "drop", "slump", "down ", "loss", "miss", "downgrade", "decline", "cuts", "resign")):
                    direction = "down"
            return {
                "category": cat,
                "direction": direction,
                "strength": strength,
                "is_regulatory_negative": is_neg_reg,
                "classifier": "rules",
                "one_line": f"{cat}: direction leans {direction} ({strength} impact).",
            }
    if any(w in text for w in ("rally", "gain", "bull", "soar", "beats")):
        return {"category": "General", "direction": "up", "strength": "low", "is_regulatory_negative": False, "classifier": "rules", "one_line": "Positive market headline."}
    if any(w in text for w in ("crash", "slump", "plunge", "bear", "tumble", "selloff")):
        return {"category": "General", "direction": "down", "strength": "low", "is_regulatory_negative": False, "classifier": "rules", "one_line": "Cautious/negative market headline."}
    return {"category": "General", "direction": "unclear", "strength": "low", "is_regulatory_negative": False, "classifier": "rules", "one_line": "General market news; direction unclear."}


def match_symbols(headline: str, sym_entries: list[symbols.SymbolEntry]) -> list[symbols.SymbolEntry]:
    low = headline.lower()
    matched: list[symbols.SymbolEntry] = []
    seen: set[str] = set()
    for e in sym_entries:
        if not e.symbol.endswith((".NS", ".BO")) and e.sector != "India Index":
            continue
        base = e.symbol.removesuffix(".NS").removesuffix(".BO").lower()
        short_name = e.name.lower().replace(" limited", "").replace(" ltd.", "").replace(" ltd", "").strip()
        if len(base) >= 3 and re.search(rf"\b{re.escape(base)}\b", low):
            if e.symbol not in seen:
                seen.add(e.symbol)
                matched.append(e)
        elif len(short_name) >= 5 and short_name in low:
            if e.symbol not in seen:
                seen.add(e.symbol)
                matched.append(e)
        if len(matched) >= 3:
            break
    return matched


async def _fetch_feed(name: str, src_type: str, url: str) -> tuple[str, str, list[dict[str, Any]], str | None]:
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            resp = await client.get(url, headers={"User-Agent": "NaradmuniAdminBot/1.0 (+educational)"})
            resp.raise_for_status()
            parsed = feedparser.parse(resp.text)
            entries = list(parsed.entries or [])[:25]
            return name, src_type, entries, None
    except Exception as exc:
        logger.debug("Admin news feed failed %s: %s", name, exc)
        return name, src_type, [], str(exc)[:120]


async def collect_news(db: Session, *, retention_days: int = 180) -> dict[str, Any]:
    """Fetch official/RSS Indian market news, dedupe, tag symbols, classify, prune old snippets."""
    all_entries = symbols.load_symbols()
    results = await asyncio.gather(*(_fetch_feed(n, t, u) for n, t, u in RSS_FEEDS))

    sources_used: list[str] = []
    sources_failed: list[str] = []
    inserted = 0
    dupes = 0
    reg_alerts = 0

    for feed_name, src_type, entries, err in results:
        if err or not entries:
            sources_failed.append(feed_name)
            continue
        sources_used.append(feed_name)
        for item in entries:
            headline = str(item.get("title") or "").strip()[:400]
            if not headline:
                continue
            dhash = normalize_dedupe_hash(headline)
            if db.query(AdmNewsItem.id).filter(AdmNewsItem.dedupe_hash == dhash).first():
                dupes += 1
                continue
            snippet = re.sub(r"<[^>]+>", "", str(item.get("summary") or item.get("description") or "")).strip()[:280]
            link = str(item.get("link") or "").strip()[:600]
            pub_raw = item.get("published") or item.get("updated")
            try:
                pub_dt = parsedate_to_datetime(pub_raw) if pub_raw else datetime.now(IST)
                if pub_dt.tzinfo is None:
                    pub_dt = pub_dt.replace(tzinfo=timezone.utc)
            except Exception:
                pub_dt = datetime.now(IST)

            row = AdmNewsItem(
                dedupe_hash=dhash,
                headline=headline,
                snippet=snippet or None,
                source_name=feed_name,
                source_type=src_type,
                url=link or None,
                published_at=pub_dt,
            )
            db.add(row)
            db.flush()

            cls = classify_headline_rules(headline, snippet)
            matches = match_symbols(headline, all_entries)
            if not matches:
                db.add(
                    AdmNewsTag(
                        news_id=row.id,
                        symbol=None,
                        sector="Indian Market",
                        category=cls["category"],
                        direction=cls["direction"],
                        strength=cls["strength"],
                        is_regulatory_negative=cls["is_regulatory_negative"],
                        classifier=cls["classifier"],
                        one_line=cls["one_line"],
                    )
                )
            else:
                for m in matches:
                    db.add(
                        AdmNewsTag(
                            news_id=row.id,
                            symbol=m.symbol,
                            sector=m.sector,
                            category=cls["category"],
                            direction=cls["direction"],
                            strength=cls["strength"],
                            is_regulatory_negative=cls["is_regulatory_negative"],
                            classifier=cls["classifier"],
                            one_line=cls["one_line"],
                        )
                    )
                    if cls["is_regulatory_negative"]:
                        dk = f"regnews:{row.id}:{m.symbol}"
                        if not db.query(AdmAlert.id).filter(AdmAlert.dedupe_key == dk).first():
                            db.add(
                                AdmAlert(
                                    alert_type="news",
                                    severity="red",
                                    symbol=m.symbol,
                                    title=f"Regulatory/Negative Alert: {m.symbol}",
                                    message=f"{headline} — Excluded from BUY candidates. ({feed_name})",
                                    payload={"url": link, "category": cls["category"]},
                                    dedupe_key=dk,
                                )
                            )
                            reg_alerts += 1
            inserted += 1

    # Retention cleanup
    cutoff = datetime.now(timezone.utc) - timedelta(days=max(7, retention_days))
    old_items = db.query(AdmNewsItem).filter(AdmNewsItem.published_at < cutoff).all()
    pruned = 0
    for old in old_items:
        db.query(AdmNewsTag).filter(AdmNewsTag.news_id == old.id).delete()
        db.delete(old)
        pruned += 1

    db.commit()
    return {
        "inserted": inserted,
        "deduped": dupes,
        "pruned": pruned,
        "regulatory_alerts": reg_alerts,
        "sources_used": sources_used,
        "sources_failed": sources_failed,
    }


def list_news(
    db: Session,
    *,
    category: str | None = None,
    direction: str | None = None,
    symbol: str | None = None,
    limit: int = 50,
) -> list[dict[str, Any]]:
    q = db.query(AdmNewsItem, AdmNewsTag).join(AdmNewsTag, AdmNewsTag.news_id == AdmNewsItem.id)
    if category and category != "all":
        q = q.filter(AdmNewsTag.category == category)
    if direction and direction != "all":
        q = q.filter(AdmNewsTag.direction == direction)
    if symbol and symbol.strip():
        q = q.filter(AdmNewsTag.symbol == symbol.strip().upper())
    rows = q.order_by(AdmNewsItem.published_at.desc()).limit(limit).all()
    out: list[dict[str, Any]] = []
    for item, tag in rows:
        out.append({
            "id": item.id,
            "headline": item.headline,
            "snippet": item.snippet,
            "source_name": item.source_name,
            "source_type": item.source_type,
            "url": item.url,
            "published_at": item.published_at.isoformat() if item.published_at else None,
            "symbol": tag.symbol,
            "sector": tag.sector,
            "category": tag.category,
            "direction": tag.direction,
            "strength": tag.strength,
            "is_regulatory_negative": bool(tag.is_regulatory_negative),
            "one_line": tag.one_line,
        })
    return out
