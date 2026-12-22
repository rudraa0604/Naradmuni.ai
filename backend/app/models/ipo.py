from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import Boolean, Date, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class IpoRecord(Base):
    """Cached or admin-managed IPO listing metadata (never stores PAN/DP ID/applications)."""

    __tablename__ = "ipo_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    company_name: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(32), default="MAINBOARD", nullable=False)  # MAINBOARD | SME
    symbol: Mapped[str | None] = mapped_column(String(32), nullable=True)

    open_date: Mapped[datetime | None] = mapped_column(Date, nullable=True)
    close_date: Mapped[datetime | None] = mapped_column(Date, nullable=True)
    allotment_date: Mapped[datetime | None] = mapped_column(Date, nullable=True)
    listing_date: Mapped[datetime | None] = mapped_column(Date, nullable=True)

    price_band_min: Mapped[float | None] = mapped_column(Float, nullable=True)
    price_band_max: Mapped[float | None] = mapped_column(Float, nullable=True)
    lot_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    min_amount: Mapped[float | None] = mapped_column(Float, nullable=True)
    issue_size_cr: Mapped[float | None] = mapped_column(Float, nullable=True)

    registrar_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    registrar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    rhp_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    source: Mapped[str] = mapped_column(String(32), default="admin", nullable=False)  # nse | bse | admin
    is_manual_override: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    first_seen_at: Mapped[datetime] = mapped_column(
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
