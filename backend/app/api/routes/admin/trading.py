"""Admin routes: Paper Trading window, Journal, Reviews, Watchlists & Alerts."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.db import get_db
from app.models.admin_dashboard import AdmAlert, AdmAlertRule, AdmJournal, AdmJournalReview
from app.models.user import User
from app.models.watchlist import WatchlistItem
from app.services.admin.audit_service import log_adm_action
from app.services.admin.guards import client_ip, require_adm_admin
from app.services.admin.paper_window import get_paper_window

router = APIRouter()


class JournalCreate(BaseModel):
    symbol: str = Field(min_length=1, max_length=32)
    side: Literal["BUY", "SELL"]
    paper_trade_id: int | None = None
    pick_id: int | None = None
    why_entered: str | None = Field(default=None, max_length=1000)
    expected: str | None = Field(default=None, max_length=1000)
    emotion_tag: str | None = Field(default=None, max_length=40)


class JournalReviewCreate(BaseModel):
    followed_plan: bool = True
    mistake_tags: list[str] = Field(default_factory=list, max_length=8)
    discipline_score: int = Field(default=80, ge=0, le=100)
    lesson: str | None = Field(default=None, max_length=1000)


class AlertRuleCreate(BaseModel):
    symbol: str | None = Field(default=None, max_length=32)
    rule_type: Literal["price_above", "price_below", "pattern", "news_type", "candidate"]
    threshold: float | None = None
    news_category: str | None = Field(default=None, max_length=64)


@router.get("/paper")
@limiter.limit("60/minute")
async def admin_paper_window(
    request: Request,
    market_scope: Literal["IN_REPLAY", "IN_LIVE"] = Query(default="IN_REPLAY"),
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return get_paper_window(db, admin, market_scope=market_scope)


@router.post("/journal")
@limiter.limit("30/minute")
async def create_journal_entry(
    payload: JournalCreate,
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = AdmJournal(
        symbol=payload.symbol.strip().upper(),
        side=payload.side,
        paper_trade_id=payload.paper_trade_id,
        pick_id=payload.pick_id,
        why_entered=payload.why_entered,
        expected=payload.expected,
        emotion_tag=payload.emotion_tag,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    log_adm_action(db, actor=admin, action="journal.created", target=row.symbol, ip_address=client_ip(request))
    return {"id": row.id, "symbol": row.symbol, "side": row.side}


@router.post("/journal/{journal_id}/review")
@limiter.limit("30/minute")
async def create_journal_review(
    journal_id: int,
    payload: JournalReviewCreate,
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if not db.query(AdmJournal.id).filter(AdmJournal.id == journal_id).first():
        raise HTTPException(status_code=404, detail="Not found.")
    rv = db.query(AdmJournalReview).filter(AdmJournalReview.journal_id == journal_id).first()
    if rv is None:
        rv = AdmJournalReview(journal_id=journal_id)
        db.add(rv)
    rv.followed_plan = payload.followed_plan
    rv.mistake_tags = [str(t)[:40] for t in payload.mistake_tags]
    rv.discipline_score = payload.discipline_score
    rv.lesson = payload.lesson
    db.commit()
    return {"journal_id": journal_id, "discipline_score": rv.discipline_score}


@router.get("/watchlists-alerts")
@limiter.limit("60/minute")
async def get_watchlists_and_alerts(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    wl = db.query(WatchlistItem).filter(WatchlistItem.user_id == admin.id).all()
    rules = db.query(AdmAlertRule).order_by(AdmAlertRule.created_at.desc()).all()
    alerts = db.query(AdmAlert).order_by(AdmAlert.created_at.desc()).limit(60).all()
    return {
        "watchlist": [{"symbol": w.symbol, "notes": getattr(w, "notes", None)} for w in wl],
        "rules": [
            {
                "id": r.id,
                "symbol": r.symbol,
                "rule_type": r.rule_type,
                "threshold": r.threshold,
                "news_category": r.news_category,
                "enabled": r.enabled,
            }
            for r in rules
        ],
        "alerts": [
            {
                "id": a.id,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "symbol": a.symbol,
                "title": a.title,
                "message": a.message,
                "payload": a.payload,
                "is_read": a.is_read,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in alerts
        ],
    }


@router.post("/alerts/rules")
@limiter.limit("30/minute")
async def create_alert_rule(
    payload: AlertRuleCreate,
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = AdmAlertRule(
        symbol=payload.symbol.strip().upper() if payload.symbol else None,
        rule_type=payload.rule_type,
        threshold=payload.threshold,
        news_category=payload.news_category,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    log_adm_action(db, actor=admin, action="alert_rule.created", target=row.symbol or row.rule_type, ip_address=client_ip(request))
    return {"id": row.id, "rule_type": row.rule_type}


@router.delete("/alerts/rules/{rule_id}")
@limiter.limit("30/minute")
async def delete_alert_rule(
    rule_id: int,
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    row = db.query(AdmAlertRule).filter(AdmAlertRule.id == rule_id).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.post("/alerts/read-all")
@limiter.limit("30/minute")
async def mark_alerts_read(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    db.query(AdmAlert).filter(AdmAlert.is_read.is_(False)).update({"is_read": True})
    db.commit()
    return {"ok": True}
