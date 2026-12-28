"""Phase A5: Immutable no-look-ahead Track Record evaluator (`docs/admin/EVALUATION_RULES.md`)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session

from app.models.admin_dashboard import AdmPick, AdmPickResult
from app.services import market_data

IST = timezone(timedelta(hours=5, minutes=30))
HORIZONS = (1, 3, 5)


def evaluate_pick_bars(
    *,
    bias: str,
    entry_low: float,
    entry_high: float,
    stop_loss: float,
    target: float,
    future_bars: list[dict[str, float]],
    nifty_bars: list[dict[str, float]] | None = None,
    horizon_days: int = 1,
) -> dict[str, Any]:
    """Pure deterministic evaluator — zero look-ahead, conservative SL-before-target ordering."""
    bars = future_bars[:horizon_days]
    if not bars:
        return {"hit_status": "PENDING", "entry_fill": None, "return_pct": None}

    first = bars[0]
    o, h, l = float(first["open"]), float(first["high"]), float(first["low"])
    if entry_low <= o <= entry_high:
        entry_fill = o
    elif l <= entry_high and h >= entry_low:
        entry_fill = (entry_low + entry_high) / 2.0
    else:
        return {
            "hit_status": "SKIPPED_NO_FILL",
            "entry_fill": None,
            "exit_close": float(bars[-1]["close"]),
            "high_seen": round(max(float(b["high"]) for b in bars), 2),
            "low_seen": round(min(float(b["low"]) for b in bars), 2),
            "return_pct": 0.0,
        }

    high_seen = max(float(b["high"]) for b in bars)
    low_seen = min(float(b["low"]) for b in bars)
    exit_close = float(bars[-1]["close"])
    hit_status = "EXPIRED_CLOSE"
    exit_px = exit_close

    for b in bars:
        bh, bl = float(b["high"]), float(b["low"])
        if bias == "bearish":
            sl_hit = bh >= stop_loss
            tg_hit = bl <= target
        else:
            sl_hit = bl <= stop_loss
            tg_hit = bh >= target
        if sl_hit and tg_hit:
            # Conservative rule: assume SL hit first on ambiguous daily candle
            hit_status = "SL_HIT"
            exit_px = stop_loss
            break
        if sl_hit:
            hit_status = "SL_HIT"
            exit_px = stop_loss
            break
        if tg_hit:
            hit_status = "TARGET_HIT"
            exit_px = target
            break

    if entry_fill <= 0:
        ret_pct = 0.0
    elif bias == "bearish":
        ret_pct = ((entry_fill - exit_px) / entry_fill) * 100.0
    else:
        ret_pct = ((exit_px - entry_fill) / entry_fill) * 100.0

    nifty_ret = None
    vs_nifty = None
    if nifty_bars and len(nifty_bars) >= 1:
        nb = nifty_bars[:horizon_days]
        n_open = float(nb[0]["open"])
        n_close = float(nb[-1]["close"])
        if n_open > 0:
            nifty_ret = round(((n_close - n_open) / n_open) * 100.0, 2)
            vs_nifty = round(ret_pct - nifty_ret, 2)

    return {
        "hit_status": hit_status,
        "entry_fill": round(entry_fill, 2),
        "exit_close": round(exit_close, 2),
        "high_seen": round(high_seen, 2),
        "low_seen": round(low_seen, 2),
        "return_pct": round(ret_pct, 2),
        "nifty_return_pct": nifty_ret,
        "vs_nifty_pct": vs_nifty,
    }


def _df_bars_after(df: pd.DataFrame | None, trade_date: str) -> list[dict[str, float]]:
    if df is None or df.empty:
        return []
    out: list[dict[str, float]] = []
    for idx, row in df.iterrows():
        d_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
        if d_str >= trade_date:
            out.append({
                "date": d_str,
                "open": float(row["Open"]),
                "high": float(row["High"]),
                "low": float(row["Low"]),
                "close": float(row["Close"]),
            })
    return out


async def evaluate_locked_picks(db: Session, *, max_picks: int = 100) -> dict[str, Any]:
    """Evaluate all locked picks for 1D / 3D / 5D horizons without modifying `adm_picks`."""
    picks = db.query(AdmPick).filter(AdmPick.locked_at.isnot(None)).order_by(AdmPick.trade_date.desc()).limit(max_picks).all()
    if not picks:
        return {"evaluated": 0, "skipped": 0, "message": "No locked picks yet."}

    nifty_df, _ = await market_data.fetch_daily_df("^NSEI", yf_period="3mo")
    sym_cache: dict[str, pd.DataFrame | None] = {}
    eval_date = datetime.now(IST).strftime("%Y-%m-%d")
    evaluated = 0
    skipped = 0

    for p in picks:
        if p.symbol not in sym_cache:
            try:
                sdf, _ = await market_data.fetch_daily_df(p.symbol, yf_period="3mo")
                sym_cache[p.symbol] = sdf
            except Exception:
                sym_cache[p.symbol] = None
        bars = _df_bars_after(sym_cache[p.symbol], p.trade_date)
        nbars = _df_bars_after(nifty_df, p.trade_date)
        if not bars or not p.entry_low or not p.entry_high or not p.stop_loss or not p.target:
            skipped += 1
            continue
        for h in HORIZONS:
            if len(bars) < h:
                continue
            existing = db.query(AdmPickResult).filter(AdmPickResult.pick_id == p.id, AdmPickResult.horizon_days == h).first()
            if existing and existing.hit_status != "PENDING":
                continue
            res = evaluate_pick_bars(
                bias=p.bias,
                entry_low=p.entry_low,
                entry_high=p.entry_high,
                stop_loss=p.stop_loss,
                target=p.target,
                future_bars=bars,
                nifty_bars=nbars,
                horizon_days=h,
            )
            if existing is None:
                db.add(
                    AdmPickResult(
                        pick_id=p.id,
                        trade_date=p.trade_date,
                        eval_date=eval_date,
                        symbol=p.symbol,
                        horizon_days=h,
                        entry_fill=res.get("entry_fill"),
                        exit_close=res.get("exit_close"),
                        high_seen=res.get("high_seen"),
                        low_seen=res.get("low_seen"),
                        return_pct=res.get("return_pct"),
                        nifty_return_pct=res.get("nifty_return_pct"),
                        vs_nifty_pct=res.get("vs_nifty_pct"),
                        hit_status=res["hit_status"],
                    )
                )
            else:
                existing.eval_date = eval_date
                existing.entry_fill = res.get("entry_fill")
                existing.exit_close = res.get("exit_close")
                existing.high_seen = res.get("high_seen")
                existing.low_seen = res.get("low_seen")
                existing.return_pct = res.get("return_pct")
                existing.nifty_return_pct = res.get("nifty_return_pct")
                existing.vs_nifty_pct = res.get("vs_nifty_pct")
                existing.hit_status = res["hit_status"]
            evaluated += 1
    db.commit()
    return {"evaluated": evaluated, "skipped": skipped, "picks_scanned": len(picks)}


def build_track_record_summary(db: Session, *, horizon_days: int = 1) -> dict[str, Any]:
    rows = (
        db.query(AdmPickResult, AdmPick)
        .join(AdmPick, AdmPick.id == AdmPickResult.pick_id)
        .filter(AdmPickResult.horizon_days == horizon_days)
        .order_by(AdmPick.trade_date.desc())
        .all()
    )
    filled = [(r, p) for r, p in rows if r.hit_status not in ("PENDING", "SKIPPED_NO_FILL") and r.return_pct is not None]
    wins = [r.return_pct for r, _ in filled if (r.return_pct or 0) > 0]
    losses = [r.return_pct for r, _ in filled if (r.return_pct or 0) < 0]
    all_rets = [r.return_pct for r, _ in filled if r.return_pct is not None]

    avg_win = round(sum(wins) / len(wins), 2) if wins else 0.0
    avg_loss = round(sum(losses) / len(losses), 2) if losses else 0.0
    hit_rate = round((len(wins) / len(filled)) * 100.0, 1) if filled else 0.0
    expectancy = round(((hit_rate / 100.0) * avg_win) + (((100.0 - hit_rate) / 100.0) * avg_loss), 2) if filled else 0.0

    # Equity curve (fixed ₹100 base compounding)
    curve: list[dict[str, Any]] = []
    eq = 100.0
    for r, p in sorted(filled, key=lambda x: x[1].trade_date):
        eq = eq * (1.0 + (float(r.return_pct or 0.0) / 100.0))
        curve.append({"date": p.trade_date, "symbol": p.symbol, "equity": round(eq, 2)})

    def _group_stats(key_fn) -> list[dict[str, Any]]:
        buckets: dict[str, list[float]] = {}
        for r, p in filled:
            k = key_fn(p) or "Unknown"
            buckets.setdefault(str(k), []).append(float(r.return_pct or 0.0))
        out = []
        for k, vals in buckets.items():
            enough = len(vals) >= 30
            out.append({
                "group": k,
                "count": len(vals),
                "enough_data": enough,
                "hit_rate_pct": round((sum(1 for v in vals if v > 0) / len(vals)) * 100.0, 1) if enough else None,
                "avg_return_pct": round(sum(vals) / len(vals), 2) if enough else None,
                "note": None if enough else "Not enough data yet (need ≥ 30 picks)",
            })
        return sorted(out, key=lambda x: x["count"], reverse=True)

    recent_cards = [
        {
            "pick_id": p.id,
            "trade_date": p.trade_date,
            "symbol": p.symbol,
            "signal": p.signal,
            "hit_status": r.hit_status,
            "return_pct": r.return_pct,
            "vs_nifty_pct": r.vs_nifty_pct,
            "entry_fill": r.entry_fill,
            "exit_close": r.exit_close,
        }
        for r, p in rows[:20]
    ]

    return {
        "horizon_days": horizon_days,
        "total_locked_evaluated": len(rows),
        "filled_count": len(filled),
        "hit_rate_pct": hit_rate,
        "avg_return_pct": round(sum(all_rets) / len(all_rets), 2) if all_rets else 0.0,
        "avg_win_pct": avg_win,
        "avg_loss_pct": avg_loss,
        "expectancy_pct": expectancy,
        "best_pick": max(recent_cards, key=lambda x: x["return_pct"] or -999) if filled else None,
        "worst_pick": min(recent_cards, key=lambda x: x["return_pct"] or 999) if filled else None,
        "equity_curve": curve,
        "by_pattern": _group_stats(lambda p: p.pattern_name),
        "by_sector": _group_stats(lambda p: p.sector),
        "by_news_category": _group_stats(lambda p: p.news_category),
        "recent_cards": recent_cards,
        "banner": "Past results do not predict future results.",
    }
