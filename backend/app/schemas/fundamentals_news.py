from typing import Literal
from pydantic import BaseModel, Field

RatingType = Literal["good", "okay", "weak", "not available"]
EventType = Literal[
    "results",
    "order",
    "regulatory",
    "fraud",
    "management",
    "rating",
    "macro",
    "other",
]


class FundamentalMetric(BaseModel):
    key: str
    label: str
    value: float | None = None
    unit: str = ""
    rating: RatingType = "not available"
    meaning: str


class FundamentalsResponse(BaseModel):
    symbol: str
    name: str
    sector: str | None = None
    pe_ratio: float | None = None
    pb_ratio: float | None = None
    roe_pct: float | None = None
    roce_pct: float | None = None
    debt_to_equity: float | None = None
    profit_margin_pct: float | None = None
    revenue_growth_pct: float | None = None
    profit_growth_pct: float | None = None
    dividend_yield_pct: float | None = None
    promoter_holding_pct: float | None = None
    sector_pe_median: float = 25.0
    metrics: list[FundamentalMetric] = Field(default_factory=list)
    coverage_pct: float = 0.0
    as_of: str
    data_available: bool = True


class NewsItem(BaseModel):
    title: str
    source: str
    published_at: str
    url: str
    sentiment: float = Field(ge=-1.0, le=1.0)
    event_type: EventType = "other"
    one_line: str
    move_1d_pct: float | None = None
    move_5d_pct: float | None = None
    move_20d_pct: float | None = None


class NewsResponse(BaseModel):
    symbol: str
    items: list[NewsItem] = Field(default_factory=list)
    recent_14d_sentiment: float | None = None
    has_recent_news: bool = False
    as_of: str
    data_available: bool = True
