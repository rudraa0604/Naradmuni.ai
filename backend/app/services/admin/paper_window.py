"""Phase A6: Admin window into existing terminal paper trading engine (NO duplicate order logic)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models.admin_dashboard import AdmJournal, AdmJournalReview
from app.models.paper import PaperOrder, PaperPosition, PaperTrade
from app.models.user import User
from app.terminal.paper.engine import (
    compute_paper_analytics,
    get_or_create_wallet,
    serialize_order,
    serialize_position,
    serialize_trade,
    serialize_wallet,
)


def get_paper_window(db: Session, user: User, market_scope: str = "IN_REPLAY") -> dict[str, Any]:
    wallet = get_or_create_wallet(db, user.id, market_scope)
    positions = db.query(PaperPosition).filter(PaperPosition.user_id == user.id, PaperPosition.wallet_id == wallet.id).all()
    orders = db.query(PaperOrder).filter(PaperOrder.user_id == user.id, PaperOrder.wallet_id == wallet.id).order_by(PaperOrder.created_at.desc()).limit(50).all()
    trades = db.query(PaperTrade).filter(PaperTrade.user_id == user.id, PaperTrade.wallet_id == wallet.id).order_by(PaperTrade.executed_at.desc()).limit(50).all()
    analytics = compute_paper_analytics(db, user, market_scope)

    journals = db.query(AdmJournal).order_by(AdmJournal.created_at.desc()).limit(50).all()
    reviews = {r.journal_id: r for r in db.query(AdmJournalReview).all()}
    journal_items = []
    for j in journals:
        rv = reviews.get(j.id)
        journal_items.append({
            "id": j.id,
            "paper_trade_id": j.paper_trade_id,
            "pick_id": j.pick_id,
            "symbol": j.symbol,
            "side": j.side,
            "why_entered": j.why_entered,
            "expected": j.expected,
            "emotion_tag": j.emotion_tag,
            "screenshot_url": j.screenshot_url,
            "created_at": j.created_at.isoformat() if j.created_at else None,
            "review": {
                "followed_plan": rv.followed_plan,
                "mistake_tags": rv.mistake_tags or [],
                "discipline_score": rv.discipline_score,
                "lesson": rv.lesson,
            } if rv else None,
        })

    disc_scores = [r.discipline_score for r in reviews.values()]
    avg_discipline = round(sum(disc_scores) / len(disc_scores), 1) if disc_scores else None
    followed_cnt = sum(1 for r in reviews.values() if r.followed_plan)
    mistake_counts: dict[str, int] = {}
    for r in reviews.values():
        for tag in r.mistake_tags or []:
            mistake_counts[str(tag)] = mistake_counts.get(str(tag), 0) + 1
    top_mistake = max(mistake_counts.items(), key=lambda x: x[1])[0] if mistake_counts else None

    weekly_summary = {
        "reviews_count": len(reviews),
        "followed_plan_count": followed_cnt,
        "avg_discipline_score": avg_discipline,
        "top_mistake": top_mistake,
        "summary_text": (
            f"You reviewed {len(reviews)} trade(s) with average discipline {avg_discipline}/100. "
            f"Main thing to fix next week: {top_mistake or 'keep logging post-exit reviews regularly'}."
            if reviews
            else "No reviewed trades yet. Log why you entered and review after exit to unlock weekly coaching."
        ),
    }

    return {
        "market_scope": market_scope,
        "wallet": serialize_wallet(wallet),
        "positions": [serialize_position(p) for p in positions],
        "orders": [serialize_order(o) for o in orders],
        "trades": [serialize_trade(t) for t in trades],
        "analytics": analytics,
        "journal": journal_items,
        "weekly_summary": weekly_summary,
    }
