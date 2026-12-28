"""Admin routes: System Health, Job Runner, Controls/Settings, Audit Log & CSV/JSON Exports."""

from __future__ import annotations

import csv
import io
import json
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.db import get_db
from app.models.admin_dashboard import AdmAuditLog, AdmJobRun, AdmJournal, AdmNewsItem, AdmPick, AdmPickResult
from app.models.terminal import FeatureFlag
from app.models.user import User
from app.services.admin.audit_service import log_adm_action
from app.services.admin.guards import client_ip, require_adm_admin
from app.services.admin.jobs import JOB_CATALOG, execute_adm_job
from app.services.admin.options_setup import has_live_broker_option_feed
from app.services.admin.settings_service import get_adm_settings, update_adm_settings
from app.services.llm import get_llm_health
from app.terminal.data.router import data_router

router = APIRouter()


class SettingsUpdatePayload(BaseModel):
    updates: dict[str, Any]


@router.get("/health")
@limiter.limit("60/minute")
async def admin_system_health(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    prov = data_router.status_report()
    llm = get_llm_health()
    recent_runs = db.query(AdmJobRun).order_by(AdmJobRun.started_at.desc()).limit(30).all()

    last_by_job: dict[str, dict[str, Any]] = {}
    for r in recent_runs:
        if r.job_name not in last_by_job:
            last_by_job[r.job_name] = {
                "status": r.status,
                "trade_date": r.trade_date,
                "duration_ms": r.duration_ms,
                "trigger": r.trigger,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "summary": r.summary,
                "error_message": r.error_message,
            }

    jobs_out = [{**j, "last_run": last_by_job.get(j["id"])} for j in JOB_CATALOG]
    return {
        "providers": prov,
        "llm": llm,
        "broker_option_feed": has_live_broker_option_feed(),
        "jobs": jobs_out,
    }


@router.post("/jobs/{job_name}/run")
@limiter.limit("10/minute")
async def run_job_manual(
    job_name: str,
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    valid_ids = {j["id"] for j in JOB_CATALOG}
    if job_name not in valid_ids:
        raise HTTPException(status_code=404, detail="Not found.")
    res = await execute_adm_job(db, job_name, trigger="manual")
    log_adm_action(db, actor=admin, action=f"job.run.{job_name}", target=res.get("status"), ip_address=client_ip(request), result=res.get("status", "ok"))
    return res


@router.get("/controls")
@limiter.limit("60/minute")
async def get_controls(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    flags = db.query(FeatureFlag).order_by(FeatureFlag.feature_key.asc()).all()
    logs = db.query(AdmAuditLog).order_by(AdmAuditLog.created_at.desc()).limit(60).all()
    return {
        "settings": get_adm_settings(db),
        "feature_flags": [
            {
                "feature_key": f.feature_key,
                "enabled_for_public": f.enabled_for_public,
                "allow_anonymous": f.allow_anonymous,
                "label": (f.config or {}).get("label", f.feature_key),
            }
            for f in flags
        ],
        "audit_logs": [
            {
                "id": l.id,
                "actor_email": l.actor_email,
                "action": l.action,
                "target": l.target,
                "ip_address": l.ip_address,
                "result": l.result,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ],
    }


@router.put("/controls/settings")
@limiter.limit("20/minute")
async def save_controls_settings(
    payload: SettingsUpdatePayload,
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    updated = update_adm_settings(db, payload.updates)
    log_adm_action(db, actor=admin, action="settings.updated", target=",".join(sorted(payload.updates.keys()))[:120], ip_address=client_ip(request))
    return {"settings": updated}


@router.get("/export/{dataset}")
@limiter.limit("10/minute")
async def export_dataset(
    dataset: Literal["picks", "results", "journal", "news"],
    request: Request,
    fmt: Literal["json", "csv"] = Query(default="csv"),
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
):
    rows: list[dict[str, Any]] = []
    if dataset == "picks":
        for p in db.query(AdmPick).order_by(AdmPick.trade_date.desc()).limit(500).all():
            rows.append({
                "trade_date": p.trade_date, "symbol": p.symbol, "signal": p.signal,
                "score": p.score, "probability_pct": p.probability_pct,
                "entry_low": p.entry_low, "entry_high": p.entry_high,
                "stop_loss": p.stop_loss, "target": p.target, "risk_reward": p.risk_reward,
            })
    elif dataset == "results":
        for r in db.query(AdmPickResult).order_by(AdmPickResult.eval_date.desc()).limit(500).all():
            rows.append({
                "trade_date": r.trade_date, "eval_date": r.eval_date, "symbol": r.symbol,
                "horizon_days": r.horizon_days, "hit_status": r.hit_status,
                "return_pct": r.return_pct, "vs_nifty_pct": r.vs_nifty_pct,
            })
    elif dataset == "journal":
        for j in db.query(AdmJournal).order_by(AdmJournal.created_at.desc()).limit(500).all():
            rows.append({
                "id": j.id, "symbol": j.symbol, "side": j.side,
                "emotion_tag": j.emotion_tag, "why_entered": j.why_entered, "expected": j.expected,
            })
    elif dataset == "news":
        for n in db.query(AdmNewsItem).order_by(AdmNewsItem.published_at.desc()).limit(500).all():
            rows.append({
                "published_at": n.published_at.isoformat() if n.published_at else "",
                "source_name": n.source_name, "headline": n.headline, "url": n.url,
            })

    log_adm_action(db, actor=admin, action=f"export.{dataset}", target=fmt, ip_address=client_ip(request))
    if fmt == "json":
        return StreamingResponse(
            io.BytesIO(json.dumps(rows, indent=2).encode("utf-8")),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="adm_{dataset}.json"', "Cache-Control": "no-store"},
        )
    buf = io.StringIO()
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    else:
        buf.write("empty\n")
    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="adm_{dataset}.csv"', "Cache-Control": "no-store"},
    )
