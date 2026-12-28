"""Phase A4: Candidate scoring (0–100), probability/prediction estimate, gap check & lock.

Enforces:
- Indian market (NSE/BSE) only.
- BUY (paper trading) / SELL (paper trading) / WATCH wording ONLY in admin namespace.
- Regulatory negative news excludes stock from BUY with warning chip.
- Lock stores SHA-256 hash + timestamp; locked lists cannot be overwritten or deleted.
- Post-lock updates append strictly to `adm_pick_lists.post_lock_notes`.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import json
import logging
import math
from typing import Any

from sqlalchemy.orm import Session

from app.models.admin_dashboard import (
    AdmAlert,
    AdmEodSnapshot,
    AdmNewsItem,
    AdmNewsTag,
    AdmPatternEvent,
    AdmPatternStat,
    AdmPick,
    AdmPickList,
)
from app.services import market_data
from app.services.admin.eod_service import compute_setup_levels, ist_today_str
from app.services.admin.options_setup import build_option_setup
from app.services.admin.settings_service import get_adm_settings

logger = logging.getLogger("naradmuni.admin.candidates")
IST = timezone(timedelta(hours=5, minutes=30))


class ListLockedError(Exception):
    pass


def compute_list_hash(trade_date: str, picks_payload: list[dict[str, Any]]) -> str:
    canonical = json.dumps(
        {"trade_date": trade_date, "picks": sorted(picks_payload, key=lambda x: x["symbol"])},
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def estimate_probability_pct(
    *,
    bias: str,
    setup_score: float,
    catalyst_score: float,
    trend_score: float,
    vol_score: float,
    pattern_win_rate: float | None = None,
) -> float:
    """Honest directional probability estimate (capped 15%–82%, never 'guaranteed')."""
    base = 50.0
    if pattern_win_rate is not None:
        base = 0.55 * base + 0.45 * pattern_win_rate
    total_norm = (setup_score + catalyst_score + trend_score + vol_score) / 100.0
    shift = (total_norm - 0.5) * 34.0
    est = base + shift
    return round(max(15.0, min(82.0, est)), 1)


async def fetch_gap_indicator() -> dict[str, Any]:
    """Best-effort Nifty / Bank Nifty trend + gap context. Never guesses missing GIFT Nifty."""
    nifty_info: dict[str, Any] = {"available": False}
    bank_info: dict[str, Any] = {"available": False}
    try:
        df, _ = await market_data.fetch_daily_df("^NSEI", yf_period="1mo")
        if df is not None and len(df) >= 2:
            prev_c = float(df["Close"].iloc[-2])
            last_c = float(df["Close"].iloc[-1])
            pct = round(((last_c - prev_c) / prev_c) * 100.0, 2) if prev_c > 0 else 0.0
            nifty_info = {
                "available": True,
                "close": round(last_c, 2),
                "change_pct": pct,
                "trend": "bullish" if last_c > float(df["Close"].tail(20).mean()) else "bearish",
            }
    except Exception:
        pass
    try:
        df, _ = await market_data.fetch_daily_df("^NSEBANK", yf_period="1mo")
        if df is not None and len(df) >= 2:
            prev_c = float(df["Close"].iloc[-2])
            last_c = float(df["Close"].iloc[-1])
            pct = round(((last_c - prev_c) / prev_c) * 100.0, 2) if prev_c > 0 else 0.0
            bank_info = {
                "available": True,
                "close": round(last_c, 2),
                "change_pct": pct,
                "trend": "bullish" if last_c > float(df["Close"].tail(20).mean()) else "bearish",
            }
    except Exception:
        pass
    return {
        "gift_nifty": {"status": "not available", "note": "Free official GIFT Nifty feed not connected; never guessed."},
        "nifty": nifty_info,
        "banknifty": bank_info,
        "as_of": datetime.now(IST).isoformat(timespec="seconds"),
    }


def score_candidate(
    *,
    snap: AdmEodSnapshot,
    patterns: list[AdmPatternEvent],
    news_tags: list[AdmNewsTag],
    pattern_stat_map: dict[str, AdmPatternStat],
    settings_map: dict[str, Any],
) -> dict[str, Any]:
    weights = settings_map.get("weights") or {"setup": 35, "catalyst": 30, "fundamental_trend": 20, "volume_liquidity": 15}
    w_setup = float(weights.get("setup", 35))
    w_cat = float(weights.get("catalyst", 30))
    w_fund = float(weights.get("fundamental_trend", 20))
    w_vol = float(weights.get("volume_liquidity", 15))

    close = float(snap.close_price or 0.0)
    if close <= 0:
        return {"skip": True, "reason": "Missing price"}

    coverage_parts = [1 if close > 0 else 0, 1 if snap.ema20 else 0, 1 if snap.rsi14 else 0, 1 if snap.volume_ratio is not None else 0, 1 if snap.atr14 else 0]
    coverage_pct = round((sum(coverage_parts) / len(coverage_parts)) * 100.0, 1)

    bull_votes = 0
    bear_votes = 0
    reasons: list[dict[str, str]] = []
    warnings: list[str] = []

    # 1. Setup pillar (max 35)
    setup_ratio = 0.25
    best_pat: AdmPatternEvent | None = None
    pat_wr: float | None = None
    if patterns:
        best_pat = patterns[0]
        setup_ratio += 0.35
        if best_pat.direction == "bullish":
            bull_votes += 2
        elif best_pat.direction == "bearish":
            bear_votes += 2
        if best_pat.at_level:
            setup_ratio += 0.15
            reasons.append({"chip": "Level", "text": best_pat.at_level})
        if best_pat.trend_context == "with trend":
            setup_ratio += 0.20
        reasons.append({"chip": "Pattern", "text": f"{best_pat.pattern_name} ({best_pat.direction})"})
        st = pattern_stat_map.get(best_pat.pattern_name)
        if st and st.sample_count >= 10 and st.up_3d_pct is not None:
            pat_wr = float(st.up_3d_pct if best_pat.direction == "bullish" else (100.0 - st.up_3d_pct))
    if snap.ema20 and snap.ema50:
        if close > snap.ema20 > snap.ema50:
            bull_votes += 2
            setup_ratio += 0.15
        elif close < snap.ema20 < snap.ema50:
            bear_votes += 2
            setup_ratio += 0.15
    setup_score = round(min(w_setup, w_setup * min(1.0, setup_ratio)), 1)

    # 2. Catalyst pillar (max 30; no catalyst = 10 neutral baseline)
    cat_score = 10.0
    neg_reg = False
    news_cat: str | None = None
    if news_tags:
        strength_map = {"high": 20.0, "med": 12.0, "low": 6.0}
        top_tag = max(news_tags, key=lambda t: (1 if t.is_regulatory_negative else 0, strength_map.get(t.strength, 0)))
        news_cat = top_tag.category
        if top_tag.is_regulatory_negative:
            neg_reg = True
            bear_votes += 3
            cat_score = min(w_cat, 26.0)
            warnings.append("Negative regulatory/governance catalyst — excluded from BUY.")
            reasons.append({"chip": "News", "text": f"{top_tag.category} (warning)"})
        else:
            boost = strength_map.get(top_tag.strength, 6.0)
            cat_score = min(w_cat, 10.0 + boost)
            if top_tag.direction == "up":
                bull_votes += 2
            elif top_tag.direction == "down":
                bear_votes += 2
            reasons.append({"chip": "News", "text": f"{top_tag.category} ({top_tag.direction})"})

    # 3. Fundamental & Trend pillar (max 20)
    ft_ratio = 0.45
    if snap.rsi14 is not None:
        if 48 <= snap.rsi14 <= 68 and bull_votes >= bear_votes:
            ft_ratio += 0.35
            reasons.append({"chip": "Trend", "text": f"RSI {snap.rsi14:.1f} supportive"})
        elif 32 <= snap.rsi14 <= 52 and bear_votes > bull_votes:
            ft_ratio += 0.35
            reasons.append({"chip": "Trend", "text": f"RSI {snap.rsi14:.1f} weak momentum"})
        elif snap.rsi14 > 74:
            ft_ratio -= 0.10
            warnings.append(f"RSI stretched ({snap.rsi14:.1f})")
    if snap.return_1y_pct is not None and snap.return_1y_pct > 15:
        ft_ratio += 0.20
    fund_score = round(max(0.0, min(w_fund, w_fund * ft_ratio)), 1)

    # 4. Volume & Liquidity pillar (max 15)
    vr = float(snap.volume_ratio or 0.0)
    vol_ratio_norm = 0.35
    if vr >= 1.8:
        vol_ratio_norm = 1.0
        reasons.append({"chip": "Volume", "text": f"{vr:.1f}x avg volume"})
    elif vr >= 1.25:
        vol_ratio_norm = 0.72
        reasons.append({"chip": "Volume", "text": f"{vr:.1f}x avg volume"})
    elif vr < 0.6:
        vol_ratio_norm = 0.15
    turnover = float(snap.turnover_cr or 0.0)
    min_liq = float(settings_map.get("min_liquidity_cr", 5.0))
    if turnover > 0 and turnover < min_liq:
        return {"skip": True, "reason": f"Below liquidity filter (₹{turnover:.1f} Cr < ₹{min_liq:.1f} Cr)"}
    vol_score = round(min(w_vol, w_vol * vol_ratio_norm), 1)

    total_score = round(min(100.0, setup_score + cat_score + fund_score + vol_score), 1)
    bias = "bullish" if bull_votes > bear_votes else ("bearish" if bear_votes > bull_votes else "neutral")

    threshold = int(settings_map.get("score_threshold", 70))
    if coverage_pct < 60.0:
        signal = "Not enough data"
    elif total_score >= threshold and bias == "bullish" and not neg_reg:
        signal = "BUY (paper trading)"
    elif total_score >= threshold and bias == "bearish":
        signal = "SELL (paper trading)"
    elif total_score >= 50:
        signal = "WATCH"
    else:
        return {"skip": True, "reason": "Score below 50"}

    el, eh, sl, tgt, rr = compute_setup_levels(
        direction="bearish" if bias == "bearish" else "bullish",
        close=close,
        atr=snap.atr14,
    )
    paper_cap = float(settings_map.get("paper_capital", 1_000_000.0))
    risk_pct = float(settings_map.get("risk_pct", 1.0)) / 100.0
    stop_dist = max(0.01, abs(close - sl))
    risk_qty = int(math.floor((paper_cap * risk_pct) / stop_dist))
    cap_qty = int(math.floor((paper_cap * 0.20) / close))
    sug_qty = max(1, min(risk_qty, cap_qty)) if close > 0 else 1

    prob = estimate_probability_pct(
        bias=bias,
        setup_score=setup_score,
        catalyst_score=cat_score,
        trend_score=fund_score,
        vol_score=vol_score,
        pattern_win_rate=pat_wr,
    )
    opt_setup = build_option_setup(
        symbol=snap.symbol,
        spot=close,
        bias=bias,
        stop_loss=sl,
        target=tgt,
        reason=(reasons[0]["text"] if reasons else f"{bias} setup"),
    ) if bias in ("bullish", "bearish") and total_score >= 60 else None

    return {
        "skip": False,
        "symbol": snap.symbol,
        "company_name": snap.company_name or snap.symbol,
        "sector": snap.sector or "NSE Equity",
        "signal": signal,
        "bias": bias,
        "score": total_score,
        "probability_pct": prob,
        "data_coverage_pct": coverage_pct,
        "pillar_scores": {
            "setup": setup_score,
            "catalyst": cat_score,
            "fundamental_trend": fund_score,
            "volume_liquidity": vol_score,
        },
        "reasons": reasons[:4],
        "warnings": warnings,
        "entry_low": el,
        "entry_high": eh,
        "stop_loss": sl,
        "target": tgt,
        "risk_reward": rr,
        "suggested_qty": sug_qty,
        "option_setup": opt_setup,
        "pattern_name": best_pat.pattern_name if best_pat else None,
        "news_category": news_cat,
        "data_used": {
            "eod_date": snap.trade_date,
            "close": snap.close_price,
            "source": snap.source,
            "patterns_count": len(patterns),
            "news_count": len(news_tags),
        },
    }


async def build_daily_candidates(db: Session, *, trade_date: str | None = None) -> dict[str, Any]:
    """Build (or rebuild if unlocked) today's ranked candidate list."""
    tdate = trade_date or ist_today_str()
    plist = db.query(AdmPickList).filter(AdmPickList.trade_date == tdate).first()
    existing_pick_count = db.query(AdmPick.id).filter(AdmPick.trade_date == tdate).count()
    if plist and plist.is_locked:
        if existing_pick_count > 0:
            raise ListLockedError(f"List for {tdate} is already locked and immutable.")
        # Auto-heal a bogus lock created when 0 candidates existed so real setups can build.
        plist.is_locked = False
        plist.locked_at = None
        plist.locked_by = None
        plist.list_hash = None

    settings_map = get_adm_settings(db)
    latest_eod = db.query(AdmEodSnapshot.trade_date).order_by(AdmEodSnapshot.trade_date.desc()).first()
    if not latest_eod:
        return {"trade_date": tdate, "built": 0, "message": "No EOD snapshots yet. Run EOD scan first."}
    eod_date = latest_eod[0]
    snaps = db.query(AdmEodSnapshot).filter(AdmEodSnapshot.trade_date == eod_date).all()

    cutoff_news = datetime.now(timezone.utc) - timedelta(hours=36)
    news_rows = (
        db.query(AdmNewsTag)
        .join(AdmNewsItem, AdmNewsItem.id == AdmNewsTag.news_id)
        .filter(AdmNewsItem.published_at >= cutoff_news, AdmNewsTag.symbol.isnot(None))
        .all()
    )
    news_by_sym: dict[str, list[AdmNewsTag]] = {}
    for nt in news_rows:
        news_by_sym.setdefault(str(nt.symbol), []).append(nt)

    pat_rows = db.query(AdmPatternEvent).filter(AdmPatternEvent.event_date == eod_date).all()
    pats_by_sym: dict[str, list[AdmPatternEvent]] = {}
    for pe in pat_rows:
        pats_by_sym.setdefault(pe.symbol, []).append(pe)

    stat_rows = db.query(AdmPatternStat).filter(AdmPatternStat.filter_key == "all").all()
    stat_map = {s.pattern_name: s for s in stat_rows}

    built: list[dict[str, Any]] = []
    for snap in snaps:
        scored = score_candidate(
            snap=snap,
            patterns=pats_by_sym.get(snap.symbol, []),
            news_tags=news_by_sym.get(snap.symbol, []),
            pattern_stat_map=stat_map,
            settings_map=settings_map,
        )
        if not scored.get("skip"):
            built.append(scored)

    max_per_side = int(settings_map.get("max_candidates_per_side", 10))
    buys = sorted([c for c in built if c["signal"] == "BUY (paper trading)"], key=lambda x: x["score"], reverse=True)[:max_per_side]
    sells = sorted([c for c in built if c["signal"] == "SELL (paper trading)"], key=lambda x: x["score"], reverse=True)[:max_per_side]
    watches = sorted([c for c in built if c["signal"] == "WATCH"], key=lambda x: x["score"], reverse=True)[:15]
    selected = buys + sells + watches

    # Replace unlocked draft picks for tdate
    db.query(AdmPick).filter(AdmPick.trade_date == tdate).delete()
    for c in selected:
        db.add(
            AdmPick(
                trade_date=tdate,
                symbol=c["symbol"],
                company_name=c["company_name"],
                sector=c["sector"],
                signal=c["signal"],
                bias=c["bias"],
                score=c["score"],
                probability_pct=c["probability_pct"],
                data_coverage_pct=c["data_coverage_pct"],
                pillar_scores=c["pillar_scores"],
                reasons=c["reasons"],
                warnings=c["warnings"],
                entry_low=c["entry_low"],
                entry_high=c["entry_high"],
                stop_loss=c["stop_loss"],
                target=c["target"],
                risk_reward=c["risk_reward"],
                suggested_qty=c["suggested_qty"],
                option_setup=c["option_setup"],
                pattern_name=c["pattern_name"],
                news_category=c["news_category"],
                data_used=c["data_used"],
            )
        )

    gap_info = await fetch_gap_indicator()
    if plist is None:
        plist = AdmPickList(trade_date=tdate, is_locked=False, gap_info=gap_info, post_lock_notes=[])
        db.add(plist)
    else:
        plist.gap_info = gap_info
    plist.market_summary = {"eod_date": eod_date, "buy_count": len(buys), "sell_count": len(sells), "watch_count": len(watches)}
    db.commit()
    return {
        "trade_date": tdate,
        "eod_date": eod_date,
        "built": len(selected),
        "buy_count": len(buys),
        "sell_count": len(sells),
        "watch_count": len(watches),
    }


def lock_daily_list(db: Session, *, trade_date: str | None = None, locked_by: str = "admin") -> dict[str, Any]:
    """Lock today's candidate list with SHA-256 hash. Immutable afterwards."""
    tdate = trade_date or ist_today_str()
    plist = db.query(AdmPickList).filter(AdmPickList.trade_date == tdate).first()
    picks = db.query(AdmPick).filter(AdmPick.trade_date == tdate).order_by(AdmPick.score.desc()).all()
    if plist and plist.is_locked and len(picks) > 0:
        return {"trade_date": tdate, "already_locked": True, "list_hash": plist.list_hash, "locked_at": plist.locked_at.isoformat() if plist.locked_at else None}
    if len(picks) == 0:
        return {
            "trade_date": tdate,
            "skipped": True,
            "count": 0,
            "reason": "Cannot lock an empty list (0 candidates). Run Build Now / adm_candidates_build first.",
        }
    if plist is None:
        plist = AdmPickList(trade_date=tdate, is_locked=False, post_lock_notes=[])
        db.add(plist)
        db.flush()

    payload = [
        {
            "symbol": p.symbol,
            "signal": p.signal,
            "score": p.score,
            "entry_low": p.entry_low,
            "entry_high": p.entry_high,
            "stop_loss": p.stop_loss,
            "target": p.target,
        }
        for p in picks
    ]
    now_utc = datetime.now(timezone.utc)
    lhash = compute_list_hash(tdate, payload)
    plist.is_locked = True
    plist.locked_at = now_utc
    plist.locked_by = locked_by[:64]
    plist.list_hash = lhash
    for p in picks:
        p.list_hash = lhash
        p.locked_at = now_utc

    dk = f"locked:{tdate}"
    if not db.query(AdmAlert.id).filter(AdmAlert.dedupe_key == dk).first():
        db.add(
            AdmAlert(
                alert_type="candidate",
                severity="info",
                title=f"Daily list locked ({tdate})",
                message=f"{len(picks)} candidates locked by {locked_by}. Hash: {lhash[:12]}…",
                payload={"trade_date": tdate, "count": len(picks)},
                dedupe_key=dk,
            )
        )
    db.commit()
    return {"trade_date": tdate, "already_locked": False, "count": len(picks), "list_hash": lhash, "locked_at": now_utc.isoformat()}


def add_post_lock_note(db: Session, *, trade_date: str, note: str, author: str) -> dict[str, Any]:
    plist = db.query(AdmPickList).filter(AdmPickList.trade_date == trade_date).first()
    if plist is None:
        raise ValueError("Pick list not found.")
    notes = list(plist.post_lock_notes or [])
    notes.append({"at": datetime.now(IST).isoformat(timespec="seconds"), "author": author, "note": note.strip()[:500]})
    plist.post_lock_notes = notes
    db.commit()
    return {"trade_date": trade_date, "post_lock_notes": notes}
