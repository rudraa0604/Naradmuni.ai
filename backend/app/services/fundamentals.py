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
_stmt_cache: TTLCache[str, dict[str, float | bool | None]] = TTLCache(maxsize=400, ttl=1800)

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


def _is_index_symbol(fetch_sym: str) -> bool:
    return (
        fetch_sym.startswith("^")
        or fetch_sym in market_data.INDEX_FRIENDLY_NAMES
        or fetch_sym.endswith(("-USD", "=F", "=X"))
    )


def _row_latest(df: Any, names: tuple[str, ...]) -> float | None:
    if df is None or getattr(df, "empty", True):
        return None
    for row_name in names:
        if row_name in df.index:
            s = df.loc[row_name].dropna()
            if not s.empty:
                val = _clean_float(s.iloc[0], 4)
                if val is not None:
                    return val
    return None


def _row_yoy_growth_pct(df: Any, names: tuple[str, ...]) -> float | None:
    if df is None or getattr(df, "empty", True):
        return None
    for row_name in names:
        if row_name in df.index:
            s = df.loc[row_name].dropna()
            if len(s) >= 2:
                curr = _clean_float(s.iloc[0], 4)
                prev = _clean_float(s.iloc[1], 4)
                if curr is not None and prev is not None and prev > 0:
                    return round(((curr - prev) / prev) * 100.0, 2)
    return None


def _fetch_statement_fallbacks_sync(fetch_sym: str) -> dict[str, float | bool | None]:
    """Fetch financial statement metrics (ROCE + real fallbacks for P/E, P/B, ROE, D/E, Margin, Growth).

    - Skips indices (^NSEI, ^NSEBANK, ^BSESN, etc.) which have no financial statements.
    - Uses 7.0s timeout so parallel Yahoo calls don't drop ROCE.
    - Never poison-caches failures/timeouts.
    """
    if _is_index_symbol(fetch_sym):
        return {"is_index": True}

    with _roce_lock:
        if fetch_sym in _stmt_cache:
            return dict(_stmt_cache[fetch_sym])

    def _query() -> dict[str, float | bool | None] | None:
        ticker = yf.Ticker(fetch_sym)
        fin = ticker.financials
        bs = ticker.balance_sheet
        if (fin is None or fin.empty) and (bs is None or bs.empty):
            return None

        ebit = _row_latest(fin, ("EBIT", "Operating Income"))
        net_income = _row_latest(fin, ("Net Income", "Net Income Common Stockholders"))
        revenue = _row_latest(fin, ("Total Revenue", "Operating Revenue"))
        basic_eps = _row_latest(fin, ("Basic EPS", "Diluted EPS"))

        total_assets = _row_latest(bs, ("Total Assets",))
        curr_liab = _row_latest(bs, ("Current Liabilities", "Total Current Liabilities"))
        total_debt = _row_latest(bs, ("Total Debt",))
        equity = _row_latest(bs, ("Stockholders Equity", "Total Equity Gross Minority Interest"))
        shares = _row_latest(bs, ("Ordinary Shares Number", "Share Issued"))

        # ROCE = EBIT / (Total Assets - Current Liabilities) for non-financial firms.
        # Banks/NBFCs omit Current Liabilities and record deposit interest inside Interest Expense.
        roce: float | None = None
        roce_bank_na = False
        if ebit is not None and total_assets is not None and curr_liab is not None:
            cap_employed = total_assets - curr_liab
            if cap_employed > 0:
                roce = round((ebit / cap_employed) * 100.0, 2)
        elif ebit is None and curr_liab is None and total_assets is not None:
            roce_bank_na = True

        roe_fb: float | None = None
        if net_income is not None and equity is not None and equity > 0:
            roe_fb = round((net_income / equity) * 100.0, 2)

        de_fb: float | None = None
        if total_debt is not None and equity is not None and equity > 0:
            de_fb = round(total_debt / equity, 2)

        margin_fb: float | None = None
        if net_income is not None and revenue is not None and revenue > 0:
            margin_fb = round((net_income / revenue) * 100.0, 2)

        eps_fb: float | None = basic_eps
        if eps_fb is None and net_income is not None and shares is not None and shares > 0:
            eps_fb = net_income / shares

        bvps_fb: float | None = None
        if equity is not None and shares is not None and shares > 0:
            bvps_fb = equity / shares

        return {
            "ok": True,
            "roce": roce,
            "roce_bank_na": roce_bank_na,
            "roe_fb": roe_fb,
            "de_fb": de_fb,
            "margin_fb": margin_fb,
            "rev_growth_fb": _row_yoy_growth_pct(fin, ("Total Revenue", "Operating Revenue")),
            "profit_growth_fb": _row_yoy_growth_pct(fin, ("Net Income", "Net Income Common Stockholders")),
            "eps_fb": eps_fb,
            "bvps_fb": bvps_fb,
        }

    data: dict[str, float | bool | None] | None = None
    pool = ThreadPoolExecutor(max_workers=1)
    fut = pool.submit(_query)
    try:
        data = fut.result(timeout=7.0)
    except (FuturesTimeout, Exception):
        data = None
    finally:
        pool.shutdown(wait=False, cancel_futures=True)

    if data is not None:
        with _roce_lock:
            _stmt_cache[fetch_sym] = dict(data)
        return data
    return {}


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


def _rate_roce(roce: float | None, *, bank_na: bool = False) -> tuple[RatingType, str]:
    # Thresholds: ROCE >= 15% good, >= 10% okay, < 10% weak
    if roce is None:
        if bank_na:
            return "not available", "Not typically applicable to banks/NBFCs — check ROE & Net Margin instead."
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
    (info, as_of), stmts = await asyncio.gather(
        market_data.get_info(fetch_sym),
        asyncio.to_thread(_fetch_statement_fallbacks_sync, fetch_sym),
    )

    sector = (entry.sector if entry else None) or info.get("sector")
    sector_pe = _get_sector_pe(sector)
    roce_raw = stmts.get("roce")
    roce = float(roce_raw) if isinstance(roce_raw, (int, float)) else None
    roce_bank_na = bool(stmts.get("roce_bank_na")) or (
        roce is None and sector is not None and any(k in sector.lower() for k in ("bank", "financial services"))
    )

    price = _clean_float(info.get("currentPrice") or info.get("regularMarketPrice"), 4)
    pe = _clean_float(info.get("trailingPE") or info.get("forwardPE"))
    pb = _clean_float(info.get("priceToBook"))
    roe = _pct_from_decimal(info.get("returnOnEquity"))
    # yfinance reports debtToEquity as percentage (e.g. 12.5 => 0.125 ratio)
    de_raw = _clean_float(info.get("debtToEquity"))
    de = round(de_raw / 100.0, 2) if de_raw is not None else None
    margin = _pct_from_decimal(info.get("profitMargins"))
    rev_growth = _pct_from_decimal(info.get("revenueGrowth"))
    profit_growth = _pct_from_decimal(info.get("earningsGrowth") or info.get("earningsQuarterlyGrowth"))

    # If Yahoo .info lacked price/ratios (common on cloud/Render throttling), compute honest fallbacks from statements + latest close
    if (pe is None or pb is None) and price is None and not _is_index_symbol(fetch_sym):
        try:
            df, _ = await market_data.fetch_daily_df(fetch_sym, yf_period="1mo")
            if df is not None and not df.empty:
                price = _clean_float(df["Close"].iloc[-1], 4)
        except Exception:
            pass

    eps_fb = stmts.get("eps_fb")
    if pe is None and price is not None and isinstance(eps_fb, (int, float)) and eps_fb != 0:
        pe = _clean_float(price / float(eps_fb))

    bvps_fb = stmts.get("bvps_fb")
    if pb is None and price is not None and isinstance(bvps_fb, (int, float)) and bvps_fb > 0:
        pb = _clean_float(price / float(bvps_fb))

    if roe is None and isinstance(stmts.get("roe_fb"), (int, float)):
        roe = _clean_float(stmts.get("roe_fb"))
    if de is None and isinstance(stmts.get("de_fb"), (int, float)):
        de = _clean_float(stmts.get("de_fb"))
    if margin is None and isinstance(stmts.get("margin_fb"), (int, float)):
        margin = _clean_float(stmts.get("margin_fb"))
    if rev_growth is None and isinstance(stmts.get("rev_growth_fb"), (int, float)):
        rev_growth = _clean_float(stmts.get("rev_growth_fb"))
    if profit_growth is None and isinstance(stmts.get("profit_growth_fb"), (int, float)):
        profit_growth = _clean_float(stmts.get("profit_growth_fb"))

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
        ("roce_pct", "ROCE", roce, "%", _rate_roce(roce, bank_na=roce_bank_na)),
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
