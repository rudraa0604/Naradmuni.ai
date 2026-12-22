from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.db import get_db
from app.models.terminal import AlertLog, FeatureFlag
from app.models.user import User
from app.terminal.core.flags import is_flag_allowed, require_feature
from app.terminal.data.models import MarketType
from app.terminal.data.router import data_router
from app.terminal.intelligence.engine import (
    EXACT_DISCLAIMER,
    build_intelligence_report,
    record_closed_candle_alert,
)
from app.terminal.intelligence.learn_content import LEARN_GUIDE

router = APIRouter(prefix="/terminal/intelligence", tags=["terminal-intelligence"])

SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,24}$")
ALLOWED_TIMEFRAMES = {"1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1mo"}
ALLOWED_RANGES = {"1d", "5d", "1w", "1mo", "3mo", "6mo", "1y", "5y"}


@router.get("/analyze")
@limiter.limit("60/minute")
async def terminal_intelligence_analyze(
    request: Request,
    symbol: str = Query(..., min_length=1, max_length=24),
    market: MarketType = Query(default="IN"),
    timeframe: str = Query(default="1d"),
    range_key: str = Query(default="1y", alias="range"),
    user: User | None = Depends(require_feature("intelligence_basic")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sym = symbol.strip().upper()
    tf = timeframe.strip().lower()
    rk = range_key.strip().lower()
    if not SYMBOL_PATTERN.match(sym):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid symbol format.")
    if tf not in ALLOWED_TIMEFRAMES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported timeframe.")
    if rk not in ALLOWED_RANGES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported range.")

    # Backend-enforced check for admin-only / flag-gated trade levels
    tl_flag = db.query(FeatureFlag).filter(FeatureFlag.feature_key == "show_trade_levels_public").first()
    include_trade_levels = is_flag_allowed(tl_flag, user)

    candles_resp = await data_router.get_candles(sym, market=market, timeframe=tf, range_key=rk)
    report = build_intelligence_report(
        candles_resp.candles,
        symbol=sym,
        market=market,
        timeframe=tf,
        source=candles_resp.source,
        data_state=candles_resp.data_state,
        as_of=candles_resp.as_of,
        include_trade_levels=include_trade_levels,
        switched_from=candles_resp.switched_from,
    )
    if report.get("status") == "confirmed":
        try:
            record_closed_candle_alert(db, report)
        except Exception:
            db.rollback()
    return report


@router.get("/alerts")
@limiter.limit("60/minute")
async def terminal_intelligence_alerts(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    _user: User | None = Depends(require_feature("intelligence_basic")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rows = db.query(AlertLog).order_by(AlertLog.created_at.desc(), AlertLog.id.desc()).limit(limit).all()
    return {
        "disclaimer": EXACT_DISCLAIMER,
        "items": [
            {
                "id": r.id,
                "symbol": r.symbol,
                "market": r.market,
                "timeframe": r.timeframe,
                "candle_timestamp": r.candle_timestamp,
                "label": r.label,
                "status": r.status,
                "title": r.title,
                "message": r.message,
                "source": r.source,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ],
    }


@router.get("/learn")
@limiter.limit("60/minute")
async def terminal_learn_guide(
    request: Request,
    _user: User | None = Depends(require_feature("learn_mode")),
) -> dict[str, Any]:
    return {
        "items": LEARN_GUIDE,
        "disclaimer": EXACT_DISCLAIMER,
    }
