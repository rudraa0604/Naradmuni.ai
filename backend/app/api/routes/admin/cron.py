"""Protected external cron endpoint (`POST /api/v1/admin/cron/{job}`).

Uses constant-time comparison against `ADM_CRON_SECRET` via `X-ADM-CRON-KEY`.
Returns generic 404 when secret is missing, invalid, or dashboard is disabled.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.db import get_db
from app.services.admin.guards import require_adm_cron
from app.services.admin.jobs import JOB_CATALOG, execute_adm_job

router = APIRouter()


@router.post("/cron/{job_name}")
@limiter.limit("12/minute")
async def cron_trigger_job(
    job_name: str,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    _: None = Depends(require_adm_cron),
) -> dict[str, Any]:
    valid_ids = {j["id"] for j in JOB_CATALOG}
    if job_name not in valid_ids:
        raise HTTPException(status_code=404, detail="Not found.")
    return await execute_adm_job(db, job_name, trigger="cron")
