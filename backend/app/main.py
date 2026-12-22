import asyncio
from contextlib import asynccontextmanager
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.routes import auth, health, ipo, market, options, stocks, terminal, terminal_backtest, terminal_data, terminal_indicators, terminal_intelligence, terminal_paper, terminal_patterns, terminal_tools, ui, voice, watchlist
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import new_request_id, request_id_ctx, setup_logging
from app.core.rate_limit import limiter
from app.db import init_db
from app.services import scanner
from app.services.backtest import warmup_numba

setup_logging()
settings = get_settings()


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach security headers and request ID to every HTTP response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        if settings.is_production:
            proto = request.headers.get("x-forwarded-proto", request.url.scheme)
            if proto == "http":
                https_url = str(request.url.replace(scheme="https"))
                return RedirectResponse(url=https_url, status_code=301)

        req_id = new_request_id()
        token = request_id_ctx.set(req_id)
        try:
            response = await call_next(request)
        finally:
            request_id_ctx.reset(token)

        response.headers["X-Request-ID"] = req_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "microphone=(self), camera=(), geolocation=()"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; connect-src 'self' wss://stream.binance.com:9443; "
            "frame-ancestors 'none'; base-uri 'self'"
        )
        if settings.is_production:
            response.headers["Strict-Transport-Security"] = (
                "max-age=31536000; includeSubDomains"
            )
        return response


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    scanner.load_snapshot_disk()
    asyncio.create_task(asyncio.to_thread(warmup_numba))
    scheduler: AsyncIOScheduler | None = None
    if settings.enable_scheduler:
        scheduler = AsyncIOScheduler()
        scheduler.add_job(scanner.refresh_scanner, "interval", seconds=60, id="market_scanner")
        scheduler.start()
    try:
        yield
    finally:
        if scheduler is not None:
            scheduler.shutdown(wait=False)


app = FastAPI(
    title="Naradmuni.ai API",
    version="0.1.0",
    docs_url="/api/docs" if not settings.is_production else None,
    redoc_url=None,
    lifespan=lifespan,
)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Request-ID"],
)

app.state.limiter = limiter
register_exception_handlers(app)

app.include_router(health.router, prefix="/api/v1")
app.include_router(auth.router, prefix="/api/v1")
app.include_router(stocks.router, prefix="/api/v1")
app.include_router(market.router, prefix="/api/v1")
app.include_router(watchlist.router, prefix="/api/v1")
app.include_router(voice.router, prefix="/api/v1")
app.include_router(ui.router, prefix="/api/v1")
app.include_router(options.router, prefix="/api/v1")
app.include_router(terminal.router, prefix="/api/v1")
app.include_router(terminal_data.router, prefix="/api/v1")
app.include_router(terminal_indicators.router, prefix="/api/v1")
app.include_router(terminal_patterns.router, prefix="/api/v1")
app.include_router(terminal_intelligence.router, prefix="/api/v1")
app.include_router(terminal_backtest.router, prefix="/api/v1")
app.include_router(terminal_tools.router, prefix="/api/v1")
app.include_router(ipo.router, prefix="/api/v1")
app.include_router(terminal_paper.router, prefix="/api/v1")
