from typing import Literal
from pydantic import BaseModel, Field

from app.schemas.backtest import BacktestResponse
from app.schemas.fundamentals_news import FundamentalsResponse, NewsResponse
from app.schemas.stocks import StockHistoryResponse, StockOverviewResponse
from app.schemas.technicals import SupportResistanceLevels, TechnicalsResponse

DISCLAIMER_TEXT = (
    "Educational signal, not investment advice. Naradmuni.ai is not a SEBI-registered advisor. "
    "Markets carry risk. Invest at your own risk."
)

SignalLabel = Literal["Bullish", "Neutral", "Bearish", "Not enough data"]
ConfidenceLevel = Literal["High", "Medium", "Low"]


class ScoreBreakdown(BaseModel):
    technical: int = Field(ge=0, le=40)
    fundamental: int = Field(ge=0, le=30)
    news: int = Field(ge=0, le=20)
    backtest: int = Field(ge=0, le=10)


class PlainExplainers(BaseModel):
    rsi: str
    macd: str
    trend: str


class VerdictOutput(BaseModel):
    label: SignalLabel
    confidence: ConfidenceLevel
    summary: str
    reasons_for: list[str] = Field(min_length=3, max_length=3)
    risks: list[str] = Field(min_length=3, max_length=3)
    invalidation: str
    plain_explainers: PlainExplainers


class StockAnalysisResponse(BaseModel):
    symbol: str
    score: int = Field(ge=0, le=100)
    label: SignalLabel
    confidence: ConfidenceLevel
    summary: str
    reasons_for: list[str]
    risks: list[str]
    invalidation: str
    levels: SupportResistanceLevels
    breakdown: ScoreBreakdown
    plain_explainers: PlainExplainers
    data_coverage_pct: float
    as_of: str
    disclaimer: str = DISCLAIMER_TEXT
    overview: StockOverviewResponse
    history: StockHistoryResponse
    technicals: TechnicalsResponse
    fundamentals: FundamentalsResponse
    news: NewsResponse
    backtest: BacktestResponse


class AskStockRequest(BaseModel):
    question: str = Field(min_length=2, max_length=300)
    simple: bool = False
    lang: Literal["en", "hi", "hinglish"] = "en"


class AskStockResponse(BaseModel):
    symbol: str
    question: str
    answer: str
    provider_used: str
    as_of: str
    disclaimer: str = DISCLAIMER_TEXT


class CompareSharesResponse(BaseModel):
    stock_a: StockAnalysisResponse
    stock_b: StockAnalysisResponse
    stronger_symbol: str | None = None
    summary: str
    highlights: list[str]
    disclaimer: str = DISCLAIMER_TEXT

