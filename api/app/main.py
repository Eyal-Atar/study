import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth import SigningKeySource, TokenVerifier, jwks_client
from app.config import Settings
from app.db.pool import Database
from app.errors import CatchAllMiddleware, SecurityHeadersMiddleware, register_error_handlers
from app.observability import init_sentry
from app.ratelimit import Clock, IpRateLimitMiddleware, SlidingWindowLimiter, UserLimiter
from app.routers import (
    account,
    blocks,
    busy_events,
    closures,
    commitments,
    exams,
    free_time,
    friction,
    generation,
    health,
    jobs,
    materials,
    me,
    moed_b,
    plan,
    progress,
    push,
    review,
    tasks,
    timetables,
    topics,
)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def create_app(
    settings: Settings | None = None,
    *,
    signing_keys: SigningKeySource | None = None,
    database: Database | None = None,
    clock: Callable[[], datetime] | None = None,
    rate_limit_clock: Clock = time.monotonic,
) -> FastAPI:
    """Build the app. A `database` passed in is owned by the caller: never opened or closed here.

    Every app gets its own rate limiters, so apps (and tests) never share counts.
    """
    settings = settings if settings is not None else Settings()
    # A no-op without SENTRY_DSN, which is how every test runs.
    init_sentry(settings, component="api")
    keys = signing_keys if signing_keys is not None else jwks_client(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if database is not None or not settings.database_url:
            yield
            return
        owned = Database(settings.database_url)
        owned.open()
        app.state.database = owned
        try:
            yield
        finally:
            app.state.database = None
            owned.close()

    app = FastAPI(
        title="WhatsNext API",
        lifespan=lifespan,
        docs_url="/docs" if settings.api_docs else None,
        redoc_url="/redoc" if settings.api_docs else None,
        openapi_url="/openapi.json" if settings.api_docs else None,
    )
    app.state.settings = settings
    app.state.token_verifier = TokenVerifier(keys, issuer=settings.jwt_issuer)
    app.state.database = database
    app.state.clock = clock if clock is not None else _utc_now
    app.state.user_limiter = UserLimiter(
        total_per_minute=settings.rate_limit_user_per_minute,
        writes_per_minute=settings.rate_limit_user_writes_per_minute,
        clock=rate_limit_clock,
    )
    register_error_handlers(app)
    # Added first, so it sits inside CORSMiddleware and a 500 still gets CORS headers.
    app.add_middleware(CatchAllMiddleware)
    # Between the two: inside CORSMiddleware, so a 429 gets CORS headers and a preflight never
    # reaches it; outside CatchAllMiddleware, so a refused request costs no route work.
    app.add_middleware(
        IpRateLimitMiddleware,
        limiter=SlidingWindowLimiter(settings.rate_limit_ip_per_minute, clock=rate_limit_clock),
        client_ip_header=settings.client_ip_header,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        max_age=600,
    )
    # Added last, so it is outermost: it wraps CORSMiddleware (preflight answers) and, through it,
    # CatchAllMiddleware (the 500 problem), so every response gets the security headers.
    app.add_middleware(SecurityHeadersMiddleware)
    app.include_router(health.router)
    app.include_router(me.router)
    app.include_router(exams.router)
    # Before tasks: /tasks/{task_id}/split is its own route, not a task path.
    app.include_router(friction.router)
    app.include_router(tasks.router)
    app.include_router(blocks.router)
    app.include_router(plan.router)
    app.include_router(review.router)
    app.include_router(materials.router)
    app.include_router(jobs.router)
    app.include_router(generation.router)
    app.include_router(topics.router)
    app.include_router(account.router)
    app.include_router(progress.router)
    app.include_router(push.router)
    app.include_router(commitments.router)
    app.include_router(busy_events.router)
    app.include_router(free_time.router)
    app.include_router(timetables.router)
    app.include_router(closures.router)
    app.include_router(moed_b.router)
    return app
