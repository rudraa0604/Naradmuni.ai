from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from sqlalchemy import (
    Date,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class PaperWallet(Base):
    """Virtual-money wallet scoped per (user_id, market_scope). Never holds real funds."""

    __tablename__ = "paper_wallets"
    __table_args__ = (UniqueConstraint("user_id", "market_scope", name="uq_paper_wallet_user_scope"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    market_scope: Mapped[str] = mapped_column(String(24), nullable=False)  # IN_LIVE | IN_REPLAY | CRYPTO_LIVE
    currency: Mapped[str] = mapped_column(String(10), nullable=False)  # INR | USDT
    balance: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    initial_balance: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    reset_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class PaperWalletArchive(Base):
    """Snapshot archived whenever a user confirms a wallet reset."""

    __tablename__ = "paper_wallet_archives"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    wallet_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("paper_wallets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    market_scope: Mapped[str] = mapped_column(String(24), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), nullable=False)
    ending_balance: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    realized_pnl: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    trades_count: Mapped[int] = mapped_column(Integer, nullable=False)
    snapshot: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    archived_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class PaperOrder(Base):
    """Virtual order with idempotency key and strict data-source provenance."""

    __tablename__ = "paper_orders"
    __table_args__ = (UniqueConstraint("user_id", "idempotency_key", name="uq_paper_order_idempotency"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    wallet_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("paper_wallets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    idempotency_key: Mapped[str] = mapped_column(String(120), nullable=False)
    market_scope: Mapped[str] = mapped_column(String(24), nullable=False)
    symbol: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    instrument_type: Mapped[str] = mapped_column(String(8), default="EQ", nullable=False)  # EQ | OPT
    option_type: Mapped[str | None] = mapped_column(String(4), nullable=True)  # CE | PE
    strike: Mapped[Decimal | None] = mapped_column(Numeric(16, 4), nullable=True)
    expiry: Mapped[date | None] = mapped_column(Date, nullable=True)
    lot_size: Mapped[int] = mapped_column(Integer, default=1, nullable=False)

    side: Mapped[str] = mapped_column(String(8), nullable=False)  # BUY | SELL
    order_type: Mapped[str] = mapped_column(String(12), nullable=False)  # MARKET | LIMIT | SL | SL_M
    oco_group_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    qty: Mapped[Decimal] = mapped_column(Numeric(20, 6), nullable=False)
    limit_price: Mapped[Decimal | None] = mapped_column(Numeric(20, 4), nullable=True)
    trigger_price: Mapped[Decimal | None] = mapped_column(Numeric(20, 4), nullable=True)
    filled_price: Mapped[Decimal | None] = mapped_column(Numeric(20, 4), nullable=True)

    status: Mapped[str] = mapped_column(String(16), default="PENDING", nullable=False, index=True)
    reject_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    data_source: Mapped[str] = mapped_column(String(48), nullable=False)
    data_state: Mapped[str] = mapped_column(String(16), nullable=False)  # LIVE | DELAYED | REPLAY
    price_as_of: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class PaperPosition(Base):
    """Current open virtual holding (no short selling in v1; qty >= 0)."""

    __tablename__ = "paper_positions"
    __table_args__ = (UniqueConstraint("wallet_id", "symbol", name="uq_paper_pos_wallet_symbol"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    wallet_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("paper_wallets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    symbol: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    instrument_type: Mapped[str] = mapped_column(String(8), default="EQ", nullable=False)
    option_type: Mapped[str | None] = mapped_column(String(4), nullable=True)
    strike: Mapped[Decimal | None] = mapped_column(Numeric(16, 4), nullable=True)
    expiry: Mapped[date | None] = mapped_column(Date, nullable=True)
    lot_size: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    qty: Mapped[Decimal] = mapped_column(Numeric(20, 6), nullable=False, default=Decimal("0"))
    avg_price: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False, default=Decimal("0"))
    realized_pnl: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False, default=Decimal("0"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class PaperTrade(Base):
    """Immutable executed virtual fill with Decimal charges breakdown."""

    __tablename__ = "paper_trades"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    wallet_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("paper_wallets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    order_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("paper_orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    market_scope: Mapped[str] = mapped_column(String(24), nullable=False)
    symbol: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    instrument_type: Mapped[str] = mapped_column(String(8), default="EQ", nullable=False)
    side: Mapped[str] = mapped_column(String(8), nullable=False)
    qty: Mapped[Decimal] = mapped_column(Numeric(20, 6), nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    gross_value: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    charges_total: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    charges_breakdown: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    net_value: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False)
    realized_pnl: Mapped[Decimal] = mapped_column(Numeric(20, 4), nullable=False, default=Decimal("0"))
    data_source: Mapped[str] = mapped_column(String(48), nullable=False)
    data_state: Mapped[str] = mapped_column(String(16), nullable=False)
    price_as_of: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    executed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )


class PaperJournalEntry(Base):
    """Optional trade notes & tags linked to a user's executed virtual trade."""

    __tablename__ = "paper_journal_entries"
    __table_args__ = (UniqueConstraint("user_id", "trade_id", name="uq_paper_journal_user_trade"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    trade_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("paper_trades.id", ondelete="CASCADE"), nullable=False, index=True
    )
    note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    tags: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
