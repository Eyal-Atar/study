from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

EXPECTED = {
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "strict-transport-security": "max-age=31536000",
}


def _settings(**extra: object) -> Settings:
    return Settings(
        supabase_url="https://test-ref.supabase.co",
        cors_origins=["http://localhost:5173"],
        _env_file=None,
        **extra,  # type: ignore[arg-type]
    )


def _app(**extra: object) -> FastAPI:
    app = create_app(_settings(**extra))

    @app.get("/boom")
    async def boom() -> None:
        raise RuntimeError("boom")

    @app.get("/cached")
    async def cached() -> JSONResponse:
        return JSONResponse({"a": "b"}, headers={"Cache-Control": "max-age=60"})

    return app


def _check(response: Any, cache: str = "no-store") -> None:
    for name, value in EXPECTED.items():
        assert response.headers.get_list(name) == [value], name
    assert response.headers.get_list("cache-control") == [cache]


@pytest.mark.parametrize("path", ["/health", "/nope"])
def test_every_response_has_the_headers(path: str) -> None:
    _check(TestClient(_app()).get(path))


def test_a_500_has_the_headers() -> None:
    response = TestClient(_app(), raise_server_exceptions=False).get("/boom")
    assert response.status_code == 500
    _check(response)


def test_a_cors_preflight_has_the_headers() -> None:
    response = TestClient(_app()).options(
        "/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
    _check(response)


def test_a_handler_cache_control_is_kept() -> None:
    _check(TestClient(_app()).get("/cached"), cache="max-age=60")


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_are_404_when_off(path: str) -> None:
    assert TestClient(_app(api_docs=False)).get(path).status_code == 404


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_are_served_when_on(path: str) -> None:
    assert TestClient(_app(api_docs=True)).get(path).status_code == 200
