from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.analysis import DISCLAIMER_TEXT


class MarketStatusResponse(BaseModel):
    is_open: bool
    status_label: Literal["Market Open", "Market Closed", "NSE Holiday"]
    reason: str
    ist_now: str
    next_open_ist: str
    last_snapshot_at: str | None = None
    universe_size: int = 0


class ScannerItem(BaseModel):
    symbol: str
    name: str
    sector: str
    price: float
    change_pct: float
    volume: int
    volume_ratio: float
    pct_from_52w_high: float
    pct_from_52w_low: float
    quick_score: int = Field(ge=0, le=100)
    signal_label: Literal["Bullish", "Neutral", "Bearish"]
    one_line_reason: str
    sparkline: list[float] = Field(default_factory=list)
    breakout_level: float | None = None
    breakdown_level: float | None = None


class ScannerListResponse(BaseModel):
    list_name: str
    market_open: bool
    status_label: str
    last_updated: str
    items: list[ScannerItem] = Field(default_factory=list)
    disclaimer: str = DISCLAIMER_TEXT
