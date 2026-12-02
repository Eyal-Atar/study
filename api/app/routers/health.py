from fastapi import APIRouter

from app.deps import DatabaseDep
from app.errors import ApiError

router = APIRouter()


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/health/ready")
def ready(database: DatabaseDep) -> dict[str, str]:
    """Readiness: the database answers. Sync, so the ping runs in the threadpool."""
    try:
        database.ping(timeout=2.0)
    except Exception as exc:
        raise ApiError("database_unavailable") from exc
    return {"status": "ok", "database": "ok"}
