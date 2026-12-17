from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout
import math
import threading
from typing import Any

from cachetools import TTLCache
import yfinance as yf

from app.schemas.fundamentals_news import FundamentalMetric, FundamentalsResponse, RatingType
from app.services import market_data
from app.services.symbols import get_symbol_entry

_roce_lock = threading.RLock()
_roce_cache: TTLCache[str, float | None] = TTLCache(maxsize=400, ttl=1800)

# Approximate sector P/E medians for Indian equities (used when comparing valuation)
SECTOR_PE_MEDIANS: dict[str, float] = {
    "information technology": 28.0,
    "technology": 28.0,
    "financial services": 18.0,
    "automobile and auto components": 24.0,
    "fast moving consumer goods": 45.0,
    "healthcare": 32.0,
    "capital goods": 36.0,
    "power": 20.0,
    "oil, gas & consumable fuels": 13.0,
    "metals & mining": 14.0,
    "chemicals": 30.0,
    "telecommunication": 35.0,
    "consumer services": 45.0,
    "construction materials": 26.0,
    "realty": 35.0,
}


def _clean_float(val: Any, digits: int = 2) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def _pct_from_decimal(val: Any) -> float | None:
    f = _clean_float(val, 4)
    if f is None:
        return None
    return round(f * 100.0, 2)


def _get_sector_pe(sector: str | None) -> float:
    if not sector:
        return 25.0
    key = sector.strip().lower()
    for s_key, median in SECTOR_PE_MEDIANS.items():
        if s_key in key or key in s_key:
            return median
    return 25.0


def _compute_roce_sync(fetch_sym: str) -> float | None:
    """Try computing ROCE = EBIT / (Total Assets - Current Liabilities) with cache & 2.5s timeout."""
    with _roce_lock:
        if fetch_sym in _roce_cache:
            return _roce_cache[fetch_sym]

    def _query() -> float | None:
        try:
            ticker = yf.Ticker(fetch_sym)
            fin = ticker.financials
            bs = ticker.balance_sheet
            if fin is None or fin.empty or bs is None or bs.empty:
                return None
            ebit = None
            for row_name in ("EBIT", "Operating Income"):
                if row_name in fin.index:
                    ebit = _clean_float(fin.loc[row_name].iloc[0], 4)
                    if ebit is not None:
                        break
            total_assets = None
            for row_name in ("Total Assets",):
                if row_name in bs.index:
                    total_assets = _clean_float(bs.loc[row_name].iloc[0], 4)
                    break
            curr_liab = None
            for row_name in ("Current Liabilities", "Total Current Liabilities"):
                if row_name in bs.index:
                    curr_liab = _clean_float(bs.loc[row_name].iloc[0], 4)
                    break
            if ebit is not None and total_assets is not None and curr_liab is not None:
                cap_employed = total_assets - curr_liab
                if cap_employed > 0:
                    return round((ebit / cap_employed) * 100.0, 2)
        except Exception:
            return None
        return None

    val: float | None = None
    pool = ThreadPoolExecutor(max_workers=1)
    fut = pool.submit(_query)
    try:
        val = fut.result(timeout=2.5)
    except (FuturesTimeout, Exception):
        val = None
    finally:
        pool.shutdown(wait=False, cancel_futures=True)

    with _roce_lock:
        _roce_cache[fetch_sym] = val
    return val


def _rate_pe(pe: float | None, sector_pe: float) -> tuple[RatingType, str]:
    # Thresholds: P/E <= sector*0.9 good, <= sector*1.3 okay, > sector*1.3 weak
    if pe is None:
        return "not available", "P/E ratio is not available."
    if pe <= 0:
        return "weak", "Company is currently loss-making (negative or zero P/E)."
    if pe <= sector_pe * 0.9:
        return "good", f"P/E ({pe}) is cheaper than sector median (~{sector_pe})."
    if pe <= sector_pe * 1.3:
        return "okay", f"P/E ({pe}) is broadly near sector median (~{sector_pe})."
    return "weak", f"P/E ({pe}) trades at a steep premium to sector median (~{sector_pe})."


def _rate_pb(pb: float | None) -> tuple[RatingType, str]:
    # Thresholds: P/B <= 3 good, <= 7 okay, > 7 weak
    if pb is None:
        return "not available", "Price-to-Book ratio is not available."
    if pb <= 3.0:
        return "good", f"P/B of {pb} suggests reasonable asset valuation."
    if pb <= 7.0:
        return "okay", f"P/B of {pb} is moderate for quality Indian companies."
    return "weak", f"P/B of {pb} is expensive relative to book value."


def _rate_roe(roe: float | None) -> tuple[RatingType, str]:
    # Thresholds: ROE >= 15% good, >= 10% okay, < 10% weak
    if roe is None:
        return "not available", "Return on Equity (ROE) is not available."
    if roe >= 15.0:
        return "good", f"ROE of {roe}% shows strong return on shareholder capital."
    if roe >= 10.0:
        return "okay", f"ROE of {roe}% is decent, though not top-tier."
    return "weak", f"ROE of {roe}% indicates modest capital efficiency."


def _rate_roce(roce: float | None) -> tuple[RatingType, str]:
    # Thresholds: ROCE >= 15% good, >= 10% okay, < 10% weak
    if roce is None:
        return "not available", "ROCE is not available."
    if roce >= 15.0:
        return "good", f"ROCE of {roce}% shows healthy returns on total capital."
    if roce >= 10.0:
        return "okay", f"ROCE of {roce}% is moderate."
    return "weak", f"ROCE of {roce}% is low relative to capital employed."


def _rate_de(de: float | None) -> tuple[RatingType, str]:
    # Thresholds: Debt/Equity < 0.5 good, <= 1.0 okay, > 1.0 weak
    if de is None:
        return "not available", "Debt-to-Equity ratio is not available."
    if de < 0.5:
        return "good", f"Low Debt/Equity ({de}) keeps balance sheet risk controlled."
    if de <= 1.0:
        return "okay", f"Debt/Equity ({de}) is manageable."
    return "weak", f"High Debt/Equity ({de}) increases interest burden risk."


def _rate_margin(margin: float | None) -> tuple[RatingType, str]:
    # Thresholds: Net margin >= 12% good, >= 5% okay, < 5% weak
    if margin is None:
        return "not available", "Net profit margin is not available."
    if margin >= 12.0:
        return "good", f"Net margin of {margin}% shows healthy pricing power."
    if margin >= 5.0:
        return "okay", f"Net margin of {margin}% is positive and steady."
    return "weak", f"Net margin of {margin}% leaves a thin cushion against cost spikes."


def _rate_growth(val: float | None, name: str) -> tuple[RatingType, str]:
    # Thresholds: Growth >= 12% good, >= 4% okay, < 4% weak
    if val is None:
        return "not available", f"{name} is not available."
    if val >= 12.0:
        return "good", f"{name} of {val}% shows solid expansion."
    if val >= 4.0:
        return "okay", f"{name} of {val}% is moderate."
    return "weak", f"{name} of {val}% is sluggish or declining."


def _rate_dividend(div: float | None) -> tuple[RatingType, str]:
    # Thresholds: Yield >= 1.5% good, >= 0.5% okay, < 0.5% weak
    if div is None:
        return "not available", "Dividend yield is not available."
    if div >= 1.5:
        return "good", f"Dividend yield of {div}% provides steady cash return."
    if div >= 0.5:
        return "okay", f"Dividend yield of {div}% is modest."
    return "okay", f"Low dividend yield ({div}%); company retains earnings for growth."


def _rate_promoter(promoter: float | None) -> tuple[RatingType, str]:
    # Thresholds: Promoter/insider holding >= 40% good, >= 20% okay, < 20% weak
    if promoter is None:
        return "not available", "Promoter holding is not available."
    if promoter >= 40.0:
        return "good", f"Insider/promoter holding around {promoter}% aligns management interest."
    if promoter >= 20.0:
        return "okay", f"Insider/promoter holding around {promoter}% is moderate."
    return "weak", f"Insider/promoter holding around {promoter}% is low (widely held)."


async def get_fundamentals(symbol: str) -> FundamentalsResponse:
    fetch_sym = market_data.resolve_fetch_symbol(symbol)
    entry = get_symbol_entry(fetch_sym)
    (info, as_of), roce = await asyncio.gather(
        market_data.get_info(fetch_sym),
        asyncio.to_thread(_compute_roce_sync, fetch_sym),
    )

    sector = (entry.sector if entry else None) or info.get("sector")
    sector_pe = _get_sector_pe(sector)

    pe = _clean_float(info.get("trailingPE") or info.get("forwardPE"))
    pb = _clean_float(info.get("priceToBook"))
    roe = _pct_from_decimal(info.get("returnOnEquity"))
    # yfinance reports debtToEquity as percentage (e.g. 12.5 => 0.125 ratio)
    de_raw = _clean_float(info.get("debtToEquity"))
    de = round(de_raw / 100.0, 2) if de_raw is not None else None
    margin = _pct_from_decimal(info.get("profitMargins"))
    rev_growth = _pct_from_decimal(info.get("revenueGrowth"))
    profit_growth = _pct_from_decimal(info.get("earningsGrowth") or info.get("earningsQuarterlyGrowth"))

    div_yield = _pct_from_decimal(info.get("trailingAnnualDividendYield"))
    if div_yield is None:
        raw_div = _clean_float(info.get("dividendYield"))
        if raw_div is not None:
            div_yield = raw_div if raw_div >= 0.25 else round(raw_div * 100.0, 2)

    promoter = _pct_from_decimal(info.get("heldPercentInsiders"))

    metric_specs: list[tuple[str, str, float | None, str, tuple[RatingType, str]]] = [
        ("pe_ratio", "P/E Ratio", pe, "x", _rate_pe(pe, sector_pe)),
        ("pb_ratio", "P/B Ratio", pb, "x", _rate_pb(pb)),
        ("roe_pct", "ROE", roe, "%", _rate_roe(roe)),
        ("roce_pct", "ROCE", roce, "%", _rate_roce(roce)),
        ("debt_to_equity", "Debt / Equity", de, "x", _rate_de(de)),
        ("profit_margin_pct", "Net Margin", margin, "%", _rate_margin(margin)),
        ("revenue_growth_pct", "Revenue Growth", rev_growth, "%", _rate_growth(rev_growth, "Revenue growth")),
        ("profit_growth_pct", "Profit Growth", profit_growth, "%", _rate_growth(profit_growth, "Profit growth")),
        ("dividend_yield_pct", "Dividend Yield", div_yield, "%", _rate_dividend(div_yield)),
        ("promoter_holding_pct", "Promoter / Insider", promoter, "%", _rate_promoter(promoter)),
    ]

    metrics: list[FundamentalMetric] = []
    available_count = 0
    for key, label, val, unit, (rating, meaning) in metric_specs:
        if val is not None:
            available_count += 1
        metrics.append(
            FundamentalMetric(
                key=key,
                label=label,
                value=val,
                unit=unit,
                rating=rating,
                meaning=meaning,
            )
        )

    coverage_pct = round((available_count / len(metric_specs)) * 100.0, 1)
    return FundamentalsResponse(
        symbol=fetch_sym,
        name=(entry.name if entry else info.get("longName") or info.get("shortName") or fetch_sym),
        sector=sector,
        pe_ratio=pe,
        pb_ratio=pb,
        roe_pct=roe,
        roce_pct=roce,
        debt_to_equity=de,
        profit_margin_pct=margin,
        revenue_growth_pct=rev_growth,
        profit_growth_pct=profit_growth,
        dividend_yield_pct=div_yield,
        promoter_holding_pct=promoter,
        sector_pe_median=sector_pe,
        metrics=metrics,
        coverage_pct=coverage_pct,
        as_of=as_of,
        data_available=available_count > 0,
    )
