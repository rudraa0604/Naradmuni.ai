"""Admin dashboard audit log writer (`adm_audit_log`)."""

from __future__ import annotations

from typing import Any
from sqlalchemy.orm import Session

from app.models.admin_dashboard import AdmAuditLog
from app.models.user import User


def log_adm_action(
    db: Session,
    *,
    actor: User | None,
    action: str,
    target: str | None = None,
    ip_address: str | None = None,
    result: str = "ok",
    details: dict[str, Any] | None = None,
) -> AdmAuditLog:
    row = AdmAuditLog(
        actor_email=actor.email if actor else "system",
        action=action[:80],
        target=(target or "")[:140] or None,
        ip_address=(ip_address or "")[:64] or None,
        result=result[:24],
        details=details,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row
