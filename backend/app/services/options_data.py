from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout
import logging
import math
import threading
import time as time_mod
from typing import Any

from cachetools import TTLCache
import pandas as pd
from pydantic import BaseModel
import yfinance as yf

from app.schemas.analysis import DISCLAIMER_TEXT
from app.schemas.options import (
    GlobalCueItem,
    IntradaySetupHint,
    OptionChainSummary,
    OptionInstrument,
    OptionsAnalysisResponse,
    OptionsUniverseResponse,
    OptionStrikeRow,
    PreMarketOutlook,
)
from app.schemas.stocks import IntervalEnum, PeriodEnum
from app.services import ai_verdict, indicators, market_data, news, patterns, symbols
from app.services.llm import generate_json_with_meta
from app.services.llm.guards import contains_banned_language

logger = logging.getLogger("naradmuni.options")

INDEX_INSTRUMENTS: list[OptionInstrument] = [
    OptionInstrument(symbol="NIFTY", name="NIFTY 50 Index Options", category="index", sector="Benchmark Index", strike_step=50),
    OptionInstrument(symbol="BANKNIFTY", name="BANK NIFTY Index Options", category="index", sector="Banking Index", strike_step=100),
    OptionInstrument(symbol="FINNIFTY", name="FINNIFTY Financial Index", category="index", sector="Financial Index", strike_step=50),
    OptionInstrument(symbol="MIDCPNIFTY", name="MIDCAP NIFTY Index", category="index", sector="Midcap Index", strike_step=25),
    OptionInstrument(symbol="SENSEX", name="BSE SENSEX Index Options", category="index", sector="Benchmark Index", strike_step=100),
    OptionInstrument(symbol="INDIAVIX", name="India VIX Volatility", category="index", sector="Volatility Index", strike_step=1),
]

PRIORITY_FNO_BASES = [
    "RELIANCE.NS", "HDFCBANK.NS", "ICICIBANK.NS", "SBIN.NS", "TCS.NS", "INFY.NS",
    "TMPV.NS", "AXISBANK.NS", "KOTAKBANK.NS", "BAJFINANCE.NS", "BANKINDIA.NS",
    "BHARTIARTL.NS", "LT.NS", "ITC.NS", "SUNPHARMA.NS", "HAL.NS", "BEL.NS",
    "ADANIENT.NS", "ADANIPORTS.NS", "MARUTI.NS", "TITAN.NS", "TATASTEEL.NS",
    "TATAPOWER.NS", "TRENT.NS", "INDIGO.NS", "WIPRO.NS", "HCLTECH.NS", "ONGC.NS",
    "NTPC.NS", "POWERGRID.NS", "COALINDIA.NS", "HINDALCO.NS", "VEDL.NS", "JSWSTEEL.NS",
    "PNB.NS", "CANBK.NS", "BANKBARODA.NS", "FEDERALBNK.NS", "INDUSINDBK.NS",
    "IRCTC.NS", "DLF.NS", "ASIANPAINT.NS", "ULTRACEMCO.NS", "M&M.NS", "BAJAJ-AUTO.NS",
    "CIPLA.NS", "DRREDDY.NS", "HEROMOTOCO.NS", "EICHERMOT.NS", "GRASIM.NS",
]

GLOBAL_CUE_SYMBOLS = [
    ("^GSPC", "S&P 500"),
    ("^IXIC", "Nasdaq 100"),
    ("^N225", "Nikkei 225"),
    ("^HSI", "Hang Seng"),
    ("BZ=F", "Brent Crude"),
    ("INR=X", "USD/INR"),
    ("^INDIAVIX", "India VIX"),
]

_opt_lock = threading.RLock()
_global_cues_cache: TTLCache[str, list[dict[str, Any]]] = TTLCache(maxsize=4, ttl=300)
_chain_cache: TTLCache[str, dict[str, Any]] = TTLCache(maxsize=80, ttl=180)
_options_analysis_cache: TTLCache[str, tuple[OptionsAnalysisResponse, float]] = TTLCache(
    maxsize=80, ttl=300
)


def _strike_step_for_price(price: float) -> int:
    if price >= 5000:
        return 100
    if price >= 2000:
        return 50
    if price >= 800:
        return 20
    if price >= 300:
        return 10
    return 5


def get_options_universe() -> OptionsUniverseResponse:
    """Return index options + searchable NSE F&O stocks list."""
    all_entries = {e.symbol: e for e in symbols.load_symbols()}
    seen: set[str] = set()
    fno_list: list[OptionInstrument] = []

    for sym in PRIORITY_FNO_BASES:
        e = all_entries.get(sym)
        if e and sym not in seen:
            seen.add(sym)
            fno_list.append(
                OptionInstrument(
                    symbol=e.symbol,
                    name=e.name,
                    category="fno_stock",
                    sector=e.sector or "NSE F&O",
                    strike_step=20,
                )
            )
    for e in symbols.load_symbols():
        if e.symbol not in seen and len(fno_list) < 200:
            seen.add(e.symbol)
            fno_list.append(
                OptionInstrument(
                    symbol=e.symbol,
                    name=e.name,
                    category="fno_stock",
                    sector=e.sector or "NSE Equity",
                    strike_step=20,
                )
            )
    return OptionsUniverseResponse(indices=INDEX_INSTRUMENTS, fno_stocks=fno_list)


def resolve_instrument(symbol: str) -> OptionInstrument:
    raw = symbol.strip().upper()
    for idx in INDEX_INSTRUMENTS:
        if raw in (idx.symbol, market_data.INDEX_SYMBOL_MAP.get(idx.symbol, "")):
            return idx
    norm = market_data.resolve_fetch_symbol(raw)
    entry = symbols.get_symbol_entry(norm)
    return OptionInstrument(
        symbol=norm,
        name=entry.name if entry else norm,
        category="fno_stock",
        sector=entry.sector if entry else "NSE F&O",
        strike_step=20,
    )


def _fetch_one_cue(sym: str, label: str) -> dict[str, Any]:
    try:
        df = yf.Ticker(sym).history(period="5d", interval="1d")
        if df is not None and len(df) >= 2:
            prev = float(df["Close"].iloc[-2])
            curr = float(df["Close"].iloc[-1])
            pct = round(((curr - prev) / prev) * 100.0, 2) if prev else 0.0
            return {"symbol": sym, "name": label, "price": round(curr, 2), "change_pct": pct}
        if df is not None and len(df) == 1:
            curr = float(df["Close"].iloc[-1])
            return {"symbol": sym, "name": label, "price": round(curr, 2), "change_pct": 0.0}
    except Exception:
        pass
    return {"symbol": sym, "name": label, "price": None, "change_pct": None}


def _fetch_global_cues_sync() -> list[GlobalCueItem]:
    with _opt_lock:
        cached = _global_cues_cache.get("all")
        if cached is not None:
            return [GlobalCueItem(**row) for row in cached]

    with ThreadPoolExecutor(max_workers=7) as pool:
        results = list(pool.map(lambda pair: _fetch_one_cue(pair[0], pair[1]), GLOBAL_CUE_SYMBOLS))

    with _opt_lock:
        _global_cues_cache["all"] = results
    return [GlobalCueItem(**row) for row in results]


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _bs_price_delta(spot: float, strike: float, t_years: float, r: float, sigma: float) -> tuple[float, float, float, float]:
    """Return (call_px, put_px, call_delta, put_delta) using Black-Scholes."""
    if spot <= 0 or strike <= 0 or t_years <= 0 or sigma <= 0:
        c_int = max(0.0, spot - strike)
        p_int = max(0.0, strike - spot)
        return round(c_int, 2), round(p_int, 2), (1.0 if spot > strike else 0.0), (-1.0 if spot < strike else 0.0)
    vol_sqrt = sigma * math.sqrt(t_years)
    d1 = (math.log(spot / strike) + (r + 0.5 * sigma * sigma) * t_years) / vol_sqrt
    d2 = d1 - vol_sqrt
    nd1 = _norm_cdf(d1)
    nd2 = _norm_cdf(d2)
    disc = math.exp(-r * t_years)
    call_px = spot * nd1 - strike * disc * nd2
    put_px = strike * disc * (1.0 - nd2) - spot * (1.0 - nd1)
    return round(max(0.05, call_px), 2), round(max(0.05, put_px), 2), round(nd1, 2), round(nd1 - 1.0, 2)


def _fetch_option_chain_sync(
    instrument: OptionInstrument,
    spot: float | None,
    annual_vol: float,
) -> OptionChainSummary:
    cache_key = f"{instrument.symbol}:{int(spot or 0)}"
    with _opt_lock:
        cached = _chain_cache.get(cache_key)
        if cached is not None:
            return OptionChainSummary(**cached)

    as_of = market_data.ist_now_iso()
    nse_query_sym = None
    if instrument.symbol in ("NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY"):
        nse_query_sym = instrument.symbol
    elif instrument.category == "fno_stock":
        nse_query_sym = instrument.symbol.removesuffix(".NS").removesuffix(".BO")

    if nse_query_sym and instrument.symbol not in ("SENSEX", "INDIAVIX"):
        def _query_nse() -> dict[str, Any] | None:
            try:
                from nsepython import nse_optionchain_scrapper  # type: ignore

                raw = nse_optionchain_scrapper(nse_query_sym)
                if isinstance(raw, dict) and isinstance(raw.get("records"), dict):
                    return raw
            except Exception:
                return None
            return None

        pool = ThreadPoolExecutor(max_workers=1)
        fut = pool.submit(_query_nse)
        raw_oc: dict[str, Any] | None = None
        try:
            raw_oc = fut.result(timeout=2.0)
        except (FuturesTimeout, Exception):
            raw_oc = None
        finally:
            pool.shutdown(wait=False, cancel_futures=True)

        if raw_oc:
            parsed = _parse_nse_option_chain(raw_oc, instrument.symbol, as_of)
            if parsed is not None:
                with _opt_lock:
                    _chain_cache[cache_key] = parsed.model_dump()
                return parsed

    # Graceful theoretical strike map fallback using live spot & realized volatility
    rows: list[OptionStrikeRow] = []
    step = instrument.strike_step if instrument.category == "index" else _strike_step_for_price(spot or 500.0)
    if spot and spot > 0:
        atm = round(spot / step) * step
        sigma = max(0.10, min(0.85, annual_vol))
        for k in range(-5, 6):
            strike = float(atm + k * step)
            if strike <= 0:
                continue
            c_px, p_px, c_d, p_d = _bs_price_delta(spot, strike, 7.0 / 365.0, 0.065, sigma)
            rows.append(
                OptionStrikeRow(
                    strike=strike,
                    is_atm=(k == 0),
                    call_iv=round(sigma * 100.0, 1),
                    put_iv=round(sigma * 100.0, 1),
                    call_ltp=c_px,
                    put_ltp=p_px,
                    call_delta=c_d,
                    put_delta=p_d,
                )
            )

    summary = OptionChainSummary(
        symbol=instrument.symbol,
        expiry="Weekly / Near-Term Model",
        spot_price=spot,
        pcr=None,
        max_pain=float(round((spot or 0) / step) * step) if spot else None,
        call_resistance_strikes=[r.strike for r in rows if r.strike > (spot or 0)][:2],
        put_support_strikes=[r.strike for r in reversed(rows) if r.strike < (spot or 0)][:2],
        strikes=rows,
        source_mode="theoretical_model",
        note=(
            "Public NSE Option Chain endpoint timed out or is off-hours; showing theoretical "
            "7-DTE Black-Scholes strikes & Delta from live spot and realized volatility."
        ),
        as_of=as_of,
    )
    with _opt_lock:
        _chain_cache[cache_key] = summary.model_dump()
    return summary


def _parse_nse_option_chain(raw: dict[str, Any], symbol: str, as_of: str) -> OptionChainSummary | None:
    try:
        rec = raw.get("records") or {}
        expiries = rec.get("expiryDates") or []
        nearest_exp = expiries[0] if expiries else None
        spot = market_data._safe_float(rec.get("underlyingValue"))
        data = rec.get("data") or []
        filtered = [d for d in data if not nearest_exp or d.get("expiryDate") == nearest_exp]
        if not filtered:
            filtered = data
        if not filtered:
            return None

        total_ce_oi = 0
        total_pe_oi = 0
        strikes_map: list[dict[str, Any]] = []
        for row in filtered:
            sp = row.get("strikePrice")
            if sp is None:
                continue
            ce = row.get("CE") or {}
            pe = row.get("PE") or {}
            c_oi = int(ce.get("openInterest") or 0)
            p_oi = int(pe.get("openInterest") or 0)
            total_ce_oi += c_oi
            total_pe_oi += p_oi
            strikes_map.append(
                {
                    "strike": float(sp),
                    "call_oi": c_oi,
                    "put_oi": p_oi,
                    "call_iv": market_data._safe_float(ce.get("impliedVolatility")),
                    "put_iv": market_data._safe_float(pe.get("impliedVolatility")),
                    "call_ltp": market_data._safe_float(ce.get("lastPrice")),
                    "put_ltp": market_data._safe_float(pe.get("lastPrice")),
                }
            )

        strikes_map.sort(key=lambda x: x["strike"])
        if not strikes_map:
            return None

        ref_spot = spot or strikes_map[len(strikes_map) // 2]["strike"]
        atm_idx = min(range(len(strikes_map)), key=lambda i: abs(strikes_map[i]["strike"] - ref_spot))
        lo = max(0, atm_idx - 5)
        hi = min(len(strikes_map), atm_idx + 6)
        window = strikes_map[lo:hi]

        rows = [
            OptionStrikeRow(
                strike=item["strike"],
                is_atm=(item["strike"] == strikes_map[atm_idx]["strike"]),
                call_oi=item["call_oi"],
                put_oi=item["put_oi"],
                call_iv=item["call_iv"],
                put_iv=item["put_iv"],
                call_ltp=item["call_ltp"],
                put_ltp=item["put_ltp"],
            )
            for item in window
        ]

        # Max pain strike minimizes total buyer option payoff
        all_strikes = [s["strike"] for s in strikes_map]
        max_pain_val = None
        if len(strikes_map) <= 120:
            best_loss = float("inf")
            for exp_s in all_strikes:
                loss = sum(
                    max(0.0, exp_s - s["strike"]) * s["call_oi"]
                    + max(0.0, s["strike"] - exp_s) * s["put_oi"]
                    for s in strikes_map
                )
                if loss < best_loss:
                    best_loss = loss
                    max_pain_val = exp_s

        call_res = sorted(strikes_map, key=lambda s: s["call_oi"], reverse=True)[:2]
        put_sup = sorted(strikes_map, key=lambda s: s["put_oi"], reverse=True)[:2]
        pcr = round(total_pe_oi / total_ce_oi, 2) if total_ce_oi > 0 else None

        return OptionChainSummary(
            symbol=symbol,
            expiry=str(nearest_exp) if nearest_exp else None,
            spot_price=spot,
            pcr=pcr,
            max_pain=max_pain_val,
            call_resistance_strikes=[c["strike"] for c in call_res],
            put_support_strikes=[p["strike"] for p in put_sup],
            strikes=rows,
            source_mode="nse_live",
            note="Delayed public NSE Option Chain snapshot (educational OI / PCR / Max Pain summary).",
            as_of=as_of,
        )
    except Exception:
        return None


def _compute_intraday_pivots(daily_df: pd.DataFrame, intraday_df: pd.DataFrame) -> dict[str, float | None]:
    out: dict[str, float | None] = {
        "pivot": None,
        "r1": None,
        "r2": None,
        "s1": None,
        "s2": None,
        "vwap": None,
        "adr_pts": None,
        "annual_vol": 0.18,
    }
    if not daily_df.empty and len(daily_df) >= 2:
        prev = daily_df.iloc[-2]
        h = float(prev["High"])
        l = float(prev["Low"])
        c = float(prev["Close"])
        p = (h + l + c) / 3.0
        out["pivot"] = round(p, 2)
        out["r1"] = round(2.0 * p - l, 2)
        out["s1"] = round(2.0 * p - h, 2)
        out["r2"] = round(p + (h - l), 2)
        out["s2"] = round(p - (h - l), 2)

        recent = daily_df.tail(14)
        adr = float((recent["High"].astype(float) - recent["Low"].astype(float)).mean())
        out["adr_pts"] = round(adr, 2)

        rets = daily_df["Close"].astype(float).pct_change().dropna().tail(20)
        if len(rets) >= 5:
            out["annual_vol"] = float(rets.std() * math.sqrt(252.0))

    if not intraday_df.empty:
        tp = (
            intraday_df["High"].astype(float)
            + intraday_df["Low"].astype(float)
            + intraday_df["Close"].astype(float)
        ) / 3.0
        vol = intraday_df["Volume"].astype(float) if "Volume" in intraday_df.columns else pd.Series(0.0, index=intraday_df.index)
        if float(vol.sum()) > 0:
            vwap_val = float((tp * vol).sum() / vol.sum())
        else:
            vwap_val = float(tp.mean())
        out["vwap"] = round(vwap_val, 2)

    return out


class _SetupLLMOut(BaseModel):
    ai_commentary: str


async def _generate_setup_commentary(
    instrument: OptionInstrument,
    bias: str,
    zone_label: str,
    spot: float | None,
    vwap: float | None,
    pivot: float | None,
    r1: float | None,
    s1: float | None,
    reasons: list[str],
    expected_open_bias: str,
    lang: str,
) -> tuple[str, str]:
    fallback_hi = (
        f"{instrument.name} इस समय {bias} ({zone_label}) दर्शा रहा है। "
        f"स्पॉट मूल्य ₹{spot} है; VWAP ({vwap if vwap is not None else 'N/A'}) और पिवट ({pivot if pivot is not None else 'N/A'}) "
        f"के आसपास कीमत की चाल पर ध्यान दें। प्री-मार्केट रुझान {expected_open_bias} है।"
    )
    fallback_en = (
        f"{instrument.name} shows a {bias} ({zone_label}) setup near ₹{spot}. "
        f"Watch price reaction around VWAP ({vwap if vwap is not None else 'N/A'}) and Pivot ({pivot if pivot is not None else 'N/A'}), "
        f"with {s1} support and {r1} resistance zones. Pre-market tone is {expected_open_bias}."
    )
    default_text = fallback_hi if lang == "hi" else fallback_en

    lang_note = (
        "Reply strictly in pure Devanagari Hindi (शुद्ध हिंदी में लिखें, Roman Hinglish शब्दों का प्रयोग न करें)."
        if lang == "hi"
        else "Reply strictly in calm, clear standard English (no Hinglish)."
    )
    sys_prompt = (
        "You are Naradmuni, explaining an educational Indian Options Market setup from computed JSON.\n"
        f"{lang_note}\n"
        "STRICT RULES:\n"
        "- NEVER say Buy, Sell, Call target, Put target, sure shot, guaranteed, or will definitely.\n"
        "- Use ONLY Bullish / Neutral / Bearish and Call-side zone / Put-side zone.\n"
        "- Mention only numbers given in the input JSON.\n"
        '- Return ONLY JSON: {"ai_commentary": "2-3 short calm sentences"}'
    )
    user_payload = (
        f'{{"instrument":"{instrument.name}","bias":"{bias}","zone":"{zone_label}",'
        f'"spot":{spot},"vwap":{vwap},"pivot":{pivot},"s1":{s1},"r1":{r1},'
        f'"expected_open":"{expected_open_bias}","triggers":{reasons[:3]}}}'
    )
    res, provider = await generate_json_with_meta(
        sys_prompt,
        user_payload,
        _SetupLLMOut,
        task="verdict",
        public_data_only=True,
        rules_fallback=lambda: {"ai_commentary": default_text},
    )
    txt = str(res.get("ai_commentary") or "").strip()
    if not txt or contains_banned_language(txt):
        return default_text, "rules"
    return txt, provider


async def get_options_analysis(
    symbol: str,
    period: PeriodEnum = PeriodEnum.D1,
    *,
    lang: str = "en",
) -> OptionsAnalysisResponse:
    instrument = resolve_instrument(symbol)
    fetch_sym = market_data.resolve_fetch_symbol(instrument.symbol)
    norm_lang = "hi" if lang in ("hi", "hinglish") else "en"
    cache_key = f"{fetch_sym}:{period.value}:{norm_lang}"
    now_ts = time_mod.time()

    with _opt_lock:
        cached = _options_analysis_cache.get(cache_key)
        if cached is not None and cached[1] > now_ts:
            return cached[0]

    # Parallel fetch: overview, requested chart history, 1D intraday 5m, 1Y daily, global cues, overnight news
    (
        overview,
        chart_hist,
        intraday_df_tup,
        daily_df_tup,
        global_cues,
        news_resp,
    ) = await asyncio.gather(
        market_data.get_overview(fetch_sym),
        market_data.get_history(fetch_sym, period=period),
        market_data.fetch_ohlcv_df(fetch_sym, period=PeriodEnum.D1, interval=IntervalEnum.M5),
        market_data.fetch_daily_df(fetch_sym, yf_period="2y"),
        asyncio.to_thread(_fetch_global_cues_sync),
        news.get_news(fetch_sym),
    )

    intraday_df = intraday_df_tup[0]
    daily_df = daily_df_tup[0]

    # Compute indicators + daily patterns + 5m intraday patterns
    if not daily_df.empty and len(daily_df) >= 5:
        latest_ind, series, levels, notes = indicators.compute_indicators(daily_df)
        daily_pats = patterns.detect_patterns(daily_df, lookback=60, intraday=False)
        data_avail = True
    else:
        from app.schemas.technicals import LatestIndicators, PlainTechnicalNotes, SupportResistanceLevels
        latest_ind = LatestIndicators()
        series = []
        levels = SupportResistanceLevels()
        notes = PlainTechnicalNotes(rsi="Limited", macd="Limited", trend="Limited", bollinger="Limited", volume="Limited")
        daily_pats = []
        data_avail = False

    intraday_pats = patterns.detect_patterns(intraday_df, lookback=75, intraday=True) if not intraday_df.empty else []
    pivots = _compute_intraday_pivots(daily_df, intraday_df)
    spot = overview.price

    # Pre-market open bias from global cues + overnight news
    us_asia_changes = [
        c.change_pct for c in global_cues if c.symbol in ("^GSPC", "^IXIC", "^N225", "^HSI") and c.change_pct is not None
    ]
    avg_global_pct = (sum(us_asia_changes) / len(us_asia_changes)) if us_asia_changes else 0.0
    news_boost = (news_resp.recent_14d_sentiment or 0.0) * 0.25
    est_open_pct = max(-2.5, min(2.5, round(avg_global_pct * 0.55 + news_boost, 2)))

    if est_open_pct >= 0.25:
        open_bias = "Gap Up Bias"
    elif est_open_pct <= -0.25:
        open_bias = "Gap Down Bias"
    else:
        open_bias = "Flat / Balanced Open"

    exp_open_px = round(spot * (1.0 + est_open_pct / 100.0), 2) if spot is not None else None
    adr = pivots["adr_pts"] or (round(spot * 0.012, 2) if spot else None)
    proj_low = round((exp_open_px or spot) - 0.65 * adr, 2) if (exp_open_px or spot) and adr else pivots["s1"]
    proj_high = round((exp_open_px or spot) + 0.65 * adr, 2) if (exp_open_px or spot) and adr else pivots["r1"]
    vix_item = next((c for c in global_cues if c.symbol == "^INDIAVIX"), None)

    pre_narrative = (
        f"Global cues average {avg_global_pct:+.2f}% with India VIX near {vix_item.price if vix_item else 'N/A'}. "
        f"Estimated opening tone points to {open_bias} (~{est_open_pct:+.2f}%), "
        f"with 14-day ADR projected band {proj_low} to {proj_high}."
    )
    pre_market = PreMarketOutlook(
        expected_open_bias=open_bias,
        expected_open_pct_est=est_open_pct,
        expected_open_level=exp_open_px,
        projected_day_low=proj_low,
        projected_day_high=proj_high,
        adr_points=adr,
        vix_level=vix_item.price if vix_item else None,
        global_cues=global_cues,
        overnight_news=news_resp.items[:5],
        narrative=pre_narrative,
    )

    # Fetch Option Chain (live NSE with 2s timeout or clean theoretical model fallback)
    option_chain = await asyncio.to_thread(
        _fetch_option_chain_sync,
        instrument,
        spot,
        float(pivots["annual_vol"] or 0.18),
    )

    # Score live intraday setup hints (SEBI-safe Bullish/Neutral/Bearish)
    score = 50
    triggers: list[str] = []
    vwap = pivots["vwap"]
    pivot = pivots["pivot"]

    if spot is not None and vwap is not None:
        if spot > vwap:
            score += 10
            triggers.append(f"Spot ({spot}) is holding above session VWAP ({vwap}).")
        else:
            score -= 10
            triggers.append(f"Spot ({spot}) is trading below session VWAP ({vwap}).")

    if spot is not None and pivot is not None:
        if spot > pivot:
            score += 8
            triggers.append(f"Trading above daily Pivot ({pivot}); upper resistance near R1 ({pivots['r1']}).")
        else:
            score -= 8
            triggers.append(f"Trading below daily Pivot ({pivot}); lower support near S1 ({pivots['s1']}).")

    if latest_ind.rsi14 is not None:
        if 52 <= latest_ind.rsi14 <= 72:
            score += 8
            triggers.append(f"Daily RSI(14) at {latest_ind.rsi14} shows healthy upward momentum.")
        elif latest_ind.rsi14 < 40:
            score -= 8
            triggers.append(f"Daily RSI(14) at {latest_ind.rsi14} reflects weak momentum.")

    if intraday_pats:
        top_ip = intraday_pats[0]
        if top_ip.direction == "bullish":
            score += 10
            triggers.append(f"5m intraday {top_ip.pattern} formed ({top_ip.date}) — buyers stepping in.")
        elif top_ip.direction == "bearish":
            score -= 10
            triggers.append(f"5m intraday {top_ip.pattern} formed ({top_ip.date}) — sellers defending resistance.")
        else:
            triggers.append(f"5m intraday {top_ip.pattern} formed ({top_ip.date}) — watch breakout direction.")

    if daily_pats:
        top_dp = daily_pats[0]
        if top_dp.direction == "bullish":
            score += 6
            triggers.append(f"Daily chart shows {top_dp.pattern} ({top_dp.date}).")
        elif top_dp.direction == "bearish":
            score -= 6
            triggers.append(f"Daily chart shows {top_dp.pattern} ({top_dp.date}).")

    if option_chain.pcr is not None:
        if option_chain.pcr >= 1.15:
            score += 6
            triggers.append(f"Option Chain PCR ({option_chain.pcr}) shows strong Put writing support.")
        elif option_chain.pcr <= 0.75:
            score -= 6
            triggers.append(f"Option Chain PCR ({option_chain.pcr}) indicates heavy Call writing overhead.")

    score = max(0, min(100, score))
    if score >= 62:
        bias = "Bullish"
        zone_label = "Call-side Bullish Zone (Educational)"
    elif score <= 38:
        bias = "Bearish"
        zone_label = "Put-side Bearish Zone (Educational)"
    else:
        bias = "Neutral"
        zone_label = "Range-bound Neutral Zone (Educational)"

    if not triggers:
        triggers.append("Waiting for clearer VWAP, Pivot, or candlestick breakout confirmation.")

    key_risks = [
        "Options decay rapidly via Theta if the underlying stays sideways near Pivot.",
        f"Unexpected volatility spikes (India VIX {vix_item.price if vix_item else 'N/A'}) or global headline reversals can invalidate setups quickly.",
        f"Delayed public data means intraday quotes lag live broker terminals.",
    ]
    invalidation = (
        f"Break below S1 ({pivots['s1']}) or VWAP ({vwap}) invalidates Bullish bias."
        if bias == "Bullish"
        else f"Sustained move above R1 ({pivots['r1']}) or VWAP ({vwap}) invalidates Bearish bias."
    )

    commentary, prov = await _generate_setup_commentary(
        instrument,
        bias,
        zone_label,
        spot,
        vwap,
        pivot,
        pivots["r1"],
        pivots["s1"],
        triggers,
        open_bias,
        norm_lang,
    )

    from app.schemas.technicals import TechnicalsResponse
    tech_resp = TechnicalsResponse(
        symbol=instrument.symbol,
        latest=latest_ind,
        series=series,
        patterns=(intraday_pats[:4] + daily_pats[:6]),
        levels=levels,
        notes=notes,
        as_of=overview.as_of,
        data_available=data_avail,
    )

    live_setup = IntradaySetupHint(
        bias=bias,  # type: ignore[arg-type]
        zone_label=zone_label,
        confidence="Medium" if data_avail else "Low",
        score=score,
        vwap=vwap,
        pivot=pivot,
        r1=pivots["r1"],
        r2=pivots["r2"],
        s1=pivots["s1"],
        s2=pivots["s2"],
        intraday_patterns=intraday_pats[:6],
        daily_patterns=daily_pats[:6],
        trigger_reasons=triggers[:5],
        key_risks=key_risks,
        invalidation=invalidation,
        ai_commentary=commentary,
        provider_used=prov,
    )

    resp = OptionsAnalysisResponse(
        instrument=instrument,
        period=period,
        overview=overview,
        history=chart_hist,
        technicals=tech_resp,
        pre_market=pre_market,
        option_chain=option_chain,
        live_setup=live_setup,
        as_of=overview.as_of,
        disclaimer=DISCLAIMER_TEXT,
    )

    with _opt_lock:
        ttl = 120.0 if period == PeriodEnum.D1 else 300.0
        _options_analysis_cache[cache_key] = (resp, now_ts + ttl)
    return resp
