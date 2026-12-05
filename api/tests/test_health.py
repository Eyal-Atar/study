import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from psycopg_pool import PoolTimeout

from app.config import Settings
from app.main import create_app


def test_health_returns_ok(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_api_title_is_the_product_name(client: TestClient) -> None:
    assert isinstance(client.app, FastAPI)
    assert client.app.title == "WhatsNext API"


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


def test_ready_gives_up_on_a_ping_that_hangs(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.routers.health.READY_TIMEOUT_SECONDS", 0.2)

    class Hanging(_FakeDatabase):
        def ping(self, timeout: float = 2.0) -> None:
            time.sleep(1.5)

    client = _app_with(Hanging(), settings)
    started = time.monotonic()
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json()["code"] == "database_unavailable"
    assert time.monotonic() - started < 1.0
