from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta, timezone
import logging
import re
import threading
import time as time_mod
from typing import Any, Literal

import httpx
from sqlalchemy.orm import Session

from app.models.ipo import IpoRecord

logger = logging.getLogger("naradmuni.ipo")

IST = timezone(timedelta(hours=5, minutes=30))
IPO_DISCLAIMER = (
    "Educational IPO information only — Naradmuni.ai is not a SEBI-registered advisor, broker, "
    "or registrar. We never accept IPO applications, money, PAN, DP ID, or application numbers. "
    "No Buy/Avoid ratings, GMP, or listing-gain predictions are shown. Always verify details "
    "with the official RHP/DRHP before applying via your own broker or bank (UPI/ASBA)."
)

IpoStatus = Literal["Upcoming", "Open", "Closed", "Listed"]

REGISTRAR_URLS: list[tuple[tuple[str, ...], str, str]] = [
    (("kfintech", "kfin", "karvy"), "KFintech", "https://ipostatus.kfintech.com"),
    (
        ("mufg", "intime", "link intime", "linkintime"),
        "MUFG Intime",
        "https://in.mpms.mufg.com/Initial_Offer/public-issues.html",
    ),
    (("bigshare", "big share"), "Bigshare", "https://ipo.bigshareonline.com/IPO_Status.html"),
    (("maashitla",), "Maashitla", "https://maashitla.com"),
]

FALLBACK_EXCHANGE_URLS: dict[str, str] = {
    "BSE": "https://www.bseindia.com",
    "NSE": "https://www.nseindia.com",
}

_state_lock = threading.RLock()
_last_refresh_ts: float = 0.0
_last_refresh_iso: str | None = None
_last_source_status: str = "not_fetched"
_refresh_in_flight = False
REFRESH_INTERVAL_SECONDS = 4 * 60 * 60  # Refresh at most a few times a day


def slugify_ipo(company_name: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "-", company_name.strip().lower()).strip("-")
    clean = re.sub(r"-(ltd|limited|india|private|pvt)$", "", clean).strip("-")
    return clean[:150] or "ipo-item"


def resolve_registrar_link(registrar_name: str | None, exchange_hint: str = "NSE") -> tuple[str, str]:
    """Map a registrar name to its official status page URL (no scraping/PAN)."""
    raw = (registrar_name or "").strip().lower()
    if raw:
        for keywords, canonical, url in REGISTRAR_URLS:
            if any(k in raw for k in keywords):
                return canonical, url
    fallback = FALLBACK_EXCHANGE_URLS.get(exchange_hint.upper(), "https://www.nseindia.com")
    return (registrar_name.strip() if registrar_name and registrar_name.strip() else "Not available"), fallback


def compute_ipo_status(rec: IpoRecord, today_ist: date | None = None) -> IpoStatus:
    """Derive Open / Upcoming / Closed / Listed strictly from IST calendar dates."""
    today = today_ist or datetime.now(IST).date()
    if rec.listing_date and today >= rec.listing_date:
        return "Listed"
    if rec.open_date and rec.close_date:
        if today < rec.open_date:
            return "Upcoming"
        if rec.open_date <= today <= rec.close_date:
            return "Open"
        return "Closed"
    if rec.open_date and today < rec.open_date:
        return "Upcoming"
    if rec.close_date and today > rec.close_date:
        return "Closed"
    return "Upcoming"


def is_safe_http_url(url: str | None) -> bool:
    if not url:
        return True
    s = url.strip().lower()
    return s.startswith("https://") or s.startswith("http://")


def _parse_date(raw: Any) -> date | None:
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in ("-", "na", "n/a", "null", "none", "tbd"):
        return None
    for fmt in (
        "%Y-%m-%d",
        "%d-%b-%Y",
        "%d %b %Y",
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%b %d, %Y",
        "%Y-%m-%dT%H:%M:%S",
    ):
        try:
            return datetime.strptime(s[:20], fmt).date()
        except ValueError:
            continue
    return None


def _parse_float(raw: Any) -> float | None:
    if raw is None:
        return None
    s = re.sub(r"[^0-9.\-]", "", str(raw))
    if not s:
        return None
    try:
        v = float(s)
        return round(v, 2) if v >= 0 else None
    except ValueError:
        return None


def _parse_int(raw: Any) -> int | None:
    v = _parse_float(raw)
    if v is None:
        return None
    return int(round(v))


def _parse_price_band(raw: Any) -> tuple[float | None, float | None]:
    if raw is None:
        return None, None
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", str(raw).replace(",", ""))]
    if not nums:
        return None, None
    if len(nums) == 1:
        return round(nums[0], 2), round(nums[0], 2)
    return round(min(nums[0], nums[1]), 2), round(max(nums[0], nums[1]), 2)


def serialize_ipo(rec: IpoRecord, today_ist: date | None = None) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    first_seen = rec.first_seen_at
    if first_seen.tzinfo is None:
        first_seen = first_seen.replace(tzinfo=timezone.utc)
    is_new = (now_utc - first_seen) <= timedelta(hours=72)
    reg_label, reg_url = resolve_registrar_link(rec.registrar_name)
    effective_reg_url = rec.registrar_url if rec.registrar_url and is_safe_http_url(rec.registrar_url) else reg_url

    min_amt = rec.min_amount
    if min_amt is None and rec.price_band_max is not None and rec.lot_size is not None:
        min_amt = round(rec.price_band_max * rec.lot_size, 2)

    return {
        "id": rec.id,
        "slug": rec.slug,
        "company_name": rec.company_name,
        "category": rec.category,
        "symbol": rec.symbol,
        "status": compute_ipo_status(rec, today_ist=today_ist),
        "is_new": is_new,
        "open_date": rec.open_date.isoformat() if rec.open_date else None,
        "close_date": rec.close_date.isoformat() if rec.close_date else None,
        "allotment_date": rec.allotment_date.isoformat() if rec.allotment_date else None,
        "listing_date": rec.listing_date.isoformat() if rec.listing_date else None,
        "price_band_min": rec.price_band_min,
        "price_band_max": rec.price_band_max,
        "lot_size": rec.lot_size,
        "min_amount": min_amt,
        "issue_size_cr": rec.issue_size_cr,
        "registrar_name": rec.registrar_name or (reg_label if reg_label != "Not available" else None),
        "registrar_url": effective_reg_url,
        "rhp_url": rec.rhp_url if is_safe_http_url(rec.rhp_url) else None,
        "notes": rec.notes,
        "source": rec.source,
        "is_manual_override": bool(rec.is_manual_override),
        "first_seen_at": first_seen.isoformat(),
        "updated_at": (
            rec.updated_at.replace(tzinfo=timezone.utc).isoformat()
            if rec.updated_at and rec.updated_at.tzinfo is None
            else (rec.updated_at.isoformat() if rec.updated_at else None)
        ),
    }


def upsert_ipo_items(db: Session, items: list[dict[str, Any]], *, source: str) -> tuple[int, int]:
    """Deduplicate by slug, insert new IPOs, update existing ones unless admin manually overrode them."""
    added = 0
    updated = 0
    now_utc = datetime.now(timezone.utc)
    for raw in items:
        name = str(raw.get("company_name") or "").strip()
        if not name:
            continue
        slug = slugify_ipo(raw.get("slug") or name)
        existing = db.query(IpoRecord).filter(IpoRecord.slug == slug).first()
        if existing is not None:
            if existing.is_manual_override:
                continue
            for field in (
                "symbol",
                "category",
                "open_date",
                "close_date",
                "allotment_date",
                "listing_date",
                "price_band_min",
                "price_band_max",
                "lot_size",
                "min_amount",
                "issue_size_cr",
                "registrar_name",
                "registrar_url",
                "rhp_url",
            ):
                val = raw.get(field)
                if val is not None:
                    setattr(existing, field, val)
            existing.source = source
            existing.updated_at = now_utc
            updated += 1
        else:
            reg_name = raw.get("registrar_name")
            _, mapped_url = resolve_registrar_link(reg_name)
            rec = IpoRecord(
                slug=slug,
                company_name=name,
                category=str(raw.get("category") or "MAINBOARD").upper(),
                symbol=raw.get("symbol"),
                open_date=raw.get("open_date"),
                close_date=raw.get("close_date"),
                allotment_date=raw.get("allotment_date"),
                listing_date=raw.get("listing_date"),
                price_band_min=raw.get("price_band_min"),
                price_band_max=raw.get("price_band_max"),
                lot_size=raw.get("lot_size"),
                min_amount=raw.get("min_amount"),
                issue_size_cr=raw.get("issue_size_cr"),
                registrar_name=reg_name,
                registrar_url=raw.get("registrar_url") or mapped_url,
                rhp_url=raw.get("rhp_url"),
                source=source,
                is_manual_override=False,
                first_seen_at=now_utc,
                updated_at=now_utc,
            )
            db.add(rec)
            added += 1
    db.commit()
    return added, updated


async def _fetch_nse_ipos() -> list[dict[str, Any]]:
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
        "Accept": "application/json",
        "Referer": "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
    }
    parsed: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers=headers) as client:
        # Warm cookies softly
        await client.get("https://www.nseindia.com")
        for url in (
            "https://www.nseindia.com/api/ipo-current-issue",
            "https://www.nseindia.com/api/all-upcoming-issues?category=ipo",
        ):
            r = await client.get(url)
            if r.status_code != 200:
                continue
            data = r.json()
            rows = data if isinstance(data, list) else (data.get("data") or [])
            for row in rows:
                if not isinstance(row, dict):
                    continue
                name = str(row.get("companyName") or row.get("symbol") or "").strip()
                if not name:
                    continue
                p_min, p_max = _parse_price_band(row.get("issuePrice") or row.get("priceBand"))
                series = str(row.get("series") or "").upper()
                cat = "SME" if "SME" in series or "SM" == series else "MAINBOARD"
                parsed.append(
                    {
                        "company_name": name,
                        "symbol": str(row.get("symbol") or "").strip().upper() or None,
                        "category": cat,
                        "open_date": _parse_date(row.get("issueStartDate")),
                        "close_date": _parse_date(row.get("issueEndDate")),
                        "price_band_min": p_min,
                        "price_band_max": p_max,
                        "lot_size": _parse_int(row.get("lotSize") or row.get("minBidQty")),
                        # NSE's `issueSize` field is number of shares, NOT ₹ Cr — never mislabel shares as crores!
                        "issue_size_cr": None,
                        "registrar_name": None,
                        "rhp_url": None,
                    }
                )
    return parsed


async def _fetch_bse_ipos() -> list[dict[str, Any]]:
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
        "Accept": "application/json",
        "Referer": "https://www.bseindia.com/",
    }
    parsed: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers=headers) as client:
        r = await client.get("https://api.bseindia.com/BseIndiaAPI/api/IPODates/w")
        if r.status_code != 200:
            return []
        data = r.json()
        rows = data.get("Table") if isinstance(data, dict) else (data if isinstance(data, list) else [])
        for row in rows or []:
            if not isinstance(row, dict):
                continue
            name = str(row.get("CompanyName") or row.get("ScripName") or "").strip()
            if not name:
                continue
            p_min, p_max = _parse_price_band(row.get("PriceBand"))
            cat_raw = str(row.get("Category") or row.get("IssueType") or "").upper()
            cat = "SME" if "SME" in cat_raw else "MAINBOARD"
            parsed.append(
                {
                    "company_name": name,
                    "category": cat,
                    "open_date": _parse_date(row.get("OpenDate")),
                    "close_date": _parse_date(row.get("CloseDate")),
                    "listing_date": _parse_date(row.get("ListingDate")),
                    "price_band_min": p_min,
                    "price_band_max": p_max,
                    "lot_size": _parse_int(row.get("LotSize")),
                    "issue_size_cr": _parse_float(row.get("IssueSize")),
                    "registrar_name": str(row.get("Registrar") or "").strip() or None,
                }
            )
    return parsed


async def refresh_ipos_from_sources(db: Session, *, force: bool = False) -> dict[str, Any]:
    """Fetch from unofficial NSE/BSE endpoints; keep last-good DB data on any failure."""
    global _last_refresh_ts, _last_refresh_iso, _last_source_status
    now_ts = time_mod.time()
    with _state_lock:
        if not force and _last_refresh_ts > 0 and (now_ts - _last_refresh_ts) < REFRESH_INTERVAL_SECONDS:
            return {
                "refreshed": False,
                "status": _last_source_status,
                "last_updated": _last_refresh_iso,
            }

    total_added = 0
    total_updated = 0
    sources_ok: list[str] = []
    errors: list[str] = []

    for label, fn in (("nse", _fetch_nse_ipos), ("bse", _fetch_bse_ipos)):
        try:
            rows = await fn()
            if rows:
                a, u = upsert_ipo_items(db, rows, source=label)
                total_added += a
                total_updated += u
                sources_ok.append(label)
        except Exception as exc:
            msg = f"{label}: {type(exc).__name__}"
            errors.append(msg)
            logger.info("IPO refresh source %s unavailable: %s", label, exc)

    now_iso = datetime.now(IST).isoformat(timespec="seconds")
    with _state_lock:
        _last_refresh_ts = now_ts
        _last_refresh_iso = now_iso
        if sources_ok:
            _last_source_status = f"ok ({', '.join(sources_ok)})"
        else:
            _last_source_status = "fallback_last_good (live exchange endpoints unavailable)"

    return {
        "refreshed": True,
        "added": total_added,
        "updated": total_updated,
        "sources_ok": sources_ok,
        "errors": errors,
        "status": _last_source_status,
        "last_updated": now_iso,
    }


def get_ipo_meta() -> tuple[str | None, str]:
    with _state_lock:
        return _last_refresh_iso, _last_source_status


def is_ipo_refresh_stale() -> bool:
    with _state_lock:
        if _last_refresh_ts == 0:
            return True
        return (time_mod.time() - _last_refresh_ts) >= REFRESH_INTERVAL_SECONDS


def trigger_ipo_refresh_bg(db_factory: Any) -> None:
    """Wake-refresh IPO cache safely in background when stale (Render free-tier friendly)."""
    global _refresh_in_flight
    if _refresh_in_flight or not is_ipo_refresh_stale():
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return

    async def _run() -> None:
        global _refresh_in_flight
        if _refresh_in_flight:
            return
        _refresh_in_flight = True
        db = db_factory()
        try:
            await refresh_ipos_from_sources(db, force=False)
        finally:
            db.close()
            _refresh_in_flight = False

    loop.create_task(_run())
