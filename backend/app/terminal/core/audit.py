from __future__ import annotations

from typing import Any
from sqlalchemy.orm import Session

from app.models.terminal import AuditLog
from app.models.user import User


def record_audit_log(
    db: Session,
    *,
    actor: User | None,
    action: str,
    target_type: str,
    target_id: str,
    old_value: dict[str, Any] | None = None,
    new_value: dict[str, Any] | None = None,
    note: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_user_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        action=action,
        target_type=target_type,
        target_id=target_id,
        old_value=old_value,
        new_value=new_value,
        note=note,
    )
    db.add(entry)
    return entry
