"""Admin Dashboard API router aggregator (`/api/v1/admin/*`)."""

from fastapi import APIRouter

from app.api.routes.admin import briefing, cron, research, system, trading

router = APIRouter(prefix="/admin", tags=["admin-dashboard"])
router.include_router(briefing.router)
router.include_router(research.router)
router.include_router(trading.router)
router.include_router(system.router)
router.include_router(cron.router)
