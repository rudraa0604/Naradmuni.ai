from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.core.security import require_admin
from app.db import SessionLocal, get_db
from app.models.ipo import IpoRecord
from app.models.user import User
from app.services import ipo_service
from app.terminal.core.audit import record_audit_log
from app.terminal.core.origin import verify_admin_origin

router = APIRouter(prefix="/ipo", tags=["ipo"])


class IpoAdminPayload(BaseModel):
    company_name: str = Field(..., min_length=2, max_length=255)
    category: Literal["MAINBOARD", "SME"] = "MAINBOARD"
    symbol: str | None = Field(default=None, max_length=32)
    open_date: date | None = None
    close_date: date | None = None
    allotment_date: date | None = None
    listing_date: date | None = None
    price_band_min: float | None = Field(default=None, ge=0)
    price_band_max: float | None = Field(default=None, ge=0)
    lot_size: int | None = Field(default=None, ge=1)
    min_amount: float | None = Field(default=None, ge=0)
    issue_size_cr: float | None = Field(default=None, ge=0)
    registrar_name: str | None = Field(default=None, max_length=160)
    registrar_url: str | None = Field(default=None, max_length=500)
    rhp_url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)


def _validate_urls(payload: IpoAdminPayload) -> None:
    if not ipo_service.is_safe_http_url(payload.registrar_url):
        raise HTTPException(status_code=422, detail="Registrar URL must start with http:// or https://")
    if not ipo_service.is_safe_http_url(payload.rhp_url):
        raise HTTPException(status_code=422, detail="RHP URL must start with http:// or https://")
    if (
        payload.price_band_min is not None
        and payload.price_band_max is not None
        and payload.price_band_max < payload.price_band_min
    ):
        raise HTTPException(status_code=422, detail="price_band_max cannot be less than price_band_min.")


@router.get("")
@limiter.limit("60/minute")
async def list_ipos(
    request: Request,
    status_filter: str = Query(default="", alias="status", max_length=20),
    category: str = Query(default="", max_length=20),
    q: str = Query(default="", max_length=80),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    ipo_service.trigger_ipo_refresh_bg(SessionLocal)
    rows = db.query(IpoRecord).order_by(IpoRecord.open_date.desc(), IpoRecord.id.desc()).all()
    today_ist = datetime.now(ipo_service.IST).date()

    all_items = [ipo_service.serialize_ipo(r, today_ist=today_ist) for r in rows]
    counts = {"Open": 0, "Upcoming": 0, "Closed": 0, "Listed": 0}
    new_count = 0
    for item in all_items:
        counts[item["status"]] = counts.get(item["status"], 0) + 1
        if item["is_new"]:
            new_count += 1

    filtered = all_items
    st_norm = status_filter.strip().lower()
    if st_norm in ("open", "upcoming", "closed", "listed"):
        filtered = [x for x in filtered if x["status"].lower() == st_norm]

    cat_norm = category.strip().upper()
    if cat_norm in ("MAINBOARD", "SME"):
        filtered = [x for x in filtered if x["category"].upper() == cat_norm]

    q_norm = q.strip().lower()
    if q_norm:
        filtered = [
            x
            for x in filtered
            if q_norm in x["company_name"].lower()
            or (x.get("symbol") and q_norm in str(x["symbol"]).lower())
            or (x.get("registrar_name") and q_norm in str(x["registrar_name"]).lower())
        ]

    last_updated, source_status = ipo_service.get_ipo_meta()
    return {
        "items": filtered,
        "counts": counts,
        "total": len(all_items),
        "new_count": new_count,
        "last_updated": last_updated,
        "source_status": source_status,
        "disclaimer": ipo_service.IPO_DISCLAIMER,
    }


@router.post("/admin", status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def admin_create_ipo(
    payload: IpoAdminPayload,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    _validate_urls(payload)
    slug = ipo_service.slugify_ipo(payload.company_name)
    if db.query(IpoRecord).filter(IpoRecord.slug == slug).first() is not None:
        raise HTTPException(status_code=409, detail="An IPO with this company name already exists.")
    reg_label, mapped_url = ipo_service.resolve_registrar_link(payload.registrar_name)
    rec = IpoRecord(
        slug=slug,
        company_name=payload.company_name.strip(),
        category=payload.category,
        symbol=payload.symbol.strip().upper() if payload.symbol else None,
        open_date=payload.open_date,
        close_date=payload.close_date,
        allotment_date=payload.allotment_date,
        listing_date=payload.listing_date,
        price_band_min=payload.price_band_min,
        price_band_max=payload.price_band_max,
        lot_size=payload.lot_size,
        min_amount=payload.min_amount,
        issue_size_cr=payload.issue_size_cr,
        registrar_name=payload.registrar_name or (reg_label if reg_label != "Not available" else None),
        registrar_url=payload.registrar_url or mapped_url,
        rhp_url=payload.rhp_url,
        notes=payload.notes,
        source="admin",
        is_manual_override=True,
    )
    db.add(rec)
    db.flush()
    record_audit_log(
        db,
        actor=admin,
        action="ipo.created",
        target_type="ipo",
        target_id=str(rec.id),
        new_value={"company_name": rec.company_name, "category": rec.category},
    )
    db.commit()
    db.refresh(rec)
    return ipo_service.serialize_ipo(rec)


@router.put("/admin/{ipo_id}")
@limiter.limit("30/minute")
async def admin_update_ipo(
    ipo_id: int,
    payload: IpoAdminPayload,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    _validate_urls(payload)
    rec = db.query(IpoRecord).filter(IpoRecord.id == ipo_id).first()
    if rec is None:
        raise HTTPException(status_code=404, detail="IPO record not found.")

    old_name = rec.company_name
    reg_label, mapped_url = ipo_service.resolve_registrar_link(payload.registrar_name)
    rec.company_name = payload.company_name.strip()
    rec.category = payload.category
    rec.symbol = payload.symbol.strip().upper() if payload.symbol else None
    rec.open_date = payload.open_date
    rec.close_date = payload.close_date
    rec.allotment_date = payload.allotment_date
    rec.listing_date = payload.listing_date
    rec.price_band_min = payload.price_band_min
    rec.price_band_max = payload.price_band_max
    rec.lot_size = payload.lot_size
    rec.min_amount = payload.min_amount
    rec.issue_size_cr = payload.issue_size_cr
    rec.registrar_name = payload.registrar_name or (reg_label if reg_label != "Not available" else None)
    rec.registrar_url = payload.registrar_url or mapped_url
    rec.rhp_url = payload.rhp_url
    rec.notes = payload.notes
    rec.source = "admin"
    rec.is_manual_override = True

    record_audit_log(
        db,
        actor=admin,
        action="ipo.updated",
        target_type="ipo",
        target_id=str(rec.id),
        old_value={"company_name": old_name},
        new_value={"company_name": rec.company_name, "category": rec.category},
    )
    db.commit()
    db.refresh(rec)
    return ipo_service.serialize_ipo(rec)


@router.delete("/admin/{ipo_id}")
@limiter.limit("30/minute")
async def admin_delete_ipo(
    ipo_id: int,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    rec = db.query(IpoRecord).filter(IpoRecord.id == ipo_id).first()
    if rec is None:
        raise HTTPException(status_code=404, detail="IPO record not found.")
    name = rec.company_name
    db.delete(rec)
    record_audit_log(
        db,
        actor=admin,
        action="ipo.deleted",
        target_type="ipo",
        target_id=str(ipo_id),
        old_value={"company_name": name},
    )
    db.commit()
    return {"deleted": True, "id": ipo_id}


@router.post("/admin/refresh")
@limiter.limit("10/minute")
async def admin_refresh_ipos(
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    result = await ipo_service.refresh_ipos_from_sources(db, force=True)
    record_audit_log(
        db,
        actor=admin,
        action="ipo.refreshed",
        target_type="ipo",
        target_id="sources",
        new_value={"status": result.get("status"), "added": result.get("added", 0)},
    )
    db.commit()
    return result
