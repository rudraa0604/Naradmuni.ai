from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import get_settings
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
from app.terminal.paper.adapters import PaperQuote, REPLAY_MIN_AGE_DAYS
from app.terminal.paper.charges import apply_slippage, compute_charges
from app.terminal.paper.lots import margin_rate_for_instrument, resolve_contract_terms

Q4 = Decimal("0.0001")
Q2 = Decimal("0.01")


class PaperTradingError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _dec(val: float | int | str | Decimal | None) -> Decimal | None:
    if val is None:
        return None
    return Decimal(str(val))


def is_owner_for_in_live(user: User) -> bool:
    settings = get_settings()
    if settings.paper_public_live_in:
        return True
    owner = settings.owner_email.strip().lower()
    if owner and user.email.lower() == owner:
        return True
    return False


def enforce_market_access(user: User, market_scope: str) -> None:
    if market_scope == "IN_LIVE" and not is_owner_for_in_live(user):
        raise PaperTradingError(
            "Indian LIVE paper trading is restricted to the owner account (PAPER_PUBLIC_LIVE_IN=false).",
            status_code=403,
        )


def _currency_for_scope(market_scope: str) -> tuple[str, Decimal]:
    s = get_settings()
    if market_scope == "CRYPTO_LIVE":
        return "USDT", Decimal(str(s.paper_default_usdt)).quantize(Q4)
    return "INR", Decimal(str(s.paper_default_inr)).quantize(Q4)


def get_or_create_wallet(db: Session, user_id: int, market_scope: str, *, for_update: bool = False) -> PaperWallet:
    q = db.query(PaperWallet).filter(
        PaperWallet.user_id == user_id, PaperWallet.market_scope == market_scope
    )
    if for_update and db.bind and db.bind.dialect.name == "postgresql":
        q = q.with_for_update()
    wallet = q.first()
    if wallet is None:
        currency, init_bal = _currency_for_scope(market_scope)
        wallet = PaperWallet(
            user_id=user_id,
            market_scope=market_scope,
            currency=currency,
            balance=init_bal,
            initial_balance=init_bal,
            reset_count=0,
        )
        db.add(wallet)
        db.flush()
    return wallet


def validate_quote_freshness(quote: PaperQuote, market_scope: str) -> None:
    """Reject stale quotes or prohibited sources (never fill from yfinance/model/cache)."""
    if market_scope == "IN_LIVE":
        if quote.source not in ("upstox", "angelone", "fyers"):
            raise PaperTradingError(
                f"Rejected: IN_LIVE paper orders cannot fill from '{quote.source}'. Use Upstox, Angel One, or Fyers.",
                status_code=400,
            )
    if market_scope == "CRYPTO_LIVE" and quote.source not in ("binance", "bybit", "okx"):
        raise PaperTradingError(
            f"Rejected: CRYPTO_LIVE paper orders require live exchange data (Binance/Bybit/OKX), got '{quote.source}'.",
            status_code=400,
        )
    if market_scope == "IN_REPLAY":
        cutoff = datetime.now(timezone.utc) - timedelta(days=REPLAY_MIN_AGE_DAYS)
        q_ts = quote.as_of if quote.as_of.tzinfo else quote.as_of.replace(tzinfo=timezone.utc)
        if q_ts > cutoff:
            raise PaperTradingError(
                f"Rejected: IN_REPLAY candles must be at least {REPLAY_MIN_AGE_DAYS} days old.",
                status_code=403,
            )
        return

    max_age = get_settings().paper_stale_max_seconds
    now_utc = datetime.now(timezone.utc)
    q_ts = quote.as_of if quote.as_of.tzinfo else quote.as_of.replace(tzinfo=timezone.utc)
    age = (now_utc - q_ts).total_seconds()
    if age > max_age:
        raise PaperTradingError(
            f"Rejected: quote is stale ({int(age)}s old > {max_age}s limit). No fill executed.",
            status_code=409,
        )


def _execute_fill_in_tx(
    db: Session,
    wallet: PaperWallet,
    order: PaperOrder,
    raw_price: Decimal,
    *,
    data_source: str,
    data_state: str,
    price_as_of: datetime,
) -> PaperTrade:
    """Mutate wallet, position, order, and record PaperTrade inside the caller's DB transaction."""
    fill_px = apply_slippage(raw_price, order.side, market_scope=order.market_scope)
    effective_qty = order.qty * Decimal(order.lot_size)
    gross = (fill_px * effective_qty).quantize(Q4, rounding=ROUND_HALF_UP)
    margin_rate = margin_rate_for_instrument(order.instrument_type)
    charges_total, breakdown = compute_charges(
        gross,
        order.side,
        market_scope=order.market_scope,
        instrument_type=order.instrument_type,
    )

    pos_q = db.query(PaperPosition).filter(
        PaperPosition.wallet_id == wallet.id, PaperPosition.symbol == order.symbol
    )
    if db.bind and db.bind.dialect.name == "postgresql":
        pos_q = pos_q.with_for_update()
    pos = pos_q.first()

    realized = Decimal("0")
    if order.side == "BUY":
        margin_required = (gross * margin_rate).quantize(Q4, rounding=ROUND_HALF_UP)
        net_cost = (margin_required + charges_total).quantize(Q4, rounding=ROUND_HALF_UP)
        if Decimal(str(wallet.balance)) < net_cost:
            order.status = "REJECTED"
            label = "margin" if margin_rate < Decimal("1") else "balance"
            order.reject_reason = f"Insufficient {label} ({wallet.balance} {wallet.currency} < {net_cost} required)."
            raise PaperTradingError(order.reject_reason, status_code=400)
        wallet.balance = (Decimal(str(wallet.balance)) - net_cost).quantize(Q4, rounding=ROUND_HALF_UP)
        if pos is None:
            pos = PaperPosition(
                user_id=order.user_id,
                wallet_id=wallet.id,
                symbol=order.symbol,
                instrument_type=order.instrument_type,
                option_type=order.option_type,
                strike=order.strike,
                expiry=order.expiry,
                lot_size=order.lot_size,
                qty=order.qty,
                avg_price=fill_px,
                realized_pnl=Decimal("0"),
            )
            db.add(pos)
        else:
            prev_qty = Decimal(str(pos.qty))
            prev_avg = Decimal(str(pos.avg_price))
            new_qty = prev_qty + order.qty
            new_avg = ((prev_qty * prev_avg) + (order.qty * fill_px)) / new_qty if new_qty > 0 else Decimal("0")
            pos.lot_size = order.lot_size
            pos.instrument_type = order.instrument_type
            pos.qty = new_qty
            pos.avg_price = new_avg.quantize(Q4, rounding=ROUND_HALF_UP)
        net_val = -net_cost
    else:
        # SELL — strictly no short selling in v1
        cur_qty = Decimal(str(pos.qty)) if pos is not None else Decimal("0")
        if cur_qty < order.qty:
            order.status = "REJECTED"
            order.reject_reason = f"Insufficient holdings ({cur_qty} < {order.qty}). Short selling is disabled in v1."
            raise PaperTradingError(order.reject_reason, status_code=400)
        avg_cost = Decimal(str(pos.avg_price))
        gross_pnl = (fill_px - avg_cost) * effective_qty
        realized = (gross_pnl - charges_total).quantize(Q4, rounding=ROUND_HALF_UP)
        if margin_rate < Decimal("1"):
            entry_margin = (avg_cost * effective_qty * margin_rate).quantize(Q4, rounding=ROUND_HALF_UP)
            proceeds = (entry_margin + gross_pnl - charges_total).quantize(Q4, rounding=ROUND_HALF_UP)
        else:
            proceeds = (gross - charges_total).quantize(Q4, rounding=ROUND_HALF_UP)
        wallet.balance = (Decimal(str(wallet.balance)) + proceeds).quantize(Q4, rounding=ROUND_HALF_UP)
        pos.qty = cur_qty - order.qty
        pos.realized_pnl = (Decimal(str(pos.realized_pnl)) + realized).quantize(Q4, rounding=ROUND_HALF_UP)
        if pos.qty == Decimal("0"):
            pos.avg_price = Decimal("0")
            # TradingView behavior: flattening a position auto-cancels leftover pending exit (TP/SL) orders for that symbol
            leftover = (
                db.query(PaperOrder)
                .filter(
                    PaperOrder.wallet_id == wallet.id,
                    PaperOrder.symbol == order.symbol,
                    PaperOrder.side == "SELL",
                    PaperOrder.id != order.id,
                    PaperOrder.status == "PENDING",
                )
                .all()
            )
            for lo_ord in leftover:
                lo_ord.status = "CANCELLED"
                lo_ord.reject_reason = f"Cancelled: position closed (order #{order.id})."
        net_val = proceeds

    order.status = "FILLED"
    order.filled_price = fill_px
    order.data_source = data_source
    order.data_state = data_state
    order.price_as_of = price_as_of
    order.reject_reason = None

    # One-Cancels-Other: cancel sibling pending orders in the same oco_group_id
    if order.oco_group_id:
        siblings = (
            db.query(PaperOrder)
            .filter(
                PaperOrder.wallet_id == wallet.id,
                PaperOrder.oco_group_id == order.oco_group_id,
                PaperOrder.id != order.id,
                PaperOrder.status == "PENDING",
            )
            .all()
        )
        for sib in siblings:
            sib.status = "CANCELLED"
            sib.reject_reason = f"Cancelled by OCO group fill (order #{order.id})."

    trade = PaperTrade(
        user_id=order.user_id,
        wallet_id=wallet.id,
        order_id=order.id,
        market_scope=order.market_scope,
        symbol=order.symbol,
        instrument_type=order.instrument_type,
        side=order.side,
        qty=order.qty,
        price=fill_px,
        gross_value=gross,
        charges_total=charges_total,
        charges_breakdown=breakdown,
        net_value=net_val,
        realized_pnl=realized,
        data_source=data_source,
        data_state=data_state,
        price_as_of=price_as_of,
    )
    db.add(trade)
    db.flush()
    return trade


def place_paper_order(
    db: Session,
    user: User,
    *,
    market_scope: str,
    idempotency_key: str,
    symbol: str,
    side: str,
    order_type: str,
    qty: Decimal,
    quote: PaperQuote,
    limit_price: Decimal | None = None,
    trigger_price: Decimal | None = None,
    oco_group_id: str | None = None,
    instrument_type: str = "EQ",
    option_type: str | None = None,
    strike: Decimal | None = None,
    expiry: date | None = None,
    lot_size: int = 1,
) -> dict[str, Any]:
    enforce_market_access(user, market_scope)
    if qty <= Decimal("0"):
        raise PaperTradingError("Quantity must be greater than zero.", status_code=422)

    # Enforce official NSE/BSE index lot sizes (NIFTY=65, BANKNIFTY=30, FINNIFTY=60, MIDCPNIFTY=120, SENSEX=20).
    # Spot index orders automatically become lot-wise Futures (`FUT`) contracts with 12.5% virtual margin.
    instrument_type, lot_size, margin_rate = resolve_contract_terms(
        symbol, instrument_type, lot_size, market_scope
    )
    if instrument_type in ("OPT", "FUT") and qty != qty.to_integral_value():
        raise PaperTradingError(
            f"F&O contracts ({symbol.upper()}) must be traded in whole lots (1 lot = {lot_size} qty).",
            status_code=422,
        )
    if instrument_type == "OPT":
        if symbol.split("-")[0] not in ("NIFTY", "BANKNIFTY", "SENSEX") and not any(
            x in symbol.upper() for x in ("NIFTY", "BANKNIFTY", "FINNIFTY", "MIDCPNIFTY", "SENSEX", "BANKEX")
        ):
            raise PaperTradingError("Paper options v1 supports NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY, and SENSEX.", status_code=422)

    # Idempotency check (prevents double fills on retry/double-click)
    existing = (
        db.query(PaperOrder)
        .filter(PaperOrder.user_id == user.id, PaperOrder.idempotency_key == idempotency_key)
        .first()
    )
    if existing is not None:
        return serialize_order(existing)

    validate_quote_freshness(quote, market_scope)

    wallet = get_or_create_wallet(db, user.id, market_scope, for_update=True)

    # Pre-validate funds/holdings cleanly so even pending orders never exceed realistic limits
    est_px = limit_price if order_type == "LIMIT" and limit_price else (trigger_price if trigger_price else quote.price)
    if side == "SELL":
        pos = (
            db.query(PaperPosition)
            .filter(PaperPosition.wallet_id == wallet.id, PaperPosition.symbol == symbol.upper())
            .first()
        )
        cur_qty = Decimal(str(pos.qty)) if pos is not None else Decimal("0")
        if cur_qty < qty:
            raise PaperTradingError(
                f"Insufficient holdings ({cur_qty} < {qty}). Short selling is disabled in v1.",
                status_code=400,
            )
    else:
        eff_qty = qty * Decimal(lot_size)
        est_gross = est_px * eff_qty
        est_margin = (est_gross * margin_rate).quantize(Q4, rounding=ROUND_HALF_UP)
        est_charges, _ = compute_charges(est_gross, "BUY", market_scope=market_scope, instrument_type=instrument_type)
        if Decimal(str(wallet.balance)) < est_margin + est_charges:
            label = "margin" if margin_rate < Decimal("1") else "balance"
            raise PaperTradingError(
                f"Insufficient {label} ({wallet.balance} {wallet.currency} < {(est_margin + est_charges).quantize(Q2)} required).",
                status_code=400,
            )

    order = PaperOrder(
        user_id=user.id,
        wallet_id=wallet.id,
        idempotency_key=idempotency_key,
        market_scope=market_scope,
        symbol=symbol.upper(),
        instrument_type=instrument_type,
        option_type=option_type,
        strike=strike,
        expiry=expiry,
        lot_size=lot_size,
        side=side,
        order_type=order_type,
        oco_group_id=oco_group_id,
        qty=qty,
        limit_price=limit_price,
        trigger_price=trigger_price,
        status="PENDING",
        data_source=quote.source,
        data_state=quote.data_state,
        price_as_of=quote.as_of,
    )
    db.add(order)
    db.flush()

    should_fill_now = False
    fill_ref = quote.price
    if order_type == "MARKET":
        should_fill_now = True
    elif order_type == "LIMIT" and limit_price is not None:
        if side == "BUY" and quote.price <= limit_price:
            should_fill_now = True
            fill_ref = min(quote.price, limit_price)
        elif side == "SELL" and quote.price >= limit_price:
            should_fill_now = True
            fill_ref = max(quote.price, limit_price)
    elif order_type in ("SL", "SL_M") and trigger_price is not None:
        if side == "BUY" and quote.price >= trigger_price:
            should_fill_now = True
            fill_ref = limit_price if (order_type == "SL" and limit_price and quote.price > limit_price) else quote.price
        elif side == "SELL" and quote.price <= trigger_price:
            should_fill_now = True
            fill_ref = limit_price if (order_type == "SL" and limit_price and quote.price < limit_price) else quote.price

    if should_fill_now:
        try:
            _execute_fill_in_tx(
                db,
                wallet,
                order,
                fill_ref,
                data_source=quote.source,
                data_state=quote.data_state,
                price_as_of=quote.as_of,
            )
        except PaperTradingError:
            db.commit()
            raise

    db.commit()
    db.refresh(order)
    return serialize_order(order)


def cancel_paper_order(db: Session, user: User, order_id: int) -> dict[str, Any]:
    order = db.query(PaperOrder).filter(PaperOrder.id == order_id, PaperOrder.user_id == user.id).first()
    if order is None:
        raise PaperTradingError("Order not found.", status_code=404)
    if order.status != "PENDING":
        raise PaperTradingError(f"Cannot cancel order in status '{order.status}'.", status_code=400)
    order.status = "CANCELLED"
    order.reject_reason = "Cancelled by user."
    db.commit()
    db.refresh(order)
    return serialize_order(order)


def reset_paper_wallet(db: Session, user: User, market_scope: str, *, confirmed: bool) -> dict[str, Any]:
    enforce_market_access(user, market_scope)
    if not confirmed:
        raise PaperTradingError("Reset requires explicit confirmation.", status_code=400)

    wallet = get_or_create_wallet(db, user.id, market_scope, for_update=True)
    trades = db.query(PaperTrade).filter(PaperTrade.wallet_id == wallet.id).all()
    realized = sum((Decimal(str(t.realized_pnl)) for t in trades), Decimal("0"))
    archive = PaperWalletArchive(
        wallet_id=wallet.id,
        user_id=user.id,
        market_scope=market_scope,
        currency=wallet.currency,
        ending_balance=wallet.balance,
        realized_pnl=realized.quantize(Q4),
        trades_count=len(trades),
        snapshot={
            "reset_number": wallet.reset_count + 1,
            "trades_archived": len(trades),
            "ending_balance": str(wallet.balance),
        },
    )
    db.add(archive)

    # Cancel open orders & clear positions/trades for the fresh run (history preserved in PaperWalletArchive)
    db.query(PaperOrder).filter(PaperOrder.wallet_id == wallet.id, PaperOrder.status == "PENDING").update(
        {"status": "CANCELLED", "reject_reason": "Cancelled during wallet reset."}
    )
    db.query(PaperPosition).filter(PaperPosition.wallet_id == wallet.id).delete()
    db.query(PaperTrade).filter(PaperTrade.wallet_id == wallet.id).delete()
    db.query(PaperOrder).filter(PaperOrder.wallet_id == wallet.id).delete()

    _, init_bal = _currency_for_scope(market_scope)
    wallet.balance = init_bal
    wallet.initial_balance = init_bal
    wallet.reset_count += 1
    db.add(
        AuditLog(
            actor_user_id=user.id,
            actor_email=user.email,
            action="paper.wallet_reset",
            target_type="paper_wallet",
            target_id=f"{market_scope}:{wallet.id}",
            new_value={"balance": str(init_bal), "reset_count": wallet.reset_count},
        )
    )
    db.commit()
    db.refresh(wallet)
    return serialize_wallet(wallet)


def sweep_pending_orders_against_candles(
    db: Session,
    user: User,
    market_scope: str,
    candles_by_symbol: dict[str, list[Any]],
) -> int:
    """Wake-up sweeper: check pending orders against real candles since order.created_at.

    If candles are missing for a symbol, DO NOT fill.
    """
    pending = (
        db.query(PaperOrder)
        .filter(
            PaperOrder.user_id == user.id,
            PaperOrder.market_scope == market_scope,
            PaperOrder.status == "PENDING",
        )
        .order_by(PaperOrder.created_at.asc())
        .all()
    )
    filled = 0
    for order in pending:
        bars = candles_by_symbol.get(order.symbol) or []
        if not bars:
            continue
        created_ts = order.created_at if order.created_at.tzinfo else order.created_at.replace(tzinfo=timezone.utc)
        wallet = get_or_create_wallet(db, user.id, market_scope, for_update=True)
        for bar in bars:
            try:
                bar_ts = datetime.fromisoformat(str(bar.timestamp).replace("Z", "+00:00"))
                if bar_ts.tzinfo is None:
                    bar_ts = bar_ts.replace(tzinfo=timezone.utc)
            except ValueError:
                continue
            if bar_ts < created_ts:
                continue
            hi = Decimal(str(bar.high))
            lo = Decimal(str(bar.low))
            fill_px: Decimal | None = None
            if order.order_type == "LIMIT" and order.limit_price is not None:
                if order.side == "BUY" and lo <= order.limit_price:
                    fill_px = order.limit_price
                elif order.side == "SELL" and hi >= order.limit_price:
                    fill_px = order.limit_price
            elif order.order_type in ("SL", "SL_M") and order.trigger_price is not None:
                if order.side == "BUY" and hi >= order.trigger_price:
                    fill_px = order.limit_price if (order.order_type == "SL" and order.limit_price) else order.trigger_price
                elif order.side == "SELL" and lo <= order.trigger_price:
                    fill_px = order.limit_price if (order.order_type == "SL" and order.limit_price) else order.trigger_price
            if fill_px is not None:
                try:
                    _execute_fill_in_tx(
                        db,
                        wallet,
                        order,
                        fill_px,
                        data_source=str(bar.source),
                        data_state=str(bar.data_state),
                        price_as_of=bar_ts,
                    )
                    filled += 1
                    db.commit()
                except PaperTradingError:
                    db.commit()
                break
    return filled


def settle_expired_options(
    db: Session,
    user: User,
    market_scope: str,
    settlement_prices: dict[str, Decimal],
    *,
    today_ist: date | None = None,
) -> int:
    """Auto-settle expired option positions if a verified broker settlement price is supplied."""
    today = today_ist or datetime.now(timezone.utc).date()
    wallet = get_or_create_wallet(db, user.id, market_scope, for_update=True)
    expired = (
        db.query(PaperPosition)
        .filter(
            PaperPosition.wallet_id == wallet.id,
            PaperPosition.instrument_type == "OPT",
            PaperPosition.qty > 0,
            PaperPosition.expiry.isnot(None),
            PaperPosition.expiry < today,
        )
        .all()
    )
    settled = 0
    for pos in expired:
        settle_px = settlement_prices.get(pos.symbol)
        if settle_px is None:
            continue
        order = PaperOrder(
            user_id=user.id,
            wallet_id=wallet.id,
            idempotency_key=f"EXPIRY:{pos.symbol}:{pos.expiry}",
            market_scope=market_scope,
            symbol=pos.symbol,
            instrument_type="OPT",
            option_type=pos.option_type,
            strike=pos.strike,
            expiry=pos.expiry,
            lot_size=pos.lot_size,
            side="SELL",
            order_type="MARKET",
            qty=pos.qty,
            status="PENDING",
            data_source="expiry_settlement",
            data_state="LIVE",
            price_as_of=datetime.now(timezone.utc),
        )
        db.add(order)
        db.flush()
        _execute_fill_in_tx(
            db,
            wallet,
            order,
            settle_px,
            data_source="expiry_settlement",
            data_state="LIVE",
            price_as_of=datetime.now(timezone.utc),
        )
        order.status = "EXPIRED"
        settled += 1
    if settled:
        db.commit()
    return settled


def compute_paper_analytics(db: Session, user: User, market_scope: str) -> dict[str, Any]:
    wallet = get_or_create_wallet(db, user.id, market_scope)
    trades = (
        db.query(PaperTrade)
        .filter(PaperTrade.wallet_id == wallet.id)
        .order_by(PaperTrade.executed_at.asc(), PaperTrade.id.asc())
        .all()
    )
    positions = (
        db.query(PaperPosition)
        .filter(PaperPosition.wallet_id == wallet.id, PaperPosition.qty > 0)
        .all()
    )
    closed_pnls = [Decimal(str(t.realized_pnl)) for t in trades if t.side == "SELL"]
    total_realized = sum(closed_pnls, Decimal("0"))
    wins = [p for p in closed_pnls if p > 0]
    losses = [p for p in closed_pnls if p < 0]
    win_rate = float((Decimal(len(wins)) / Decimal(len(closed_pnls))) * 100) if closed_pnls else 0.0
    gross_win = sum(wins, Decimal("0"))
    gross_loss = abs(sum(losses, Decimal("0")))
    profit_factor = float(gross_win / gross_loss) if gross_loss > 0 else (99.9 if gross_win > 0 else 0.0)

    equity = Decimal(str(wallet.initial_balance))
    peak = equity
    max_dd_pct = Decimal("0")
    curve: list[dict[str, Any]] = []
    for t in trades:
        if t.side == "SELL":
            equity += Decimal(str(t.realized_pnl))
        if equity > peak:
            peak = equity
        if peak > 0:
            dd = ((peak - equity) / peak) * Decimal("100")
            if dd > max_dd_pct:
                max_dd_pct = dd
        curve.append(
            {
                "timestamp": t.executed_at.isoformat(),
                "equity": float(equity.quantize(Q2, rounding=ROUND_HALF_UP)),
                "symbol": t.symbol,
            }
        )

    return {
        "market_scope": market_scope,
        "currency": wallet.currency,
        "initial_balance": float(Decimal(str(wallet.initial_balance))),
        "balance": float(Decimal(str(wallet.balance))),
        "realized_pnl": float(total_realized.quantize(Q2, rounding=ROUND_HALF_UP)),
        "open_positions_count": len(positions),
        "trades_count": len(trades),
        "closed_trades_count": len(closed_pnls),
        "win_rate_pct": round(win_rate, 2),
        "profit_factor": round(profit_factor, 2),
        "max_drawdown_pct": float(max_dd_pct.quantize(Q2, rounding=ROUND_HALF_UP)),
        "equity_curve": curve,
    }


def serialize_wallet(w: PaperWallet) -> dict[str, Any]:
    return {
        "id": w.id,
        "market_scope": w.market_scope,
        "currency": w.currency,
        "balance": float(Decimal(str(w.balance)).quantize(Q2, rounding=ROUND_HALF_UP)),
        "initial_balance": float(Decimal(str(w.initial_balance)).quantize(Q2, rounding=ROUND_HALF_UP)),
        "reset_count": w.reset_count,
    }


def serialize_order(o: PaperOrder) -> dict[str, Any]:
    return {
        "id": o.id,
        "idempotency_key": o.idempotency_key,
        "market_scope": o.market_scope,
        "symbol": o.symbol,
        "instrument_type": o.instrument_type,
        "option_type": o.option_type,
        "strike": float(o.strike) if o.strike is not None else None,
        "expiry": o.expiry.isoformat() if o.expiry else None,
        "lot_size": o.lot_size,
        "side": o.side,
        "order_type": o.order_type,
        "oco_group_id": o.oco_group_id,
        "qty": float(o.qty),
        "limit_price": float(o.limit_price) if o.limit_price is not None else None,
        "trigger_price": float(o.trigger_price) if o.trigger_price is not None else None,
        "filled_price": float(o.filled_price) if o.filled_price is not None else None,
        "status": o.status,
        "reject_reason": o.reject_reason,
        "data_source": o.data_source,
        "data_state": o.data_state,
        "price_as_of": o.price_as_of.isoformat() if o.price_as_of else None,
        "created_at": o.created_at.isoformat(),
    }


def serialize_position(p: PaperPosition) -> dict[str, Any]:
    lot = max(1, int(p.lot_size or 1))
    qty_d = Decimal(str(p.qty))
    avg_d = Decimal(str(p.avg_price))
    m_rate = margin_rate_for_instrument(p.instrument_type)
    margin_used = (qty_d * Decimal(lot) * avg_d * m_rate).quantize(Q2, rounding=ROUND_HALF_UP)
    return {
        "id": p.id,
        "symbol": p.symbol,
        "instrument_type": p.instrument_type,
        "option_type": p.option_type,
        "strike": float(p.strike) if p.strike is not None else None,
        "expiry": p.expiry.isoformat() if p.expiry else None,
        "lot_size": lot,
        "qty": float(qty_d),
        "total_units": float((qty_d * Decimal(lot)).quantize(Q4)),
        "margin_used": float(margin_used),
        "avg_price": float(avg_d.quantize(Q2, rounding=ROUND_HALF_UP)),
        "realized_pnl": float(Decimal(str(p.realized_pnl)).quantize(Q2, rounding=ROUND_HALF_UP)),
    }


def serialize_trade(t: PaperTrade, journal: PaperJournalEntry | None = None) -> dict[str, Any]:
    return {
        "id": t.id,
        "order_id": t.order_id,
        "market_scope": t.market_scope,
        "symbol": t.symbol,
        "instrument_type": t.instrument_type,
        "side": t.side,
        "qty": float(t.qty),
        "price": float(Decimal(str(t.price)).quantize(Q2, rounding=ROUND_HALF_UP)),
        "gross_value": float(Decimal(str(t.gross_value)).quantize(Q2, rounding=ROUND_HALF_UP)),
        "charges_total": float(Decimal(str(t.charges_total)).quantize(Q2, rounding=ROUND_HALF_UP)),
        "charges_breakdown": t.charges_breakdown or {},
        "net_value": float(Decimal(str(t.net_value)).quantize(Q2, rounding=ROUND_HALF_UP)),
        "realized_pnl": float(Decimal(str(t.realized_pnl)).quantize(Q2, rounding=ROUND_HALF_UP)),
        "data_source": t.data_source,
        "data_state": t.data_state,
        "price_as_of": t.price_as_of.isoformat(),
        "executed_at": t.executed_at.isoformat(),
        "journal_note": journal.note if journal else "",
        "journal_tags": journal.tags if journal else "",
    }
