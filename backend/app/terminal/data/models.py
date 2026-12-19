from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

DataState = Literal["LIVE", "DELAYED", "HISTORICAL", "UNAVAILABLE"]
MarketType = Literal["IN", "GLOBAL", "CRYPTO"]
AssetClass = Literal["equity", "index", "crypto", "forex", "commodity"]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class TerminalCandle(BaseModel):
    symbol: str
    exchange: str
    asset_class: AssetClass
    timeframe: str
    timestamp: str  # ISO-8601 UTC
    open: float
    high: float
    low: float
    close: float
    volume: float
    currency: str
    source: str
    data_state: DataState
    delay_seconds: int = 0
    as_of: str


class QualityReport(BaseModel):
    total_candles: int = 0
    duplicates_found: int = 0
    gaps_found: int = 0
    invalid_ohlc_found: int = 0
    outliers_found: int = 0
    is_stale: bool = False
    stale_age_seconds: int | None = None
    market_session: str = "unknown"
    issues: list[str] = Field(default_factory=list)


class TerminalCandlesResponse(BaseModel):
    symbol: str
    market: MarketType
    timeframe: str
    range: str
    currency: str
    source: str
    data_state: DataState
    delay_seconds: int = 0
    as_of: str
    cached: bool = False
    cache_age_seconds: int | None = None
    switched_from: str | None = None
    candles: list[TerminalCandle] = Field(default_factory=list)
    quality: QualityReport = Field(default_factory=QualityReport)
    disclaimer: str = (
        "Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. "
        "Markets carry risk. Invest at your own risk."
    )


class TerminalQuoteResponse(BaseModel):
    symbol: str
    market: MarketType
    exchange: str
    asset_class: AssetClass
    price: float | None = None
    previous_close: float | None = None
    change: float | None = None
    change_pct: float | None = None
    volume: float | None = None
    currency: str
    source: str
    data_state: DataState
    delay_seconds: int = 0
    as_of: str
    cached: bool = False
    cache_age_seconds: int | None = None
    switched_from: str | None = None
    disclaimer: str = (
        "Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. "
        "Markets carry risk. Invest at your own risk."
    )


class ProviderHealth(BaseModel):
    name: str
    status: Literal["up", "down", "limited", "skipped", "disabled"]
    reason: str | None = None
    supported_markets: list[MarketType] = Field(default_factory=list)
    requires_key: bool = False
    fragile: bool = False
    latency_ms: int | None = None
    checked_at: str = Field(default_factory=utc_now_iso)
    rate_limit: dict[str, Any] = Field(default_factory=dict)
