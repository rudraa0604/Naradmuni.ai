from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.core.security import get_current_user_optional, require_admin
from app.db import get_db
from app.models.terminal import AuditLog, FeatureFlag
from app.models.user import User
from app.terminal.core.audit import record_audit_log
from app.terminal.core.flags import is_flag_allowed, require_feature
from app.terminal.core.origin import verify_admin_origin

router = APIRouter(prefix="/terminal", tags=["terminal"])

DISCLAIMER_TEXT = (
    "Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. "
    "Markets carry risk. Invest at your own risk."
)


class FeatureFlagUpdate(BaseModel):
    enabled_for_public: bool
    allow_anonymous: bool | None = None
    config: dict[str, Any] | None = None


class UserRoleUpdate(BaseModel):
    role: Literal["admin", "public"]
    note: str | None = Field(default=None, max_length=250)


def _serialize_flag(flag: FeatureFlag) -> dict[str, Any]:
    return {
        "feature_key": flag.feature_key,
        "enabled_for_public": bool(flag.enabled_for_public),
        "allow_anonymous": bool(flag.allow_anonymous),
        "config": flag.config or {},
        "updated_by": flag.updated_by,
        "updated_at": flag.updated_at.isoformat() if isinstance(flag.updated_at, datetime) else None,
    }


@router.get("/health")
@limiter.limit("60/minute")
async def terminal_health(request: Request) -> dict[str, Any]:
    return {
        "status": "ok",
        "module": "narad-muni-terminal",
        "disclaimer": DISCLAIMER_TEXT,
    }


@router.get("/flags")
@limiter.limit("60/minute")
async def get_effective_flags(
    request: Request,
    user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    flags = db.query(FeatureFlag).order_by(FeatureFlag.feature_key.asc()).all()
    effective = {f.feature_key: is_flag_allowed(f, user) for f in flags}
    return {
        "role": getattr(user, "role", "anonymous") if user else "anonymous",
        "flags": effective,
    }


@router.get("/shell")
@limiter.limit("60/minute")
async def terminal_shell(
    request: Request,
    user: User | None = Depends(require_feature("chart_basic")),
) -> dict[str, Any]:
    return {
        "status": "ready",
        "markets": ["IN", "GLOBAL", "CRYPTO"],
        "user_role": getattr(user, "role", "anonymous") if user else "anonymous",
        "disclaimer": DISCLAIMER_TEXT,
    }


@router.get("/protected/patterns-check")
@limiter.limit("60/minute")
async def terminal_patterns_check(
    request: Request,
    user: User | None = Depends(require_feature("patterns_basic")),
) -> dict[str, Any]:
    return {"status": "ok", "feature": "patterns_basic", "role": getattr(user, "role", "public") if user else "anonymous"}


@router.get("/admin/flags")
@limiter.limit("30/minute")
async def admin_list_flags(
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    flags = db.query(FeatureFlag).order_by(FeatureFlag.feature_key.asc()).all()
    return {"items": [_serialize_flag(f) for f in flags]}


@router.put("/admin/flags/{feature_key}")
@limiter.limit("30/minute")
async def admin_update_flag(
    feature_key: str,
    payload: FeatureFlagUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    flag = db.query(FeatureFlag).filter(FeatureFlag.feature_key == feature_key).first()
    if flag is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Feature flag not found.",
        )
    old_value = _serialize_flag(flag)
    flag.enabled_for_public = payload.enabled_for_public
    if payload.allow_anonymous is not None:
        flag.allow_anonymous = payload.allow_anonymous
    if payload.config is not None:
        merged = dict(flag.config or {})
        merged.update(payload.config)
        flag.config = merged
    flag.updated_by = admin.id
    db.flush()
    new_value = _serialize_flag(flag)
    record_audit_log(
        db,
        actor=admin,
        action="feature_flag.updated",
        target_type="feature_flag",
        target_id=flag.feature_key,
        old_value=old_value,
        new_value=new_value,
    )
    db.commit()
    db.refresh(flag)
    return _serialize_flag(flag)


@router.get("/admin/users")
@limiter.limit("30/minute")
async def admin_list_users(
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    users = db.query(User).order_by(User.id.asc()).all()
    return {
        "items": [
            {
                "id": u.id,
                "email": u.email,
                "role": getattr(u, "role", "public"),
                "created_at": u.created_at.isoformat() if isinstance(u.created_at, datetime) else None,
            }
            for u in users
        ]
    }


@router.put("/admin/users/{user_id}/role")
@limiter.limit("30/minute")
async def admin_update_user_role(
    user_id: int,
    payload: UserRoleUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    target = db.query(User).filter(User.id == user_id).first()
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )
    old_role = getattr(target, "role", "public")
    if old_role == "admin" and payload.role != "admin":
        admin_count = db.query(User).filter(User.role == "admin").count()
        if admin_count <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot demote the last remaining admin.",
            )
    target.role = payload.role
    record_audit_log(
        db,
        actor=admin,
        action="user.role_updated",
        target_type="user",
        target_id=str(target.id),
        old_value={"role": old_role},
        new_value={"role": payload.role},
        note=payload.note,
    )
    db.commit()
    db.refresh(target)
    return {
        "id": target.id,
        "email": target.email,
        "role": target.role,
    }


@router.get("/admin/audit-logs")
@limiter.limit("30/minute")
async def admin_list_audit_logs(
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
    action: str | None = Query(default=None, max_length=120),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    q = db.query(AuditLog)
    if action and action.strip():
        q = q.filter(AuditLog.action.contains(action.strip()))
    rows = (
        q.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(limit)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "actor_user_id": r.actor_user_id,
                "actor_email": r.actor_email,
                "action": r.action,
                "target_type": r.target_type,
                "target_id": r.target_id,
                "old_value": r.old_value,
                "new_value": r.new_value,
                "note": r.note,
                "created_at": r.created_at.isoformat() if isinstance(r.created_at, datetime) else None,
            }
            for r in rows
        ]
    }


class StrategyPublishUpdate(BaseModel):
    public_approved: bool


class ForceFailoverRequest(BaseModel):
    provider_name: str = Field(..., min_length=1, max_length=64)
    cooldown_seconds: int = Field(default=60, ge=10, le=600)


@router.get("/admin/strategies")
@limiter.limit("30/minute")
async def admin_list_strategies(
    request: Request,
    admin: User = Depends(require_admin),
) -> dict[str, Any]:
    from app.terminal.strategies.catalog import STRATEGIES

    return {"items": list(STRATEGIES)}


@router.put("/admin/strategies/{strategy_id}/publish")
@limiter.limit("30/minute")
async def admin_publish_strategy(
    strategy_id: str,
    payload: StrategyPublishUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    from app.terminal.strategies.catalog import STRATEGY_MAP

    spec = STRATEGY_MAP.get(strategy_id)
    if spec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Strategy not found.")
    old_val = bool(spec.get("public_approved", False))
    spec["public_approved"] = bool(payload.public_approved)
    record_audit_log(
        db,
        actor=admin,
        action="strategy.publish_updated",
        target_type="strategy",
        target_id=strategy_id,
        old_value={"public_approved": old_val},
        new_value={"public_approved": spec["public_approved"]},
    )
    db.commit()
    return {"id": strategy_id, "public_approved": spec["public_approved"]}


@router.post("/admin/providers/force-failover")
@limiter.limit("10/minute")
async def admin_force_failover(
    payload: ForceFailoverRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    verify_admin_origin(request)
    import time
    from app.terminal.data.router import data_router

    state = data_router.states.get(payload.provider_name)
    if state is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found.")
    state.circuit_open_until = time.monotonic() + payload.cooldown_seconds
    state.last_error = f"Manual failover test ({payload.cooldown_seconds}s cooldown)"
    record_audit_log(
        db,
        actor=admin,
        action="provider.force_failover_test",
        target_type="provider",
        target_id=payload.provider_name,
        new_value={"cooldown_seconds": payload.cooldown_seconds},
    )
    db.commit()
    return data_router.status_report()


@router.get("/admin/export")
@limiter.limit("10/minute")
async def admin_export_config(
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Safe backup export (never includes password hashes, tokens, or API keys)."""
    from app.terminal.data.router import data_router

    flags = db.query(FeatureFlag).order_by(FeatureFlag.feature_key.asc()).all()
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(200).all()
    record_audit_log(
        db,
        actor=admin,
        action="admin.config_exported",
        target_type="system",
        target_id="backup_json",
    )
    db.commit()
    return {
        "feature_flags": [_serialize_flag(f) for f in flags],
        "audit_logs": [
            {
                "id": r.id,
                "actor_email": r.actor_email,
                "action": r.action,
                "target_type": r.target_type,
                "target_id": r.target_id,
                "created_at": r.created_at.isoformat() if isinstance(r.created_at, datetime) else None,
            }
            for r in logs
        ],
        "providers": data_router.status_report(),
    }
