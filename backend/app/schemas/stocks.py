from enum import Enum
import re
from typing import Literal
from pydantic import BaseModel, Field, field_validator

SYMBOL_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,20}$")
INDEX_OUTPUT_PATTERN = re.compile(r"^[A-Z0-9&\-\.\^=_]{1,25}$")


def validate_symbol_str(value: str) -> str:
    from app.services.symbols import normalize_universal_symbol

    cleaned = value.strip().upper()
    if not SYMBOL_PATTERN.match(cleaned):
        raise ValueError("Invalid symbol format.")
    return normalize_universal_symbol(cleaned)


def validate_history_symbol_str(value: str) -> str:
    cleaned = value.strip().upper()
    if not INDEX_OUTPUT_PATTERN.match(cleaned):
        raise ValueError("Invalid symbol format.")
    if cleaned.startswith("^") or cleaned.startswith("NIFTY_") or cleaned.endswith(("=F", "=X", "-USD")):
        return cleaned
    return validate_symbol_str(cleaned)


class PeriodEnum(str, Enum):
    D1 = "1D"
    W1 = "1W"
    M1 = "1M"
    M6 = "6M"
    Y1 = "1Y"
    Y5 = "5Y"


class IntervalEnum(str, Enum):
    M1 = "1m"
    M2 = "2m"
    M3 = "3m"
    M5 = "5m"
    M7 = "7m"
    M10 = "10m"
    M14 = "14m"
    M15 = "15m"
    M30 = "30m"
    H1 = "1h"
    D1 = "1d"
    WK1 = "1wk"
    MO1 = "1mo"


class StockSearchItem(BaseModel):
    symbol: str
    name: str
    sector: str
    match_score: float = Field(ge=0.0, le=100.0)


class StockSearchResponse(BaseModel):
    query: str
    results: list[StockSearchItem]
    clarify: bool = False
    candidates: list[StockSearchItem] = Field(default_factory=list)


class StockOverviewResponse(BaseModel):
    symbol: str
    name: str
    sector: str | None = None
    price: float | None = None
    change: float | None = None
    change_pct: float | None = None
    prev_close: float | None = None
    open: float | None = None
    day_high: float | None = None
    day_low: float | None = None
    volume: int | None = None
    market_cap: float | None = None
    week52_high: float | None = None
    week52_low: float | None = None
    currency: str = "INR"
    exchange: str = "NSE"
    as_of: str
    is_delayed: bool = True
    data_quality: Literal["fresh", "delayed", "partial", "stale"] = "delayed"
    nse_cross_price: float | None = None
    data_mismatch_warning: str | None = None
    skipped_bad_bars: int = 0
    data_available: bool = True


class OHLCVBar(BaseModel):
    time: str
    open: float
    high: float
    low: float
    close: float
    volume: int


class StockHistoryResponse(BaseModel):
    symbol: str
    period: PeriodEnum
    interval: IntervalEnum
    bars: list[OHLCVBar]
    as_of: str
    data_available: bool = True

    @field_validator("symbol")
    @classmethod
    def _check_symbol(cls, v: str) -> str:
        return validate_history_symbol_str(v)
