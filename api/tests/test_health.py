import pytest
from fastapi.testclient import TestClient
from psycopg_pool import PoolTimeout

from app.config import Settings
from app.main import create_app


def test_health_returns_ok(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


class _FakeDatabase:
    def __init__(self, error: Exception | None = None) -> None:
        self.error = error

    def ping(self, timeout: float = 2.0) -> None:
        if self.error is not None:
            raise self.error


def _app_with(database: object, settings: Settings) -> TestClient:
    return TestClient(create_app(settings, database=database))  # type: ignore[arg-type]


def test_ready_ok_with_a_live_database(api: TestClient) -> None:
    response = api.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_ready_without_database_url_is_503(client: TestClient) -> None:
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json()["code"] == "database_unavailable"


@pytest.mark.parametrize("error", [RuntimeError("boom"), PoolTimeout("slow")])
def test_ready_when_the_database_does_not_answer_is_503(
    settings: Settings, error: Exception
) -> None:
    response = _app_with(_FakeDatabase(error), settings).get("/health/ready")
    assert response.status_code == 503
    assert response.json()["code"] == "database_unavailable"


def test_health_needs_no_database(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}
