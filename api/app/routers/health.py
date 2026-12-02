import logging

import anyio
from anyio import to_thread
from fastapi import APIRouter

from app.deps import DatabaseDep
from app.errors import ApiError

logger = logging.getLogger(__name__)

router = APIRouter()

# The whole readiness check, network hangs included.
READY_TIMEOUT_SECONDS = 2.0


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready")
async def ready(database: DatabaseDep) -> dict[str, str]:
    """Readiness: the database answers within the deadline.

    The deadline covers a half-open connection too; the abandoned thread ends by itself
    when ping's own timeouts fire, so a stalled database cannot pile up waiting requests.
    """
    try:
        with anyio.fail_after(READY_TIMEOUT_SECONDS):
            await to_thread.run_sync(
                lambda: database.ping(timeout=READY_TIMEOUT_SECONDS), abandon_on_cancel=True
            )
    except Exception as exc:
        logger.warning("readiness ping failed: %s", type(exc).__name__)
        raise ApiError("database_unavailable") from exc
    return {"status": "ok", "database": "ok"}
