from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.rate_limit import limiter
from app.core.security import get_current_user_optional
from app.db import get_db
from app.models.terminal import BacktestJob, BacktestResult
from app.models.user import User
from app.terminal.core.flags import require_feature
from app.terminal.data.models import MarketType
from app.terminal.data.router import data_router
from app.terminal.intelligence.engine import EXACT_DISCLAIMER
from app.terminal.strategies.catalog import STRATEGY_MAP, list_strategies
from app.terminal.strategies.engine import PAST_PERF_WARNING, run_backtest

router = APIRouter(prefix="/terminal/backtest", tags=["terminal-backtest"])

SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,24}$")


class BacktestRunRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    market: MarketType = "IN"
    timeframe: str = "1d"
    years: float = Field(default=5.0, gt=0.0, le=5.0)
    strategy_id: str = Field(..., min_length=1, max_length=64)
    fee_pct: float = Field(default=0.001, ge=0.0, le=0.02)
    slippage_pct: float = Field(default=0.0005, ge=0.0, le=0.02)


class BacktestCompareRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=24)
    market: MarketType = "IN"
    timeframe: str = "1d"
    years: float = Field(default=5.0, gt=0.0, le=5.0)
    strategy_ids: list[str] = Field(..., min_length=2, max_length=5)
    fee_pct: float = Field(default=0.001, ge=0.0, le=0.02)
    slippage_pct: float = Field(default=0.0005, ge=0.0, le=0.02)


@router.get("/strategies")
@limiter.limit("60/minute")
async def terminal_list_strategies(
    request: Request,
    user: User | None = Depends(get_current_user_optional),
) -> dict[str, Any]:
    is_admin = bool(user and getattr(user, "role", "public") == "admin")
    return {
        "items": list_strategies(is_admin=is_admin),
        "disclaimer": EXACT_DISCLAIMER,
    }


@router.post("/run")
@limiter.limit("5/minute")
async def terminal_run_backtest(
    body: BacktestRunRequest,
    request: Request,
    user: User | None = Depends(require_feature("backtest_basic")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    sym = body.symbol.strip().upper()
    if not SYMBOL_PATTERN.match(sym):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid symbol format.")

    spec = STRATEGY_MAP.get(body.strategy_id)
    if spec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Strategy not found.")
    is_admin = bool(user and getattr(user, "role", "public") == "admin")
    if not is_admin and not spec.get("public_approved", False):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This strategy is admin-only.")

    range_key = "5y" if body.years > 1.0 else "1y"
    candles_resp = await data_router.get_candles(sym, market=body.market, timeframe=body.timeframe, range_key=range_key)
    result = run_backtest(
        candles_resp.candles,
        body.strategy_id,
        symbol=sym,
        timeframe=body.timeframe,
        years=body.years,
        fee_pct=body.fee_pct,
        slippage_pct=body.slippage_pct,
    )
    result["source"] = candles_resp.source
    result["data_state"] = candles_resp.data_state

    # Persist job + summary result
    try:
        job = BacktestJob(
            user_id=user.id if user else None,
            symbol=sym,
            market=body.market,
            timeframe=body.timeframe,
            strategy_id=body.strategy_id,
            status=result["status"],
            params=body.model_dump(),
        )
        db.add(job)
        db.flush()
        db.add(
            BacktestResult(
                job_id=job.id,
                strategy_id=body.strategy_id,
                symbol=sym,
                summary=result.get("metrics") or {},
                warnings=result.get("warnings") or [],
            )
        )
        db.commit()
    except Exception:
        db.rollback()

    return result


@router.post("/compare")
@limiter.limit("5/minute")
async def terminal_compare_strategies(
    body: BacktestCompareRequest,
    request: Request,
    user: User | None = Depends(require_feature("backtest_basic")),
) -> dict[str, Any]:
    sym = body.symbol.strip().upper()
    if not SYMBOL_PATTERN.match(sym):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid symbol format.")

    is_admin = bool(user and getattr(user, "role", "public") == "admin")
    range_key = "5y" if body.years > 1.0 else "1y"
    candles_resp = await data_router.get_candles(sym, market=body.market, timeframe=body.timeframe, range_key=range_key)

    rows = []
    for sid in body.strategy_ids:
        spec = STRATEGY_MAP.get(sid)
        if not spec:
            continue
        if not is_admin and not spec.get("public_approved", False):
            continue
        res = run_backtest(
            candles_resp.candles,
            sid,
            symbol=sym,
            timeframe=body.timeframe,
            years=body.years,
            fee_pct=body.fee_pct,
            slippage_pct=body.slippage_pct,
        )
        rows.append(
            {
                "strategy_id": sid,
                "strategy_name": spec["name"],
                "category": spec["category"],
                "metrics": res.get("metrics") or {},
                "warnings": res.get("warnings") or [],
            }
        )

    # Sort by Sharpe (risk-adjusted), never win rate alone
    rows.sort(key=lambda r: float((r.get("metrics") or {}).get("sharpe", -99)), reverse=True)
    return {
        "symbol": sym,
        "source": candles_resp.source,
        "data_state": candles_resp.data_state,
        "warning": PAST_PERF_WARNING,
        "ranking_method": "Sorted by Sharpe ratio (risk-adjusted); also check drawdown and sample size.",
        "items": rows,
        "disclaimer": EXACT_DISCLAIMER,
    }
