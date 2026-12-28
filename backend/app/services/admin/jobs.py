"""Idempotent scheduled job registry for Admin Dashboard (`adm_*` jobs).

Supports both:
- Free external cron calling `/api/v1/admin/cron/{job}` with `X-ADM-CRON-KEY`
- Local APScheduler when `ENABLE_SCHEDULER=true`
"""

from __future__ import annotations

from datetime import datetime, timezone
import time
from typing import Any

from sqlalchemy.orm import Session

from app.models.admin_dashboard import AdmJobRun
from app.services.admin.candidate_engine import ListLockedError, build_daily_candidates, lock_daily_list
from app.services.admin.eod_service import ist_today_str, run_eod_scan
from app.services.admin.evaluator import evaluate_locked_picks
from app.services.admin.intraday_monitor import run_intraday_check, run_preopen_gap_check
from app.services.admin.news_pipeline import collect_news
from app.services.admin.settings_service import get_adm_settings

JOB_CATALOG: list[dict[str, str]] = [
    {"id": "adm_eod_scan", "schedule_ist": "15:45 Mon–Fri", "desc": "Pull EOD data, 52W board, daily patterns & pattern stats"},
    {"id": "adm_evaluate_picks", "schedule_ist": "16:30 Mon–Fri", "desc": "Evaluate locked picks (1D / 3D / 5D) vs Nifty 50"},
    {"id": "adm_news_collect", "schedule_ist": "Every 15m (16:00–08:00)", "desc": "Fetch RSS/announcements, dedupe, tag & classify"},
    {"id": "adm_candidates_build", "schedule_ist": "07:30 Mon–Fri", "desc": "Score & rank today's candidates with overnight news"},
    {"id": "adm_candidates_lock", "schedule_ist": "08:30 Mon–Fri", "desc": "Auto-lock today's list with SHA-256 hash"},
    {"id": "adm_preopen_check", "schedule_ist": "09:00–09:15 Mon–Fri", "desc": "Flag locked picks that gapped >2% outside entry zone"},
    {"id": "adm_intraday_check", "schedule_ist": "Every 5m (09:15–15:30)", "desc": "Live check on locked picks + 15m index option setup alerts"},
]


async def execute_adm_job(db: Session, job_name: str, *, trigger: str = "manual") -> dict[str, Any]:
    tdate = ist_today_str()
    started = time.perf_counter()
    run = AdmJobRun(job_name=job_name, trade_date=tdate, status="running", trigger=trigger)
    db.add(run)
    db.commit()
    db.refresh(run)

    try:
        if job_name == "adm_eod_scan":
            summary = await run_eod_scan(db, trade_date=tdate)
        elif job_name == "adm_news_collect":
            cfg = get_adm_settings(db)
            summary = await collect_news(db, retention_days=int(cfg.get("news_retention_days", 180)))
        elif job_name == "adm_candidates_build":
            try:
                summary = await build_daily_candidates(db, trade_date=tdate)
            except ListLockedError as exc:
                summary = {"skipped": True, "reason": str(exc)}
        elif job_name == "adm_candidates_lock":
            summary = lock_daily_list(db, trade_date=tdate, locked_by=trigger)
        elif job_name == "adm_evaluate_picks":
            summary = await evaluate_locked_picks(db)
        elif job_name == "adm_preopen_check":
            summary = await run_preopen_gap_check(db, trade_date=tdate)
        elif job_name == "adm_intraday_check":
            summary = await run_intraday_check(db, trade_date=tdate)
        else:
            raise ValueError(f"Unknown admin job: {job_name}")

        run.status = "skipped" if summary.get("skipped") else "ok"
        run.summary = summary
    except Exception as exc:
        run.status = "failed"
        run.error_message = str(exc)[:400]
        summary = {"error": str(exc)[:400]}
    finally:
        run.duration_ms = int((time.perf_counter() - started) * 1000)
        run.finished_at = datetime.now(timezone.utc)
        db.commit()

    return {
        "run_id": run.id,
        "job_name": job_name,
        "status": run.status,
        "duration_ms": run.duration_ms,
        "summary": summary,
    }
