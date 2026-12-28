"""Runtime settings stored in `adm_settings` with safe env defaults."""

from __future__ import annotations

from typing import Any
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.admin_dashboard import AdmSetting


def default_adm_settings() -> dict[str, Any]:
    s = get_settings()
    return {
        "paper_capital": float(s.paper_default_inr),
        "risk_pct": float(s.adm_risk_pct),
        "max_open_positions": int(s.adm_max_open_positions),
        "min_liquidity_cr": float(s.adm_min_liquidity_cr),
        "score_threshold": int(s.adm_default_score_threshold),
        "max_candidates_per_side": int(s.adm_max_candidates_per_side),
        "lock_time_ist": s.adm_lock_time_ist,
        "news_retention_days": int(s.adm_news_retention_days),
        "quiet_hours_start": "22:30",
        "quiet_hours_end": "07:00",
        "mfa_confirmed": False,
        "strategy_scan_ids": ["ma_crossover", "supertrend", "rsi_mean_reversion"],
        "weights": {
            "setup": 35,
            "catalyst": 30,
            "fundamental_trend": 20,
            "volume_liquidity": 15,
        },
        "tour_dismissed": False,
        "intraday_live_enabled": True,
    }


def get_adm_settings(db: Session) -> dict[str, Any]:
    merged = default_adm_settings()
    rows = db.query(AdmSetting).all()
    for row in rows:
        if row.key in merged:
            merged[row.key] = row.value_json
    return merged


def update_adm_settings(db: Session, updates: dict[str, Any]) -> dict[str, Any]:
    allowed = set(default_adm_settings().keys())
    for k, v in updates.items():
        if k not in allowed:
            continue
        row = db.query(AdmSetting).filter(AdmSetting.key == k).first()
        if row is None:
            db.add(AdmSetting(key=k, value_json=v))
        else:
            row.value_json = v
    db.commit()
    return get_adm_settings(db)
