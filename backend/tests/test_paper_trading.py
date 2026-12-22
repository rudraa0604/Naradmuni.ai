from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import uuid
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.core.security import create_access_token, hash_password
from app.db import SessionLocal, init_db
from app.main import app
from app.models.paper import (
    PaperJournalEntry,
    PaperOrder,
    PaperPosition,
    PaperTrade,
    PaperWallet,
    PaperWalletArchive,
)
from app.models.terminal import AuditLog
from app.models.user import User
from app.terminal.data.models import TerminalCandle
from app.terminal.paper.adapters import PaperQuote
from app.terminal.paper.engine import (
    PaperTradingError,
    cancel_paper_order,
    compute_paper_analytics,
    get_or_create_wallet,
    place_paper_order,
    reset_paper_wallet,
    settle_expired_options,
    sweep_pending_orders_against_candles,
)

client = TestClient(app)


def _mk_user(db, email_prefix: str, role: str = "public") -> User:
    u = User(
        email=f"{email_prefix}_{uuid.uuid4().hex[:6]}@example.com",
        password_hash=hash_password("StrongPass123!"),
        role=role,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _cleanup_user(db, uid: int) -> None:
    db.query(PaperJournalEntry).filter(PaperJournalEntry.user_id == uid).delete()
    db.query(PaperTrade).filter(PaperTrade.user_id == uid).delete()
    db.query(PaperOrder).filter(PaperOrder.user_id == uid).delete()
    db.query(PaperPosition).filter(PaperPosition.user_id == uid).delete()
    db.query(PaperWalletArchive).filter(PaperWalletArchive.user_id == uid).delete()
    db.query(PaperWallet).filter(PaperWallet.user_id == uid).delete()
    db.query(AuditLog).filter(AuditLog.actor_user_id == uid).delete()
    db.query(User).filter(User.id == uid).delete()
    db.commit()


def _fresh_quote(sym: str, px: str, source: str = "binance", state: str = "LIVE", curr: str = "USDT") -> PaperQuote:
    return PaperQuote(
        symbol=sym,
        price=Decimal(px),
        source=source,
        data_state=state,
        as_of=datetime.now(timezone.utc),
        currency=curr,
    )


def test_full_paper_trading_lifecycle_and_safety():
    init_db()
    db = SessionLocal()
    u1 = _mk_user(db, "pt_u1")
    u2 = _mk_user(db, "pt_u2")
    try:
        # 1. Non-owner blocked from IN_LIVE
        try:
            place_paper_order(
                db,
                u1,
                market_scope="IN_LIVE",
                idempotency_key="block-in-live",
                symbol="NSE_EQ|INE002A01018",
                side="BUY",
                order_type="MARKET",
                qty=Decimal("1"),
                quote=_fresh_quote("NSE_EQ|INE002A01018", "1200", source="upstox", curr="INR"),
            )
            assert False, "Non-owner should be blocked from IN_LIVE"
        except PaperTradingError as exc:
            assert exc.status_code == 403

        # 2. Stale quote & wrong source rejected
        stale_q = PaperQuote(
            symbol="BTCUSDT",
            price=Decimal("45000"),
            source="binance",
            data_state="LIVE",
            as_of=datetime.now(timezone.utc) - timedelta(minutes=10),
            currency="USDT",
        )
        try:
            place_paper_order(
                db, u1, market_scope="CRYPTO_LIVE", idempotency_key="stale-1",
                symbol="BTCUSDT", side="BUY", order_type="MARKET", qty=Decimal("0.01"), quote=stale_q,
            )
            assert False, "Stale quote must be rejected"
        except PaperTradingError as exc:
            assert exc.status_code == 409

        yf_q = _fresh_quote("BTCUSDT", "45000", source="yfinance")
        try:
            place_paper_order(
                db, u1, market_scope="CRYPTO_LIVE", idempotency_key="yf-1",
                symbol="BTCUSDT", side="BUY", order_type="MARKET", qty=Decimal("0.01"), quote=yf_q,
            )
            assert False, "yfinance quote must never fill paper orders"
        except PaperTradingError as exc:
            assert exc.status_code == 400

        # 3. Initial balance + market BUY + duplicate idempotency key
        w = get_or_create_wallet(db, u1.id, "CRYPTO_LIVE")
        assert Decimal(str(w.balance)) == Decimal("10000.0000")

        o1 = place_paper_order(
            db, u1, market_scope="CRYPTO_LIVE", idempotency_key="buy-btc-1",
            symbol="BTCUSDT", side="BUY", order_type="MARKET", qty=Decimal("0.1"),
            quote=_fresh_quote("BTCUSDT", "40000"),
        )
        assert o1["status"] == "FILLED"
        # Retry with same idempotency_key returns existing order without double fill
        o1_dup = place_paper_order(
            db, u1, market_scope="CRYPTO_LIVE", idempotency_key="buy-btc-1",
            symbol="BTCUSDT", side="BUY", order_type="MARKET", qty=Decimal("0.1"),
            quote=_fresh_quote("BTCUSDT", "40000"),
        )
        assert o1_dup["id"] == o1["id"]

        # 4. Second BUY updates weighted average price
        place_paper_order(
            db, u1, market_scope="CRYPTO_LIVE", idempotency_key="buy-btc-2",
            symbol="BTCUSDT", side="BUY", order_type="MARKET", qty=Decimal("0.1"),
            quote=_fresh_quote("BTCUSDT", "50000"),
        )
        pos = db.query(PaperPosition).filter(PaperPosition.wallet_id == w.id, PaperPosition.symbol == "BTCUSDT").first()
        assert pos is not None and Decimal(str(pos.qty)) == Decimal("0.200000")
        assert Decimal("44950") < Decimal(str(pos.avg_price)) < Decimal("45100")

        # 5. Low balance & low holdings (no short selling in v1)
        try:
            place_paper_order(
                db, u1, market_scope="CRYPTO_LIVE", idempotency_key="too-big",
                symbol="BTCUSDT", side="BUY", order_type="MARKET", qty=Decimal("5"),
                quote=_fresh_quote("BTCUSDT", "50000"),
            )
            assert False, "Insufficient balance must fail"
        except PaperTradingError:
            pass

        try:
            place_paper_order(
                db, u1, market_scope="CRYPTO_LIVE", idempotency_key="short-attempt",
                symbol="BTCUSDT", side="SELL", order_type="MARKET", qty=Decimal("0.5"),
                quote=_fresh_quote("BTCUSDT", "50000"),
            )
            assert False, "No short selling allowed in v1"
        except PaperTradingError:
            pass

        # 6. Partial SELL realizes positive P&L
        s1 = place_paper_order(
            db, u1, market_scope="CRYPTO_LIVE", idempotency_key="sell-part",
            symbol="BTCUSDT", side="SELL", order_type="MARKET", qty=Decimal("0.1"),
            quote=_fresh_quote("BTCUSDT", "52000"),
        )
        assert s1["status"] == "FILLED"
        analytics = compute_paper_analytics(db, u1, "CRYPTO_LIVE")
        assert analytics["realized_pnl"] > 0
        assert analytics["win_rate_pct"] == 100.0

        # 7. LIMIT order pending -> cancel works & wake-up sweeper fills OCO cleanly
        lim = place_paper_order(
            db, u1, market_scope="CRYPTO_LIVE", idempotency_key="lim-sl",
            symbol="BTCUSDT", side="SELL", order_type="SL_M", qty=Decimal("0.1"),
            trigger_price=Decimal("48000"), oco_group_id="grp-1",
            quote=_fresh_quote("BTCUSDT", "52000"),
        )
        tgt = place_paper_order(
            db, u1, market_scope="CRYPTO_LIVE", idempotency_key="lim-tgt",
            symbol="BTCUSDT", side="SELL", order_type="LIMIT", qty=Decimal("0.1"),
            limit_price=Decimal("55000"), oco_group_id="grp-1",
            quote=_fresh_quote("BTCUSDT", "52000"),
        )
        assert lim["status"] == "PENDING" and tgt["status"] == "PENDING"

        # Missing candle data must NOT fill
        assert sweep_pending_orders_against_candles(db, u1, "CRYPTO_LIVE", {}) == 0

        # Candle hits target 55000 -> target fills & SL sibling cancelled (OCO!)
        future_ts = (datetime.now(timezone.utc) + timedelta(seconds=5)).isoformat(timespec="seconds")
        hit_bar = TerminalCandle(
            symbol="BTCUSDT", exchange="BINANCE", asset_class="crypto", timeframe="1m",
            timestamp=future_ts, open=52000, high=55500, low=51900, close=55200,
            volume=10.0, currency="USDT", source="binance", data_state="LIVE", as_of=future_ts,
        )
        assert sweep_pending_orders_against_candles(db, u1, "CRYPTO_LIVE", {"BTCUSDT": [hit_bar]}) == 1
        assert db.query(PaperOrder).filter(PaperOrder.id == tgt["id"]).first().status == "FILLED"
        assert db.query(PaperOrder).filter(PaperOrder.id == lim["id"]).first().status == "CANCELLED"

        # 8. User isolation: u2 cannot cancel u1's order
        p2 = place_paper_order(
            db, u1, market_scope="CRYPTO_LIVE", idempotency_key="u1-open",
            symbol="BTCUSDT", side="BUY", order_type="LIMIT", qty=Decimal("0.01"),
            limit_price=Decimal("10000"), quote=_fresh_quote("BTCUSDT", "52000"),
        )
        try:
            cancel_paper_order(db, u2, p2["id"])
            assert False, "User isolation violated"
        except PaperTradingError as exc:
            assert exc.status_code == 404
        assert cancel_paper_order(db, u1, p2["id"])["status"] == "CANCELLED"

        # 9. Wallet reset requires confirmation & archives history
        try:
            reset_paper_wallet(db, u1, "CRYPTO_LIVE", confirmed=False)
            assert False, "Reset without confirmation must fail"
        except PaperTradingError:
            pass
        reset_paper_wallet(db, u1, "CRYPTO_LIVE", confirmed=True)
        assert db.query(PaperWalletArchive).filter(PaperWalletArchive.user_id == u1.id).count() == 1
        assert Decimal(str(get_or_create_wallet(db, u1.id, "CRYPTO_LIVE").balance)) == Decimal("10000.0000")

        # 10. 30-day replay lock blocks recent candles
        too_recent = PaperQuote(
            symbol="RELIANCE.NS", price=Decimal("1200"), source="existing_market_data",
            data_state="REPLAY", as_of=datetime.now(timezone.utc) - timedelta(days=5), currency="INR",
        )
        try:
            place_paper_order(
                db, u1, market_scope="IN_REPLAY", idempotency_key="rep-bad",
                symbol="RELIANCE.NS", side="BUY", order_type="MARKET", qty=Decimal("1"), quote=too_recent,
            )
            assert False, "Replay <30 days old must be blocked"
        except PaperTradingError as exc:
            assert exc.status_code == 403

        # 11. Indian default balance is Rs 10,00,000 + option expiry settlement
        rw = get_or_create_wallet(db, u1.id, "IN_REPLAY")
        assert Decimal(str(rw.balance)) == Decimal("1000000.0000")
        old_exp = date.today() - timedelta(days=1)
        rep_q = PaperQuote(
            symbol="NIFTY-25500-CE", price=Decimal("100"), source="existing_market_data",
            data_state="REPLAY", as_of=datetime.now(timezone.utc) - timedelta(days=40), currency="INR", lot_size=50,
        )
        place_paper_order(
            db, u1, market_scope="IN_REPLAY", idempotency_key="opt-buy-1",
            symbol="NIFTY-25500-CE", side="BUY", order_type="MARKET", qty=Decimal("1"),
            quote=rep_q, instrument_type="OPT", option_type="CE", strike=Decimal("25500"),
            expiry=old_exp, lot_size=50,
        )
        assert settle_expired_options(db, u1, "IN_REPLAY", {"NIFTY-25500-CE": Decimal("140")}) == 1
        assert db.query(PaperPosition).filter(PaperPosition.wallet_id == rw.id, PaperPosition.qty > 0).count() == 0

        # 12. API endpoint blocks non-owner from IN_LIVE
        api_res = client.get(
            "/api/v1/terminal/paper/wallet?market_scope=IN_LIVE",
            cookies={"naradmuni_session": create_access_token(u1.id)},
        )
        assert api_res.status_code == 403

        # 13. Replay candles API enforces >= 30-day age
        recent_bar = TerminalCandle(
            symbol="RELIANCE.NS", exchange="NSE", asset_class="equity", timeframe="1d",
            timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            open=1200, high=1210, low=1190, close=1205, volume=1000, currency="INR",
            source="existing_market_data", data_state="DELAYED", as_of=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )
        old_bar = TerminalCandle(
            symbol="RELIANCE.NS", exchange="NSE", asset_class="equity", timeframe="1d",
            timestamp=(datetime.now(timezone.utc) - timedelta(days=45)).isoformat(timespec="seconds"),
            open=1100, high=1120, low=1090, close=1110, volume=1000, currency="INR",
            source="existing_market_data", data_state="DELAYED", as_of=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )
        from app.terminal.data.models import TerminalCandlesResponse
        fake = TerminalCandlesResponse(
            symbol="RELIANCE.NS", market="IN", timeframe="1d", range="1y", currency="INR",
            source="existing_market_data", data_state="DELAYED", as_of=recent_bar.timestamp,
            candles=[old_bar, recent_bar],
        )
        with patch("app.terminal.paper.adapters.data_router.get_candles", new=AsyncMock(return_value=fake)):
            rep_api = client.get("/api/v1/terminal/paper/replay-candles?symbol=RELIANCE.NS")
            assert rep_api.status_code == 200
            returned = rep_api.json()["candles"]
            assert len(returned) == 1
            assert returned[0]["timestamp"] == old_bar.timestamp
    finally:
        _cleanup_user(db, u1.id)
        _cleanup_user(db, u2.id)
        db.close()
