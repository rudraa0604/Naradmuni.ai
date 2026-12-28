"""Admin routes: 52-Week Board, News Intelligence, Pattern Lab, Strategy Library & Learn."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.db import get_db
from app.models.admin_dashboard import AdmPatternEvent, AdmPatternStat
from app.models.user import User
from app.services.admin.eod_service import get_52week_board
from app.services.admin.guards import require_adm_admin
from app.services.admin.learn_service import get_learn_bundle
from app.services.admin.news_pipeline import collect_news, list_news
from app.services.admin.settings_service import get_adm_settings
from app.services.llm import generate_json_with_meta
from app.terminal.strategies.catalog import STRATEGIES

router = APIRouter()


class ExplainRequest(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    context: str = Field(min_length=2, max_length=1200)
    lang: str = Field(default="hinglish", pattern=r"^(en|hi|hinglish)$")


@router.get("/board-52w")
@limiter.limit("60/minute")
async def board_52w(
    request: Request,
    sector: str | None = Query(default=None),
    min_turnover_cr: float = Query(default=0.0, ge=0.0),
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return get_52week_board(db, sector=sector, min_turnover_cr=min_turnover_cr)


@router.get("/news")
@limiter.limit("60/minute")
async def get_admin_news(
    request: Request,
    category: str | None = Query(default=None),
    direction: str | None = Query(default=None),
    symbol: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=150),
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return {"items": list_news(db, category=category, direction=direction, symbol=symbol, limit=limit)}


@router.post("/news/refresh")
@limiter.limit("6/minute")
async def refresh_admin_news(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cfg = get_adm_settings(db)
    return await collect_news(db, retention_days=int(cfg.get("news_retention_days", 180)))


@router.get("/patterns")
@limiter.limit("60/minute")
async def get_pattern_lab(
    request: Request,
    pattern: str | None = Query(default=None),
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    stats_rows = db.query(AdmPatternStat).order_by(AdmPatternStat.sample_count.desc()).all()
    q_ev = db.query(AdmPatternEvent).order_by(AdmPatternEvent.event_date.desc())
    if pattern and pattern != "all":
        q_ev = q_ev.filter(AdmPatternEvent.pattern_name == pattern)
    events = q_ev.limit(60).all()
    return {
        "stats": [
            {
                "pattern_name": s.pattern_name,
                "filter_key": s.filter_key,
                "sample_count": s.sample_count,
                "up_1d_pct": s.up_1d_pct,
                "up_3d_pct": s.up_3d_pct,
                "up_5d_pct": s.up_5d_pct,
                "avg_1d_pct": s.avg_1d_pct,
                "avg_3d_pct": s.avg_3d_pct,
                "avg_5d_pct": s.avg_5d_pct,
            }
            for s in stats_rows
        ],
        "events": [
            {
                "id": e.id,
                "event_date": e.event_date,
                "symbol": e.symbol,
                "timeframe": e.timeframe,
                "pattern_name": e.pattern_name,
                "direction": e.direction,
                "status": e.status,
                "close_price": e.close_price,
                "entry_low": e.entry_low,
                "entry_high": e.entry_high,
                "stop_loss": e.stop_loss,
                "target": e.target,
                "volume_ratio": e.volume_ratio,
                "trend_context": e.trend_context,
                "at_level": e.at_level,
            }
            for e in events
        ],
    }


@router.get("/strategies")
@limiter.limit("60/minute")
async def get_admin_strategies(
    request: Request,
    admin: User = Depends(require_adm_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cfg = get_adm_settings(db)
    enabled_ids = set(cfg.get("strategy_scan_ids") or [])
    items = []
    for st in STRATEGIES:
        items.append({**st, "use_in_daily_scan": st["id"] in enabled_ids})
    return {"items": items}


@router.get("/learn")
@limiter.limit("60/minute")
async def get_admin_learn(
    request: Request,
    admin: User = Depends(require_adm_admin),
) -> dict[str, Any]:
    return get_learn_bundle()


@router.post("/learn/explain")
@limiter.limit("12/minute")
async def explain_card(
    payload: ExplainRequest,
    request: Request,
    admin: User = Depends(require_adm_admin),
) -> dict[str, Any]:
    lang_hint = {"en": "simple English", "hi": "simple Hindi", "hinglish": "simple Hinglish"}[payload.lang]
    system_prompt = (
        f"You are Naradmuni educational tutor. Reply in {lang_hint}. "
        "Use ONLY facts provided in the prompt. Never invent numbers or promise profits. "
        'Return JSON: {"explanation": "...", "key_risk": "..."}.'
    )
    user_prompt = f"Title: {payload.title}\nData: {payload.context}"
    fallback = lambda: {
        "explanation": f"{payload.title}: {payload.context}",
        "key_risk": "Always verify levels on the chart. Paper trading only.",
    }
    try:
        data, provider = await generate_json_with_meta(
            system=system_prompt,
            user=user_prompt,
            task="explain_simple",
            rules_fallback=fallback,
        )
        return {
            "explanation": str((data or {}).get("explanation") or payload.context),
            "key_risk": str((data or {}).get("key_risk") or "Markets carry risk. Paper trading only."),
            "provider": provider or "rules",
        }
    except Exception:
        fb = fallback()
        return {**fb, "provider": "rules"}
