from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.analysis import DISCLAIMER_TEXT
from app.schemas.fundamentals_news import NewsItem
from app.schemas.stocks import PeriodEnum, StockHistoryResponse, StockOverviewResponse
from app.schemas.technicals import CandlePattern, TechnicalsResponse


class OptionInstrument(BaseModel):
    symbol: str
    name: str
    category: Literal["index", "fno_stock"]
    sector: str = "F&O"
    strike_step: int = 50


class GlobalCueItem(BaseModel):
    symbol: str
    name: str
    price: float | None = None
    change_pct: float | None = None


class OptionStrikeRow(BaseModel):
    strike: float
    is_atm: bool = False
    call_oi: int | None = None
    put_oi: int | None = None
    call_iv: float | None = None
    put_iv: float | None = None
    call_ltp: float | None = None
    put_ltp: float | None = None
    call_delta: float | None = None
    put_delta: float | None = None


class OptionChainSummary(BaseModel):
    symbol: str
    expiry: str | None = None
    spot_price: float | None = None
    pcr: float | None = None
    max_pain: float | None = None
    call_resistance_strikes: list[float] = Field(default_factory=list)
    put_support_strikes: list[float] = Field(default_factory=list)
    strikes: list[OptionStrikeRow] = Field(default_factory=list)
    source_mode: Literal["nse_live", "theoretical_model"] = "theoretical_model"
    note: str = ""
    as_of: str


class PreMarketOutlook(BaseModel):
    expected_open_bias: Literal["Gap Up Bias", "Flat / Balanced Open", "Gap Down Bias"]
    expected_open_pct_est: float
    expected_open_level: float | None = None
    projected_day_low: float | None = None
    projected_day_high: float | None = None
    adr_points: float | None = None
    vix_level: float | None = None
    global_cues: list[GlobalCueItem] = Field(default_factory=list)
    overnight_news: list[NewsItem] = Field(default_factory=list)
    narrative: str


class IntradaySetupHint(BaseModel):
    bias: Literal["Bullish", "Neutral", "Bearish"]
    zone_label: str
    confidence: Literal["High", "Medium", "Low"]
    score: int = Field(ge=0, le=100)
    vwap: float | None = None
    pivot: float | None = None
    r1: float | None = None
    r2: float | None = None
    s1: float | None = None
    s2: float | None = None
    intraday_patterns: list[CandlePattern] = Field(default_factory=list)
    daily_patterns: list[CandlePattern] = Field(default_factory=list)
    trigger_reasons: list[str] = Field(default_factory=list)
    key_risks: list[str] = Field(default_factory=list)
    invalidation: str
    ai_commentary: str
    provider_used: str = "rules"


class OptionsUniverseResponse(BaseModel):
    indices: list[OptionInstrument]
    fno_stocks: list[OptionInstrument]


class OptionsAnalysisResponse(BaseModel):
    instrument: OptionInstrument
    period: PeriodEnum
    overview: StockOverviewResponse
    history: StockHistoryResponse
    technicals: TechnicalsResponse
    pre_market: PreMarketOutlook
    option_chain: OptionChainSummary
    live_setup: IntradaySetupHint
    as_of: str
    disclaimer: str = DISCLAIMER_TEXT
