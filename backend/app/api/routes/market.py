import asyncio
import json
from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse

from app.core.rate_limit import limiter
from app.schemas.market import MarketStatusResponse, ScannerListResponse
from app.services import global_macro, scanner

router = APIRouter(prefix="/market", tags=["market"])


@router.get("/global")
@limiter.limit("30/minute")
async def global_macro_pulse(request: Request) -> dict:
    """Return free global market cues (S&P 500, NASDAQ, Brent Crude, USD/INR) & RSS headlines."""
    return await global_macro.get_global_macro_snapshot()


@router.get("/status", response_model=MarketStatusResponse)
@limiter.limit("60/minute")
async def market_status(request: Request) -> MarketStatusResponse:
    scanner.trigger_wake_refresh_if_stale()
    return scanner.get_market_status()


@router.get("/brief")
@limiter.limit("30/minute")
async def market_brief(request: Request) -> dict:
    return await scanner.get_morning_brief()


@router.get("/gainers", response_model=ScannerListResponse)
@limiter.limit("60/minute")
async def market_gainers(request: Request) -> ScannerListResponse:
    scanner.trigger_wake_refresh_if_stale()
    return scanner.get_scanner_list("gainers")


@router.get("/losers", response_model=ScannerListResponse)
@limiter.limit("60/minute")
async def market_losers(request: Request) -> ScannerListResponse:
    scanner.trigger_wake_refresh_if_stale()
    return scanner.get_scanner_list("losers")


@router.get("/lows52", response_model=ScannerListResponse)
@limiter.limit("60/minute")
async def market_lows52(request: Request) -> ScannerListResponse:
    scanner.trigger_wake_refresh_if_stale()
    return scanner.get_scanner_list("lows52")


@router.get("/highs52", response_model=ScannerListResponse)
@limiter.limit("60/minute")
async def market_highs52(request: Request) -> ScannerListResponse:
    scanner.trigger_wake_refresh_if_stale()
    return scanner.get_scanner_list("highs52")


@router.get("/volume-spikes", response_model=ScannerListResponse)
@limiter.limit("60/minute")
async def market_volume_spikes(request: Request) -> ScannerListResponse:
    scanner.trigger_wake_refresh_if_stale()
    return scanner.get_scanner_list("volume-spikes")


@router.get("/signals", response_model=ScannerListResponse)
@limiter.limit("60/minute")
async def market_signals(request: Request) -> ScannerListResponse:
    scanner.trigger_wake_refresh_if_stale()
    return scanner.get_scanner_list("signals")


@router.post("/refresh", response_model=MarketStatusResponse)
@limiter.limit("6/minute")
async def trigger_refresh(request: Request, force: bool = Query(default=True)) -> MarketStatusResponse:
    await scanner.refresh_scanner(force=force)
    return scanner.get_market_status()


@router.get("/stream")
async def market_stream(request: Request) -> StreamingResponse:
    scanner.trigger_wake_refresh_if_stale()
    async def event_generator():
        q = scanner.subscribe_sse()
        try:
            initial = json.dumps(scanner.get_all_snapshots_payload())
            yield f"data: {initial}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    payload = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield f"data: {payload}\n\n"
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            scanner.unsubscribe_sse(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )
