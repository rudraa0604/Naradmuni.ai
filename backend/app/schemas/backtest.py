from enum import Enum
from pydantic import BaseModel, Field


class StrategyEnum(str, Enum):
    SMA_CROSSOVER = "sma_crossover"
    RSI_MEAN_REVERSION = "rsi_mean_reversion"
    MACD_CROSS = "macd_cross"
    BOLLINGER_BREAKOUT = "bollinger_breakout"


class PeriodStats(BaseModel):
    label: str
    start_date: str
    end_date: str
    total_return_pct: float
    cagr_pct: float | None = None
    buy_hold_return_pct: float
    win_rate_pct: float | None = None
    num_trades: int
    max_drawdown_pct: float
    sharpe_ratio: float | None = None
    beats_buy_hold: bool


class EquityCurvePoint(BaseModel):
    date: str
    strategy: float
    buy_hold: float


class TradeRecord(BaseModel):
    entry_date: str
    exit_date: str | None = None
    entry_price: float
    exit_price: float | None = None
    return_pct: float
    status: str = "Closed"


class YearlyReturn(BaseModel):
    year: int
    return_pct: float


class DrawdownPeriod(BaseModel):
    peak_date: str
    trough_date: str
    drawdown_pct: float


class GrowthHistory(BaseModel):
    yearly_returns: list[YearlyReturn] = Field(default_factory=list)
    best_year: YearlyReturn | None = None
    worst_year: YearlyReturn | None = None
    max_drawdown_pct: float = 0.0
    worst_drawdown_period: DrawdownPeriod | None = None


class BacktestResponse(BaseModel):
    symbol: str
    strategy: StrategyEnum
    strategy_label: str
    fees_pct: float = 0.1
    full_period: PeriodStats
    train_period: PeriodStats
    test_period: PeriodStats
    equity_curve: list[EquityCurvePoint] = Field(default_factory=list)
    recent_trades: list[TradeRecord] = Field(default_factory=list)
    growth_history: GrowthHistory
    warning: str = "Past performance does not predict future results. Includes 0.1% fee per side."
    as_of: str
    data_available: bool = True
