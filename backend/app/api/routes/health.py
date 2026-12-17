from datetime import datetime, timezone
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import get_settings
from app.core.security import get_current_user
from app.models.user import User
from app.services.llm import get_llm_health

router = APIRouter(tags=["health"])


@router.get("/health")
async def health_check() -> dict[str, str]:
    """Return service health status."""
    return {
        "status": "ok",
        "service": "naradmuni-api",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@router.get("/health/llm")
async def llm_health_check() -> dict[str, Any]:
    """Show configured free LLM providers and last used provider (no keys exposed)."""
    return get_llm_health()


@router.get("/admin/llm")
async def admin_llm_status(current_user: User = Depends(get_current_user)) -> dict[str, Any]:
    """Owner-only LLM router status & usage details (no secrets)."""
    settings = get_settings()
    owner_email = settings.owner_email.strip().lower()
    if owner_email and current_user.email.lower() != owner_email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Owner access required.",
        )
    if not owner_email and current_user.id != 1:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Owner access required.",
        )
    return {
        "owner": current_user.email,
        **get_llm_health(),
    }
