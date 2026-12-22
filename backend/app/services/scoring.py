from __future__ import annotations

from dataclasses import dataclass

from app.schemas.analysis import ConfidenceLevel, ScoreBreakdown, SignalLabel
from app.schemas.backtest import BacktestResponse
from app.schemas.fundamentals_news import FundamentalsResponse, NewsResponse
from app.schemas.stocks import StockOverviewResponse
from app.schemas.technicals import TechnicalsResponse


@dataclass
class ComputedScore:
    score: int
    label: SignalLabel
    confidence: ConfidenceLevel
    breakdown: ScoreBreakdown
    data_coverage_pct: float
    bullish_factors: list[str]
    risk_factors: list[str]
    invalidation: str


def _clamp(val: float, lo: int, hi: int) -> int:
    return int(max(lo, min(hi, round(val))))


def compute_score(
    overview: StockOverviewResponse,
    technicals: TechnicalsResponse,
    fundamentals: FundamentalsResponse,
    news: NewsResponse,
    backtests: list[BacktestResponse],
) -> ComputedScore:
    """Compute 0-100 signal score following brain.md Section 2."""
    bullish_factors: list[str] = []
    risk_factors: list[str] = []

    available_inputs = 0
    total_inputs = 18

    # ---- 1. TECHNICAL (40 pts) ----
    lat = technicals.latest
    tech_checks = [
        lat.close,
        lat.sma20,
        lat.sma50,
        lat.sma200,
        lat.rsi14,
        lat.macd,
        lat.bb_mid,
        lat.volume_ratio,
    ]
    available_inputs += sum(1 for x in tech_checks if x is not None)

    trend_pts = 0
    if lat.close is not None:
        if lat.sma20 is not None and lat.close > lat.sma20:
            trend_pts += 3
        if lat.sma50 is not None and lat.close > lat.sma50:
            trend_pts += 3
        if lat.sma200 is not None and lat.close > lat.sma200:
            trend_pts += 3
        if lat.sma50 is not None and lat.sma200 is not None and lat.sma50 > lat.sma200:
            trend_pts += 3
    trend_pts = _clamp(trend_pts, 0, 12)
    if trend_pts >= 9:
        bullish_factors.append("Price is trading above key moving averages in an uptrend.")
    elif trend_pts <= 3 and lat.close is not None:
        risk_factors.append("Price remains below key moving averages, keeping the trend weak.")

    mom_pts = 0
    if lat.rsi14 is not None:
        if 45.0 <= lat.rsi14 <= 65.0:
            mom_pts += 5
            bullish_factors.append(f"RSI is in a healthy zone at {lat.rsi14}.")
        elif 30.0 <= lat.rsi14 < 45.0 and lat.rsi14_prev is not None and lat.rsi14 > lat.rsi14_prev:
            mom_pts += 3
        elif lat.rsi14 > 75.0:
            mom_pts -= 3
            risk_factors.append(f"RSI is overheated at {lat.rsi14}, raising short-term pullback risk.")
        elif lat.rsi14 < 35.0:
            risk_factors.append(f"RSI is weak at {lat.rsi14}, showing heavy recent selling pressure.")

    if lat.macd is not None and lat.macd_signal is not None and lat.macd > lat.macd_signal:
        mom_pts += 3
        if lat.macd_hist is not None and lat.macd_hist_prev is not None and lat.macd_hist > lat.macd_hist_prev:
            mom_pts += 2
    mom_pts = _clamp(mom_pts, 0, 10)

    vol_pos_pts = 0
    if lat.close is not None and lat.bb_mid is not None and lat.bb_upper is not None:
        if lat.bb_mid <= lat.close <= lat.bb_upper:
            vol_pos_pts += 3
    if lat.pct_from_52w_high is not None:
        near_high_low_vol = (
            lat.pct_from_52w_high >= -3.0
            and (lat.volume_ratio is None or lat.volume_ratio <= 1.2)
        )
        if not near_high_low_vol:
            vol_pos_pts += 3
        else:
            risk_factors.append("Share is near its 52-week high without strong volume confirmation.")
    vol_pos_pts = _clamp(vol_pos_pts, 0, 6)

    vol_pts = 0
    up_day = overview.change is not None and overview.change > 0
    if lat.volume_ratio is not None and lat.volume_ratio > 1.2 and up_day:
        vol_pts += 3
        bullish_factors.append(f"Upward move is backed by {lat.volume_ratio}x average volume.")
    if lat.obv_rising_20d:
        vol_pts += 3
    vol_pts = _clamp(vol_pts, 0, 6)

    pat_pts = 0
    if technicals.series:
        recent_dates = {pt.time for pt in technicals.series[-5:]}
        recent_patterns = [p for p in technicals.patterns if p.date in recent_dates]
        near_support = bool(
            lat.close is not None
            and technicals.levels.support
            and abs(lat.close - technicals.levels.support[0]) / lat.close <= 0.03
        )
        near_resistance = bool(
            lat.close is not None
            and technicals.levels.resistance
            and abs(technicals.levels.resistance[0] - lat.close) / lat.close <= 0.03
        )
        for p in recent_patterns:
            if p.direction == "bullish":
                pat_pts += 6 if near_support else 3
            elif p.direction == "bearish":
                pat_pts -= 6 if near_resistance else 3
    pat_pts = _clamp(pat_pts, 0, 6)

    tech_score = _clamp(trend_pts + mom_pts + vol_pos_pts + vol_pts + pat_pts, 0, 40)

    # ---- 2. FUNDAMENTAL (30 pts) ----
    fund_checks = [
        fundamentals.pe_ratio,
        fundamentals.roe_pct,
        fundamentals.profit_margin_pct,
        fundamentals.revenue_growth_pct,
        fundamentals.profit_growth_pct,
        fundamentals.debt_to_equity,
        fundamentals.promoter_holding_pct,
        fundamentals.pb_ratio,
    ]
    available_inputs += sum(1 for x in fund_checks if x is not None)

    val_pts = 0
    pe = fundamentals.pe_ratio
    sec_pe = fundamentals.sector_pe_median
    if pe is not None and pe > 0:
        if pe <= sec_pe * 0.9:
            val_pts = 8
            bullish_factors.append(f"Valuation looks reasonable with P/E ({pe}) below sector median (~{sec_pe}).")
        elif pe <= sec_pe * 1.3:
            val_pts = 5
        else:
            val_pts = 1
            risk_factors.append(f"Valuation is rich with P/E ({pe}) above sector median (~{sec_pe}).")
    elif pe is not None and pe <= 0:
        risk_factors.append("Negative earnings leave P/E valuation weak.")

    prof_pts = 0
    if fundamentals.roe_pct is not None:
        if fundamentals.roe_pct > 15.0:
            prof_pts += 4
            bullish_factors.append(f"Return on Equity is strong at {fundamentals.roe_pct}%.")
        elif fundamentals.roe_pct < 8.0:
            risk_factors.append(f"ROE is low at {fundamentals.roe_pct}%, showing modest profitability.")
    if fundamentals.profit_margin_pct is not None and fundamentals.profit_margin_pct > 5.0:
        prof_pts += 4

    growth_pts = 0
    if fundamentals.revenue_growth_pct is not None and fundamentals.revenue_growth_pct > 10.0:
        growth_pts += 4
    if fundamentals.profit_growth_pct is not None:
        if fundamentals.profit_growth_pct > 10.0:
            growth_pts += 4
            bullish_factors.append(f"Profit growth is healthy at {fundamentals.profit_growth_pct}%.")
        elif fundamentals.profit_growth_pct < 0:
            risk_factors.append(f"Recent profit growth dipped ({fundamentals.profit_growth_pct}%).")

    health_pts = 0
    if fundamentals.debt_to_equity is not None:
        if fundamentals.debt_to_equity < 1.0:
            health_pts += 3
        else:
            risk_factors.append(f"Debt-to-equity ({fundamentals.debt_to_equity}) is elevated.")
    if fundamentals.promoter_holding_pct is not None and fundamentals.promoter_holding_pct >= 35.0:
        health_pts += 3

    fund_score = _clamp(val_pts + prof_pts + growth_pts + health_pts, 0, 30)

    # ---- 3. NEWS (20 pts) ----
    if news.data_available:
        available_inputs += 1
    if not news.has_recent_news or news.recent_14d_sentiment is None:
        news_score = 10
    else:
        raw_news = 10.0 + 10.0 * float(news.recent_14d_sentiment)
        for item in news.items[:8]:
            if item.event_type == "order" and item.sentiment > 0:
                raw_news += 2.0
            elif item.event_type == "results" and item.sentiment > 0.2:
                raw_news += 2.0
            elif item.event_type == "fraud":
                raw_news -= 6.0
                risk_factors.append("Recent headline flags a serious regulatory or fraud concern.")
            elif item.event_type == "rating" and item.sentiment > 0.15:
                raw_news += 2.0
            elif item.event_type == "rating" and item.sentiment < -0.15:
                raw_news -= 2.0
        news_score = _clamp(raw_news, 0, 20)
        if news_score >= 14:
            bullish_factors.append("Recent 14-day news sentiment has been positive.")
        elif news_score <= 6:
            risk_factors.append("Recent news flow carries negative sentiment.")

    # ---- 4. BACKTEST EDGE (10 pts) ----
    valid_bts = [bt for bt in backtests if bt.data_available]
    if valid_bts:
        available_inputs += 1
    beat_count = sum(
        1
        for bt in valid_bts
        if bt.test_period.beats_buy_hold and bt.test_period.max_drawdown_pct < 35.0
    )
    bt_score = {0: 2, 1: 4, 2: 6, 3: 8, 4: 10}.get(beat_count, 2)
    if beat_count >= 3:
        bullish_factors.append(f"{beat_count} of 4 backtest strategies beat buy-and-hold in test period.")
    elif beat_count == 0 and valid_bts:
        risk_factors.append("None of the 4 tested strategies beat buy-and-hold in the recent test period.")

    # Non-equity assets (Crypto, Commodities, Forex, Indices) do not have company fundamentals.
    # Evaluate them honestly on Technical (40) + News (20) + Backtest (10), scaled to 0-100 without inventing ratios.
    sym_u = str(overview.symbol or "").upper()
    is_non_equity = sym_u.startswith("^") or sym_u.endswith(("-USD", "=F", "=X")) or sym_u == "NIFTY_FIN_SERVICE.NS"

    if is_non_equity:
        non_eq_total = 10  # 8 technical + 1 news + 1 backtest
        non_eq_avail = sum(1 for x in tech_checks if x is not None) + (1 if news.data_available else 0) + (1 if valid_bts else 0)
        raw_70 = tech_score + news_score + bt_score
        total_score = 0 if non_eq_avail == 0 else _clamp((raw_70 / 70.0) * 100.0, 0, 100)
        coverage_pct = round((non_eq_avail / non_eq_total) * 100.0, 1)
    else:
        total_score = 0 if available_inputs == 0 else _clamp(tech_score + fund_score + news_score + bt_score, 0, 100)
        coverage_pct = round((available_inputs / total_inputs) * 100.0, 1)

    if coverage_pct < 60.0:
        label: SignalLabel = "Not enough data"
        confidence: ConfidenceLevel = "Low"
    else:
        if total_score >= 65:
            label = "Bullish"
        elif total_score >= 40:
            label = "Neutral"
        else:
            label = "Bearish"

        tech_bull = tech_score >= 24
        if is_non_equity:
            agree = (news_score >= 11) == tech_bull
        else:
            fund_bull = fund_score >= 18
            agree = (tech_bull == fund_bull)
        if coverage_pct >= 90.0 and agree:
            confidence = "High"
        elif coverage_pct >= 75.0:
            confidence = "Medium"
        else:
            confidence = "Low"

    if technicals.levels.support:
        sup = technicals.levels.support[0]
        invalidation = f"A daily close below support at {sup} breaks this setup."
    elif lat.sma50 is not None:
        invalidation = f"A sustained move below the 50-day SMA ({lat.sma50}) weakens this view."
    else:
        invalidation = "Inadequate support history to set a price invalidation level."

    return ComputedScore(
        score=total_score,
        label=label,
        confidence=confidence,
        breakdown=ScoreBreakdown(
            technical=tech_score,
            fundamental=fund_score,
            news=news_score,
            backtest=bt_score,
        ),
        data_coverage_pct=coverage_pct,
        bullish_factors=bullish_factors,
        risk_factors=risk_factors,
        invalidation=invalidation,
    )
