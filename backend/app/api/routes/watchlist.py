from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db import get_db
from app.models.user import User
from app.models.watchlist import WatchlistItem
from app.schemas.auth import WatchlistAddRequest, WatchlistItemResponse
from app.schemas.stocks import validate_symbol_str
from app.services import indicators, market_data, patterns, symbols
from app.terminal.core.origin import verify_cookie_origin

router = APIRouter(prefix="/watchlist", tags=["watchlist"])


@router.get("", response_model=list[WatchlistItemResponse])
async def list_watchlist(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WatchlistItemResponse]:
    rows = (
        db.query(WatchlistItem)
        .filter(WatchlistItem.user_id == current_user.id)
        .order_by(WatchlistItem.added_at.desc())
        .all()
    )
    out: list[WatchlistItemResponse] = []
    for row in rows:
        entry = symbols.get_symbol_entry(row.symbol)
        out.append(
            WatchlistItemResponse(
                id=row.id,
                symbol=row.symbol,
                name=entry.name if entry else row.symbol,
                sector=entry.sector if entry else "NSE Equity",
                added_at=row.added_at,
            )
        )
    return out


@router.post("", response_model=WatchlistItemResponse, status_code=status.HTTP_201_CREATED)
async def add_to_watchlist(
    request: Request,
    body: WatchlistAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WatchlistItemResponse:
    verify_cookie_origin(request)
    sym = market_data.resolve_fetch_symbol(body.symbol)
    existing = (
        db.query(WatchlistItem)
        .filter(WatchlistItem.user_id == current_user.id, WatchlistItem.symbol == sym)
        .first()
    )
    if existing is not None:
        entry = symbols.get_symbol_entry(sym)
        return WatchlistItemResponse(
            id=existing.id,
            symbol=existing.symbol,
            name=entry.name if entry else existing.symbol,
            sector=entry.sector if entry else "NSE Equity",
            added_at=existing.added_at,
        )

    item = WatchlistItem(user_id=current_user.id, symbol=sym)
    db.add(item)
    db.commit()
    db.refresh(item)
    entry = symbols.get_symbol_entry(sym)
    return WatchlistItemResponse(
        id=item.id,
        symbol=item.symbol,
        name=entry.name if entry else item.symbol,
        sector=entry.sector if entry else "NSE Equity",
        added_at=item.added_at,
    )


@router.delete("/{symbol}")
async def remove_from_watchlist(
    request: Request,
    symbol: str = Path(..., min_length=1, max_length=20),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    verify_cookie_origin(request)
    try:
        sym = market_data.resolve_fetch_symbol(validate_symbol_str(symbol))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid stock symbol.") from exc

    row = (
        db.query(WatchlistItem)
        .filter(WatchlistItem.user_id == current_user.id, WatchlistItem.symbol == sym)
        .first()
    )
    if row is not None:
        db.delete(row)
        db.commit()
    return {"status": "removed", "symbol": sym}


@router.get("/alerts")
async def watchlist_alerts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, str]]:
    """Return free in-browser alert triggers when watchlist shares near S/R or show new patterns."""
    rows = (
        db.query(WatchlistItem)
        .filter(WatchlistItem.user_id == current_user.id)
        .all()
    )
    alerts: list[dict[str, str]] = []
    for row in rows[:10]:
        df, _ = await market_data.fetch_daily_df(row.symbol, yf_period="1y")
        if df.empty or len(df) < 10:
            continue
        latest, series, levels, _ = indicators.compute_indicators(df)
        pats = patterns.detect_patterns(df, lookback=10)
        close = latest.close
        if close is not None:
            for sup in levels.support[:1]:
                if sup > 0 and abs(close - sup) / sup <= 0.015:
                    alerts.append(
                        {
                            "symbol": row.symbol,
                            "type": "support_near",
                            "message": f"{row.symbol} (₹{close}) is within 1.5% of support ₹{sup}.",
                        }
                    )
            for res in levels.resistance[:1]:
                if res > 0 and abs(res - close) / res <= 0.015:
                    alerts.append(
                        {
                            "symbol": row.symbol,
                            "type": "resistance_near",
                            "message": f"{row.symbol} (₹{close}) is within 1.5% of resistance ₹{res}.",
                        }
                    )
        if pats and series and pats[0].date == series[-1].time:
            alerts.append(
                {
                    "symbol": row.symbol,
                    "type": "pattern",
                    "message": f"{row.symbol} formed {pats[0].pattern} ({pats[0].direction}) on {pats[0].date}.",
                }
            )
    return alerts
