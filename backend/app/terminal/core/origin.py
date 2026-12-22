from __future__ import annotations

from fastapi import HTTPException, Request, status

from app.core.config import get_settings


def verify_admin_origin(request: Request) -> None:
    """Protect cookie-authenticated state-changing admin routes from cross-site writes."""
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    origin = request.headers.get("origin")
    if not origin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Origin header required for admin write requests.",
        )
    allowed = {o.rstrip("/") for o in get_settings().admin_origins}
    if origin.rstrip("/") not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-origin admin request blocked.",
        )


def verify_cookie_origin(request: Request) -> None:
    """In production (SameSite=None cross-origin cookies), block CSRF write requests from unknown origins."""
    settings = get_settings()
    if not settings.is_production or request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    origin = request.headers.get("origin")
    if not origin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Origin header required for state-changing requests.",
        )
    allowed = {o.rstrip("/") for o in settings.cors_origins} | {o.rstrip("/") for o in settings.admin_origins}
    if origin.rstrip("/") not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-origin write request blocked.",
        )
