from __future__ import annotations

from collections.abc import Callable
from typing import Any
from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user_optional
from app.db import get_db
from app.models.terminal import FeatureFlag
from app.models.user import User

DEFAULT_FEATURE_FLAGS: list[dict[str, Any]] = [
    {"feature_key": "chart_basic", "enabled_for_public": True, "allow_anonymous": True, "config": {"label": "Basic Chart"}},
    {"feature_key": "indicators_basic", "enabled_for_public": True, "allow_anonymous": True, "config": {"label": "Basic Indicators"}},
    {"feature_key": "patterns_basic", "enabled_for_public": True, "allow_anonymous": False, "config": {"label": "Candlestick & Chart Patterns"}},
    {"feature_key": "intelligence_basic", "enabled_for_public": True, "allow_anonymous": True, "config": {"label": "Narad Muni Intelligence"}},
    {
        "feature_key": "show_trade_levels_public",
        "enabled_for_public": False,
        "allow_anonymous": False,
        "config": {
            "label": "Public Trade Levels (Entry/SL/Target/R:R)",
            "warning": "Enabling public trade levels may count as investment advice under SEBI rules. Consult a SEBI-qualified professional before turning this ON.",
        },
    },
    {"feature_key": "scanner_basic", "enabled_for_public": True, "allow_anonymous": False, "config": {"label": "Market Scanner"}},
    {"feature_key": "backtest_basic", "enabled_for_public": True, "allow_anonymous": False, "config": {"label": "Strategy Backtesting (max 5Y)"}},
    {"feature_key": "risk_calculator", "enabled_for_public": True, "allow_anonymous": True, "config": {"label": "Risk Calculator"}},
    {"feature_key": "learn_mode", "enabled_for_public": True, "allow_anonymous": True, "config": {"label": "Learn Mode"}},
    {"feature_key": "replay", "enabled_for_public": True, "allow_anonymous": False, "config": {"label": "Chart Replay"}},
    {"feature_key": "calendar", "enabled_for_public": True, "allow_anonymous": True, "config": {"label": "Economic & Earnings Calendar"}},
    {"feature_key": "heatmap", "enabled_for_public": True, "allow_anonymous": True, "config": {"label": "Sector Heatmap"}},
    {"feature_key": "data_health_public", "enabled_for_public": False, "allow_anonymous": False, "config": {"label": "Public Data Health Page"}},
]


def seed_feature_flags(db: Session) -> None:
    existing = {row.feature_key for row in db.query(FeatureFlag.feature_key).all()}
    added = False
    for spec in DEFAULT_FEATURE_FLAGS:
        if spec["feature_key"] not in existing:
            db.add(
                FeatureFlag(
                    feature_key=spec["feature_key"],
                    enabled_for_public=spec["enabled_for_public"],
                    allow_anonymous=spec["allow_anonymous"],
                    config=spec.get("config") or {},
                )
            )
            added = True
    if added:
        db.commit()


def is_flag_allowed(flag: FeatureFlag | None, user: User | None) -> bool:
    if user is not None and getattr(user, "role", "public") == "admin":
        return True
    if flag is None:
        return False
    if user is None:
        return bool(flag.enabled_for_public and flag.allow_anonymous)
    return bool(flag.enabled_for_public)


def require_feature(feature_key: str) -> Callable[..., User | None]:
    def _dependency(
        user: User | None = Depends(get_current_user_optional),
        db: Session = Depends(get_db),
    ) -> User | None:
        if user is not None and getattr(user, "role", "public") == "admin":
            return user
        flag = db.query(FeatureFlag).filter(FeatureFlag.feature_key == feature_key).first()
        if flag is None or not flag.enabled_for_public:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This feature is currently disabled.",
            )
        if user is None and not flag.allow_anonymous:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
            )
        return user

    return _dependency
