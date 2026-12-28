"""Admin Dashboard SQLAlchemy models (strictly prefixed `adm_`).

Never alters or drops any existing public/terminal table.
All 15 tables are registered in `RLS_TABLES` inside `app/db.py` so Supabase
PostgREST anon/authenticated access stays completely blocked.
"""

from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AdmPickList(Base):
    __tablename__ = "adm_pick_lists"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trade_date: Mapped[str] = mapped_column(String(16), unique=True, index=True, nullable=False)
    is_locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    locked_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    list_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    gap_info: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    market_summary: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    post_lock_notes: Mapped[list | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class AdmPick(Base):
    __tablename__ = "adm_picks"
    __table_args__ = (
        UniqueConstraint("trade_date", "symbol", name="uq_adm_pick_date_sym"),
        Index("ix_adm_picks_date_sym", "trade_date", "symbol"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trade_date: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    symbol: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    company_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    sector: Mapped[str | None] = mapped_column(String(80), nullable=True)
    signal: Mapped[str] = mapped_column(String(40), nullable=False)  # BUY (paper trading) | SELL (paper trading) | WATCH
    bias: Mapped[str] = mapped_column(String(16), nullable=False)  # bullish | bearish | neutral
    score: Mapped[float] = mapped_column(Float, nullable=False)
    probability_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    data_coverage_pct: Mapped[float] = mapped_column(Float, default=100.0, nullable=False)
    pillar_scores: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    reasons: Mapped[list | None] = mapped_column(JSON, nullable=True)
    warnings: Mapped[list | None] = mapped_column(JSON, nullable=True)
    entry_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    entry_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    stop_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    target: Mapped[float | None] = mapped_column(Float, nullable=True)
    risk_reward: Mapped[float | None] = mapped_column(Float, nullable=True)
    suggested_qty: Mapped[int | None] = mapped_column(Integer, nullable=True)
    option_setup: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    pattern_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    news_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    mini_candles: Mapped[list | None] = mapped_column(JSON, nullable=True)
    data_used: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    gap_risk: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    gap_note: Mapped[str | None] = mapped_column(String(200), nullable=True)
    list_hash: Mapped[str | None] = mapped_column(String(128), nullable=True)
    locked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmPickResult(Base):
    __tablename__ = "adm_pick_results"
    __table_args__ = (
        UniqueConstraint("pick_id", "horizon_days", name="uq_adm_pick_result_horizon"),
        Index("ix_adm_pick_results_date_sym", "eval_date", "symbol"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    pick_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    trade_date: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    eval_date: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    symbol: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    horizon_days: Mapped[int] = mapped_column(Integer, default=1, nullable=False)  # 1 | 3 | 5
    entry_fill: Mapped[float | None] = mapped_column(Float, nullable=True)
    exit_close: Mapped[float | None] = mapped_column(Float, nullable=True)
    high_seen: Mapped[float | None] = mapped_column(Float, nullable=True)
    low_seen: Mapped[float | None] = mapped_column(Float, nullable=True)
    return_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    nifty_return_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    vs_nifty_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    hit_status: Mapped[str] = mapped_column(String(32), nullable=False)  # TARGET_HIT | SL_HIT | EXPIRED_CLOSE | SKIPPED_NO_FILL | PENDING
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmNewsItem(Base):
    __tablename__ = "adm_news_items"
    __table_args__ = (Index("ix_adm_news_pub", "published_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dedupe_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    headline: Mapped[str] = mapped_column(String(400), nullable=False)
    snippet: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_name: Mapped[str] = mapped_column(String(100), nullable=False)
    source_type: Mapped[str] = mapped_column(String(32), default="rss", nullable=False)  # nse | bse | rss | google_rss
    url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmNewsTag(Base):
    __tablename__ = "adm_news_tags"
    __table_args__ = (Index("ix_adm_news_tags_sym_cat", "symbol", "category"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    news_id: Mapped[int] = mapped_column(Integer, index=True, nullable=False)
    symbol: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    sector: Mapped[str | None] = mapped_column(String(80), nullable=True)
    category: Mapped[str] = mapped_column(String(64), default="General", nullable=False)
    direction: Mapped[str] = mapped_column(String(16), default="unclear", nullable=False)  # up | down | unclear
    strength: Mapped[str] = mapped_column(String(16), default="low", nullable=False)  # low | med | high
    is_regulatory_negative: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    classifier: Mapped[str] = mapped_column(String(32), default="rules", nullable=False)
    one_line: Mapped[str | None] = mapped_column(String(300), nullable=True)


class AdmPatternEvent(Base):
    __tablename__ = "adm_pattern_events"
    __table_args__ = (
        UniqueConstraint("event_date", "symbol", "pattern_name", "timeframe", name="uq_adm_pattern_event"),
        Index("ix_adm_pattern_events_date_sym", "event_date", "symbol"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    event_date: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    symbol: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    timeframe: Mapped[str] = mapped_column(String(16), default="1d", nullable=False)
    pattern_name: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    direction: Mapped[str] = mapped_column(String(16), nullable=False)  # bullish | bearish | neutral
    status: Mapped[str] = mapped_column(String(24), default="confirmed", nullable=False)
    close_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    entry_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    entry_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    stop_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    target: Mapped[float | None] = mapped_column(Float, nullable=True)
    volume_ratio: Mapped[float | None] = mapped_column(Float, nullable=True)
    trend_context: Mapped[str | None] = mapped_column(String(48), nullable=True)
    at_level: Mapped[str | None] = mapped_column(String(48), nullable=True)
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmPatternStat(Base):
    __tablename__ = "adm_pattern_stats"
    __table_args__ = (UniqueConstraint("pattern_name", "filter_key", name="uq_adm_pattern_stat"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    pattern_name: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    filter_key: Mapped[str] = mapped_column(String(40), default="all", nullable=False)  # all | confirmed_vol_trend
    sample_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    up_1d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    up_3d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    up_5d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_1d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_3d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    avg_5d_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class AdmEodSnapshot(Base):
    __tablename__ = "adm_eod_snapshots"
    __table_args__ = (
        UniqueConstraint("trade_date", "symbol", name="uq_adm_eod_date_sym"),
        Index("ix_adm_eod_date_sym", "trade_date", "symbol"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    trade_date: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    symbol: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    company_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    sector: Mapped[str | None] = mapped_column(String(80), nullable=True)
    open_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    high_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    low_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    close_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    change_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    volume: Mapped[float | None] = mapped_column(Float, nullable=True)
    volume_ratio: Mapped[float | None] = mapped_column(Float, nullable=True)
    turnover_cr: Mapped[float | None] = mapped_column(Float, nullable=True)
    high_52w: Mapped[float | None] = mapped_column(Float, nullable=True)
    low_52w: Mapped[float | None] = mapped_column(Float, nullable=True)
    pct_from_52w_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    pct_from_52w_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    return_1y_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    atr14: Mapped[float | None] = mapped_column(Float, nullable=True)
    rsi14: Mapped[float | None] = mapped_column(Float, nullable=True)
    ema20: Mapped[float | None] = mapped_column(Float, nullable=True)
    ema50: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str | None] = mapped_column(String(48), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmJournal(Base):
    __tablename__ = "adm_journal"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    paper_trade_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    pick_id: Mapped[int | None] = mapped_column(Integer, index=True, nullable=True)
    symbol: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    side: Mapped[str] = mapped_column(String(16), nullable=False)
    why_entered: Mapped[str | None] = mapped_column(Text, nullable=True)
    expected: Mapped[str | None] = mapped_column(Text, nullable=True)
    emotion_tag: Mapped[str | None] = mapped_column(String(40), nullable=True)
    screenshot_url: Mapped[str | None] = mapped_column(String(400), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmJournalReview(Base):
    __tablename__ = "adm_journal_reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    journal_id: Mapped[int] = mapped_column(Integer, unique=True, index=True, nullable=False)
    followed_plan: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    mistake_tags: Mapped[list | None] = mapped_column(JSON, nullable=True)
    discipline_score: Mapped[int] = mapped_column(Integer, default=80, nullable=False)
    lesson: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmAlert(Base):
    __tablename__ = "adm_alerts"
    __table_args__ = (Index("ix_adm_alerts_created", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_type: Mapped[str] = mapped_column(String(32), index=True, nullable=False)  # pattern | intraday | option | news | candidate | price
    severity: Mapped[str] = mapped_column(String(16), default="info", nullable=False)  # green | amber | red | info
    symbol: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    payload: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    dedupe_key: Mapped[str | None] = mapped_column(String(120), unique=True, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmAlertRule(Base):
    __tablename__ = "adm_alert_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    symbol: Mapped[str | None] = mapped_column(String(32), index=True, nullable=True)
    rule_type: Mapped[str] = mapped_column(String(32), nullable=False)  # price_above | price_below | pattern | news_type | candidate
    threshold: Mapped[float | None] = mapped_column(Float, nullable=True)
    news_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class AdmJobRun(Base):
    __tablename__ = "adm_job_runs"
    __table_args__ = (Index("ix_adm_job_runs_name_date", "job_name", "trade_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_name: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    trade_date: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)  # running | ok | skipped | failed
    trigger: Mapped[str] = mapped_column(String(24), default="manual", nullable=False)  # cron | scheduler | manual | wakeup
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    summary: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(400), nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AdmSetting(Base):
    __tablename__ = "adm_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value_json: Mapped[dict | list | str | int | float | bool | None] = mapped_column(JSON, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class AdmAuditLog(Base):
    __tablename__ = "adm_audit_log"
    __table_args__ = (Index("ix_adm_audit_log_time", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_email: Mapped[str | None] = mapped_column(String(120), nullable=True)
    action: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    target: Mapped[str | None] = mapped_column(String(140), nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    result: Mapped[str] = mapped_column(String(24), default="ok", nullable=False)
    details: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
