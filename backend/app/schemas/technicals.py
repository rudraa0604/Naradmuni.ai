from typing import Literal
from pydantic import BaseModel, Field


class IndicatorSeriesPoint(BaseModel):
    time: str
    sma20: float | None = None
    sma50: float | None = None
    sma200: float | None = None
    ema20: float | None = None
    ema50: float | None = None
    ema200: float | None = None
    rsi14: float | None = None
    macd: float | None = None
    macd_signal: float | None = None
    macd_hist: float | None = None
    bb_upper: float | None = None
    bb_mid: float | None = None
    bb_lower: float | None = None


class LatestIndicators(BaseModel):
    close: float | None = None
    sma20: float | None = None
    sma50: float | None = None
    sma200: float | None = None
    ema20: float | None = None
    ema50: float | None = None
    ema200: float | None = None
    rsi14: float | None = None
    rsi14_prev: float | None = None
    macd: float | None = None
    macd_signal: float | None = None
    macd_hist: float | None = None
    macd_hist_prev: float | None = None
    bb_upper: float | None = None
    bb_mid: float | None = None
    bb_lower: float | None = None
    atr14: float | None = None
    obv: float | None = None
    obv_rising_20d: bool | None = None
    volume: int | None = None
    volume_avg_20d: float | None = None
    volume_ratio: float | None = None
    week52_high: float | None = None
    week52_low: float | None = None
    pct_from_52w_high: float | None = None
    pct_from_52w_low: float | None = None
    trend_state: Literal["Uptrend", "Downtrend", "Sideways", "Insufficient data"] = "Insufficient data"


class CandlePattern(BaseModel):
    date: str
    pattern: str
    direction: Literal["bullish", "bearish", "neutral"]
    meaning: str


class SupportResistanceLevels(BaseModel):
    support: list[float] = Field(default_factory=list)
    resistance: list[float] = Field(default_factory=list)


class PlainTechnicalNotes(BaseModel):
    rsi: str
    macd: str
    trend: str
    bollinger: str
    volume: str


class TechnicalsResponse(BaseModel):
    symbol: str
    latest: LatestIndicators
    series: list[IndicatorSeriesPoint]
    patterns: list[CandlePattern]
    levels: SupportResistanceLevels
    notes: PlainTechnicalNotes
    as_of: str
    data_available: bool = True
