"""Strict backend security guards for `/api/v1/admin/*` and cron endpoints."""

from __future__ import annotations

import hmac
from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user_optional
from app.db import get_db
from app.models.user import User
from app.terminal.core.origin import verify_admin_origin


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found.")


def require_adm_admin(
    request: Request,
    response: Response,
    user: User | None = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
) -> User:
    """Enforce ADM_DASHBOARD_ENABLED + authenticated admin role; return generic 404 otherwise."""
    response.headers["Cache-Control"] = "no-store, private"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    settings = get_settings()
    if not settings.adm_dashboard_enabled:
        raise _not_found()
    if user is None or getattr(user, "role", "public") != "admin":
        raise _not_found()
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        verify_admin_origin(request)
    return user


def require_adm_cron(request: Request, response: Response) -> None:
    """Protect external free cron calls via constant-time X-ADM-CRON-KEY comparison."""
    response.headers["Cache-Control"] = "no-store, private"
    settings = get_settings()
    if not settings.adm_dashboard_enabled:
        raise _not_found()
    expected = settings.adm_cron_secret.strip()
    provided = (request.headers.get("x-adm-cron-key") or "").strip()
    if not expected or not provided or not hmac.compare_digest(provided, expected):
        raise _not_found()


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]
