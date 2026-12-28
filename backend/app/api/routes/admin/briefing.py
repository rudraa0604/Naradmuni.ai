"""Admin routes: Today command center, Pre-Market Briefing, Lock, Intraday & Options Study."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.db import get_db
from app.models.admin_dashboard import AdmAlert, AdmPatternEvent, AdmPick, AdmPickList, AdmPickResult
from app.models.user import User
from app.services import scanner
from app.services.admin.audit_service import log_adm_action
from app.services.admin.candidate_engine import (
    ListLockedError,
    add_post_lock_note,
    build_daily_candidates,
    fetch_gap_indicator,
    lock_daily_list,
)
from app.services.admin.eod_service import ist_today_str
from app.services.admin.evaluator import build_track_record_summary
from app.services.admin.guards import client_ip, require_adm_admin
from app.services.admin.intraday_monitor import run_intraday_check
from app.services.admin.options_setup import build_index_option_snapshot, has_live_broker_option_feed
from app.services.admin.settings_service import get_adm_settings
from app.services.llm import get_llm_health
from app.terminal.data.router import data_router
from app.terminal.paper.engine import compute_paper_analytics, get_or_create_wallet

router = APIRouter()
IST = timezone(timedelta(hours=5, minutes=30))


class PostLockNotePayload(BaseModel):
    trade_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    note: str = Field(min_length=2, max_length=500)


def _serialize_pick(p: AdmPick) -> dict[str, Any]:
    return {
        "id": p.id,
        "trade_date": p.trade_date,
        "symbol": p.symbol,
        "company_name": p.company_name or p.symbol,
        "sector": p.sector or "NSE Equity",
        "signal": p.signal,
        "bias": p.bias,
        "score": p.score,
        "probability_pct": p.probability_pct,
        "data_coverage_pct": p.data_coverage_pct,
        "pillar_scores": p.pillar_scores or {},
        "reasons": p.reasons or [],
        "warnings": p.warnings or [],
        "entry_low": p.entry_low,
        "entry_high": p.entry_high,
        "stop_loss": p.stop_loss,
        "target": p.target,
        "risk_reward": p.risk_reward,
        "suggested_qty": p.suggested_qty,
        "option_setup": p.option_setup,
        "pattern_name": p.pattern_name,
        "news_category": p.news_category,
        "gap_risk": bool(p.gap_risk),
        "gap_note": p.gap_note,
        "locked_at": p.locked_at.isoformat() if p.locked_at else None,
        "disclaimer": "Paper trading only. Educational. Not investment advice.",
    }


def _market_countdowns() -> dict[str, Any]:
    now = datetime.now(IST)
    st = scanner.get_market_status(now)
    today = now.date()
    holidays = scanner.load_nse_holidays()
    is_trading_day = now.weekday() < 5 and now.strftime("%Y-%m-%d") not in holidays

    def _mins_to(h: int, m: int) -> int | None:
        if not is_trading_day:
            return None
        tgt = datetime(today.year, today.month, today.day, h, m, tzinfo=IST)
        diff = int((tgt - now).total_seconds() // 60)
        return diff if diff >= 0 else None

    return {
        "is_open": st.is_open,
        "status_label": st.status_label,
        "reason": st.reason,
        "now_ist": now.isoformat(timespec="seconds"),
        "mins_to_preopen": _mins_to(9, 0),
        "mins_to_open": _mins_to(9, 15),
        "mins_to_close": _mins_to(15, 30),
    }


@router.get("/today")
@limiter.limit("60/minute")
async def get_today_overview(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tdate = ist_today_str()
    plist = db.query(AdmPickList).filter(AdmPickList.trade_date == tdate).first()
    picks = db.query(AdmPick).filter(AdmPick.trade_date == tdate).order_by(AdmPick.score.desc()).all()
    if not picks:
        latest_d = db.query(AdmPick.trade_date).order_by(AdmPick.trade_date.desc()).first()
        if latest_d:
            picks = db.query(AdmPick).filter(AdmPick.trade_date == latest_d[0]).order_by(AdmPick.score.desc()).all()
            plist = db.query(AdmPickList).filter(AdmPickList.trade_date == latest_d[0]).first()

    buy_cnt = sum(1 for p in picks if p.signal == "BUY (paper trading)")
    sell_cnt = sum(1 for p in picks if p.signal == "SELL (paper trading)")
    watch_cnt = sum(1 for p in picks if p.signal == "WATCH")

    wallet = get_or_create_wallet(db, admin.id, "IN_REPLAY")
    paper_stats = compute_paper_analytics(db, admin, "IN_REPLAY")

    alerts = db.query(AdmAlert).order_by(AdmAlert.created_at.desc()).limit(10).all()
    unread_count = db.query(AdmAlert).filter(AdmAlert.is_read.is_(False)).count()

    # Yesterday scoreboard
    prev_res = db.query(AdmPickResult).filter(AdmPickResult.horizon_days == 1).order_by(AdmPickResult.eval_date.desc()).limit(20).all()
    hit_cnt = sum(1 for r in prev_res if r.hit_status == "TARGET_HIT")
    miss_cnt = sum(1 for r in prev_res if r.hit_status == "SL_HIT")
    pending_cnt = sum(1 for r in prev_res if r.hit_status == "PENDING")

    prov_summary = data_router.status_report()
    llm_health = get_llm_health()
    cfg = get_adm_settings(db)

    return {
        "trade_date": plist.trade_date if plist else tdate,
        "market": _market_countdowns(),
        "candidates": {
            "is_locked": bool(plist and plist.is_locked),
            "list_hash": plist.list_hash if plist else None,
            "locked_at": plist.locked_at.isoformat() if (plist and plist.locked_at) else None,
            "buy_count": buy_cnt,
            "sell_count": sell_cnt,
            "watch_count": watch_cnt,
            "top5": [_serialize_pick(p) for p in picks[:5]],
        },
        "paper": {
            "balance": float(wallet.balance),
            "initial_balance": float(wallet.initial_balance),
            "realized_pnl": paper_stats.get("realized_pnl", 0.0),
            "open_positions": paper_stats.get("open_positions_count", 0),
            "currency": wallet.currency,
        },
        "yesterday_scoreboard": {"hit": hit_cnt, "miss": miss_cnt, "pending": pending_cnt},
        "alerts": [
            {
                "id": a.id,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "symbol": a.symbol,
                "title": a.title,
                "message": a.message,
                "is_read": a.is_read,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in alerts
        ],
        "unread_alerts": unread_count,
        "health": {
            "providers_total": len(prov_summary.get("providers", [])) if isinstance(prov_summary, dict) else 0,
            "llm": {"active_providers": llm_health.get("configured_count", 0), "calls_today": llm_health.get("calls_today", 0)} if isinstance(llm_health, dict) else {},
            "broker_option_feed": has_live_broker_option_feed(),
        },
        "mfa_confirmed": bool(cfg.get("mfa_confirmed", False)),
        "tour_dismissed": bool(cfg.get("tour_dismissed", False)),
        "updated_at": datetime.now(IST).isoformat(timespec="seconds"),
    }


@router.get("/briefing")
@limiter.limit("60/minute")
async def get_briefing(
    request: Request,
    trade_date: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tdate = trade_date or ist_today_str()
    plist = db.query(AdmPickList).filter(AdmPickList.trade_date == tdate).first()
    picks = db.query(AdmPick).filter(AdmPick.trade_date == tdate).order_by(AdmPick.score.desc()).all()
    if not picks and not trade_date:
        latest = db.query(AdmPick.trade_date).order_by(AdmPick.trade_date.desc()).first()
        if latest:
            tdate = latest[0]
            plist = db.query(AdmPickList).filter(AdmPickList.trade_date == tdate).first()
            picks = db.query(AdmPick).filter(AdmPick.trade_date == tdate).order_by(AdmPick.score.desc()).all()

    latest_pat_d = db.query(AdmPatternEvent.event_date).order_by(AdmPatternEvent.event_date.desc()).first()
    setups = []
    if latest_pat_d:
        rows = db.query(AdmPatternEvent).filter(AdmPatternEvent.event_date == latest_pat_d[0]).limit(30).all()
        setups = [
            {
                "symbol": r.symbol,
                "pattern_name": r.pattern_name,
                "direction": r.direction,
                "status": r.status,
                "close_price": r.close_price,
                "entry_low": r.entry_low,
                "entry_high": r.entry_high,
                "stop_loss": r.stop_loss,
                "target": r.target,
                "volume_ratio": r.volume_ratio,
                "trend_context": r.trend_context,
                "at_level": r.at_level,
                "meaning": (r.details or {}).get("meaning"),
            }
            for r in rows
        ]

    gap_info = (plist.gap_info if plist and plist.gap_info else await fetch_gap_indicator())
    return {
        "trade_date": tdate,
        "is_locked": bool(plist and plist.is_locked and len(picks) > 0),
        "locked_at": plist.locked_at.isoformat() if (plist and plist.locked_at and len(picks) > 0) else None,
        "locked_by": plist.locked_by if (plist and len(picks) > 0) else None,
        "list_hash": plist.list_hash if (plist and len(picks) > 0) else None,
        "gap_info": gap_info,
        "post_lock_notes": (plist.post_lock_notes if plist else []) or [],
        "close_setups": setups,
        "candidates": [_serialize_pick(p) for p in picks],
        "index_options_meta": build_index_option_snapshot(),
        "broker_option_feed": has_live_broker_option_feed(),
        "disclaimer": "Paper trading only. Educational. Not investment advice.",
    }


@router.post("/briefing/build")
@limiter.limit("10/minute")
async def build_briefing_now(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        res = await build_daily_candidates(db)
        log_adm_action(db, actor=admin, action="briefing.build", target=res.get("trade_date"), ip_address=client_ip(request), details=res)
        return res
    except ListLockedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.post("/briefing/lock")
@limiter.limit("10/minute")
async def lock_briefing_now(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    res = lock_daily_list(db, locked_by=admin.email)
    log_adm_action(db, actor=admin, action="briefing.lock", target=res.get("trade_date"), ip_address=client_ip(request), details={"hash": res.get("list_hash")})
    return res


@router.post("/briefing/note")
@limiter.limit("20/minute")
async def append_post_lock_note(
    payload: PostLockNotePayload,
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    tdate = payload.trade_date or ist_today_str()
    try:
        res = add_post_lock_note(db, trade_date=tdate, note=payload.note, author=admin.email)
        log_adm_action(db, actor=admin, action="briefing.post_lock_note", target=tdate, ip_address=client_ip(request))
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.post("/intraday/check")
@limiter.limit("15/minute")
async def trigger_intraday_check(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    res = await run_intraday_check(db)
    log_adm_action(db, actor=admin, action="intraday.check", target=res.get("trade_date"), ip_address=client_ip(request), details={"alerts": res.get("alerts_created")})
    return res


@router.get("/track-record")
@limiter.limit("60/minute")
async def get_track_record(
    request: Request,
    horizon_days: int = Query(default=1, ge=1, le=5),
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    h = 1 if horizon_days <= 1 else (3 if horizon_days <= 3 else 5)
    return build_track_record_summary(db, horizon_days=h)
