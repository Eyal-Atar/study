"""Rate limiting (S21): an IP layer in front of every route, and a user layer after sign-in."""

from typing import Any
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.auth import AuthenticatedUser
from app.config import Settings
from app.main import create_app
from app.ratelimit import SlidingWindowLimiter, UserLimiter, client_key
from tests.tokens import StaticKeys, TokenFactory, add_auth_probe, bearer

WEB_ORIGIN = "http://localhost:5173"
TITLE = "You're going a bit fast for me. Give me a few seconds and try again."


class FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def _settings(**overrides: Any) -> Settings:
    return Settings(
        supabase_url="https://test-ref.supabase.co",
        cors_origins=[WEB_ORIGIN],
        _env_file=None,
        **overrides,
    )


def _add_write_probe(app: FastAPI) -> FastAPI:
    def write(user: AuthenticatedUser) -> dict[str, str]:
        return {"id": str(user.id)}

    for method in ("POST", "PATCH", "DELETE"):
        app.add_api_route("/probe", write, methods=[method])
    return app


def _client(jwks: dict[str, Any], clock: FakeClock, **overrides: Any) -> TestClient:
    app = create_app(_settings(**overrides), signing_keys=StaticKeys(jwks), rate_limit_clock=clock)
    return TestClient(_add_write_probe(add_auth_probe(app)))


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


# The limiter itself


def test_limiter_allows_up_to_the_limit_then_says_how_long_to_wait(clock: FakeClock) -> None:
    limiter = SlidingWindowLimiter(3, 60, clock=clock)
    assert [limiter.hit("a") for _ in range(3)] == [None, None, None]
    clock.advance(10)
    assert limiter.hit("a") == pytest.approx(50)
    assert limiter.hit("b") is None
    clock.advance(50)
    assert limiter.hit("a") is None


def test_limiter_with_zero_is_off(clock: FakeClock) -> None:
    limiter = SlidingWindowLimiter(0, 60, clock=clock)
    assert all(limiter.hit("a") is None for _ in range(1000))


def test_a_key_not_seen_for_ten_minutes_is_dropped(clock: FakeClock) -> None:
    limiter = SlidingWindowLimiter(5, 60, clock=clock)
    limiter.hit("old")
    clock.advance(599)
    limiter.hit("fresh")
    assert limiter.key_count == 2
    clock.advance(2)
    limiter.hit("fresh")
    assert limiter.key_count == 1


def test_above_the_key_cap_the_oldest_key_goes_first(clock: FakeClock) -> None:
    limiter = SlidingWindowLimiter(1, 60, clock=clock, max_keys=3)
    for key in ("k1", "k2", "k3"):
        limiter.hit(key)
        clock.advance(1)
    limiter.hit("k1")  # refreshes k1, which is blocked, so k2 is now the oldest
    limiter.hit("k4")
    assert limiter.key_count == 3
    assert limiter.hit("k2") is None  # k2 was dropped, so it starts afresh
    assert limiter.hit("k1") is not None  # k1 stayed


def test_the_default_key_cap_is_ten_thousand(clock: FakeClock) -> None:
    limiter = SlidingWindowLimiter(1, 60, clock=clock)
    for number in range(10_050):
        limiter.hit(number)
    assert limiter.key_count == 10_000
    assert limiter.hit(0) is None  # the oldest went first
    assert limiter.hit(10_049) is not None


def test_user_limiter_writes_count_separately_and_towards_the_total(clock: FakeClock) -> None:
    limiter = UserLimiter(total_per_minute=5, writes_per_minute=2, clock=clock)
    assert limiter.check("u", "POST") is None
    assert limiter.check("u", "PATCH") is None
    assert limiter.check("u", "DELETE") is not None
    assert limiter.check("u", "GET") is None  # the refused write did not count towards the total
    assert limiter.check("u", "GET") is None
    assert limiter.check("u", "GET") is None
    assert limiter.check("u", "GET") is not None


# The client key


def _scope(headers: dict[str, str], client: tuple[str, int] | None = ("10.0.0.1", 5000)) -> Any:
    return {
        "type": "http",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": client,
    }


def test_client_key_is_the_peer_without_a_configured_header() -> None:
    assert client_key(_scope({"Fly-Client-IP": "1.2.3.4"}), None) == "10.0.0.1"


def test_client_key_is_the_configured_header() -> None:
    assert client_key(_scope({"Fly-Client-IP": "1.2.3.4"}), "Fly-Client-IP") == "1.2.3.4"


def test_client_key_falls_back_to_the_peer_when_the_header_is_missing_or_empty() -> None:
    assert client_key(_scope({}), "Fly-Client-IP") == "10.0.0.1"
    assert client_key(_scope({"Fly-Client-IP": " "}), "Fly-Client-IP") == "10.0.0.1"


# The IP layer, through the app


def test_ip_layer_blocks_the_601st_request_with_a_readable_problem(
    jwks: dict[str, Any], clock: FakeClock
) -> None:
    client = _client(jwks, clock)
    headers = {"Origin": WEB_ORIGIN}
    for _ in range(600):
        assert client.get("/me", headers=headers).status_code == 401
    response = client.get("/me", headers=headers)
    assert response.status_code == 429
    assert response.headers["content-type"] == "application/problem+json"
    assert response.json() == {
        "type": "about:blank",
        "title": TITLE,
        "status": 429,
        "code": "rate_limited",
    }
    retry_after = response.headers["retry-after"]
    assert retry_after.isdigit() and int(retry_after) >= 1
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN
    assert response.headers["x-content-type-options"] == "nosniff"

    clock.advance(61)
    assert client.get("/me", headers=headers).status_code == 401


def test_health_and_options_are_neither_counted_nor_blocked(
    jwks: dict[str, Any], clock: FakeClock
) -> None:
    client = _client(jwks, clock, rate_limit_ip_per_minute=2)
    preflight = {
        "Origin": WEB_ORIGIN,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization",
    }
    for _ in range(5):
        assert client.get("/health").status_code == 200
        assert client.get("/health/ready").status_code == 503  # no database, but not 429
        assert client.options("/me", headers=preflight).status_code == 200
    assert client.get("/me").status_code == 401
    assert client.get("/me").status_code == 401
    assert client.get("/me").status_code == 429
    assert client.get("/health").status_code == 200
    assert client.options("/me", headers=preflight).status_code == 200


def test_ip_layer_keys_on_the_configured_header(jwks: dict[str, Any], clock: FakeClock) -> None:
    client = _client(jwks, clock, rate_limit_ip_per_minute=1, client_ip_header="Fly-Client-IP")
    assert client.get("/me", headers={"Fly-Client-IP": "1.1.1.1"}).status_code == 401
    assert client.get("/me", headers={"Fly-Client-IP": "1.1.1.1"}).status_code == 429
    assert client.get("/me", headers={"Fly-Client-IP": "2.2.2.2"}).status_code == 401
    # Without the header: the peer address, its own key.
    assert client.get("/me").status_code == 401
    assert client.get("/me").status_code == 429


def test_ip_layer_off_with_zero(jwks: dict[str, Any], clock: FakeClock) -> None:
    client = _client(jwks, clock, rate_limit_ip_per_minute=0, rate_limit_user_per_minute=0)
    assert all(client.get("/me").status_code == 401 for _ in range(700))


# The user layer, through the app


def test_user_layer_blocks_the_301st_read(
    jwks: dict[str, Any], clock: FakeClock, make_token: TokenFactory
) -> None:
    client = _client(jwks, clock)
    headers = {**bearer(make_token()), "Origin": WEB_ORIGIN}
    for _ in range(300):
        assert client.get("/probe", headers=headers).status_code == 200
    response = client.get("/probe", headers=headers)
    assert response.status_code == 429
    assert response.json()["code"] == "rate_limited"
    assert response.json()["title"] == TITLE
    assert int(response.headers["retry-after"]) >= 1
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN
    clock.advance(61)
    assert client.get("/probe", headers=headers).status_code == 200


def test_user_layer_blocks_the_61st_write_but_reads_still_pass(
    jwks: dict[str, Any], clock: FakeClock, make_token: TokenFactory
) -> None:
    client = _client(jwks, clock)
    headers = bearer(make_token())
    methods = ("POST", "PATCH", "DELETE")
    for number in range(60):
        assert client.request(methods[number % 3], "/probe", headers=headers).status_code == 200
    for method in methods:
        response = client.request(method, "/probe", headers=headers)
        assert response.status_code == 429
        assert response.json()["code"] == "rate_limited"
    assert client.get("/probe", headers=headers).status_code == 200


def test_two_users_on_one_ip_do_not_block_each_other(
    jwks: dict[str, Any], clock: FakeClock, make_token: TokenFactory
) -> None:
    client = _client(jwks, clock)
    first = bearer(make_token())
    second = bearer(make_token(sub=str(uuid4())))
    for _ in range(60):
        client.post("/probe", headers=first)
    assert client.post("/probe", headers=first).status_code == 429
    assert client.post("/probe", headers=second).status_code == 200


def test_user_layer_off_with_zero(
    jwks: dict[str, Any], clock: FakeClock, make_token: TokenFactory
) -> None:
    client = _client(jwks, clock, rate_limit_user_per_minute=0, rate_limit_user_writes_per_minute=0)
    headers = bearer(make_token())
    assert all(client.post("/probe", headers=headers).status_code == 200 for _ in range(100))


def test_each_app_gets_its_own_limiters(jwks: dict[str, Any], clock: FakeClock) -> None:
    first = _client(jwks, clock, rate_limit_ip_per_minute=1)
    first.get("/me")
    assert first.get("/me").status_code == 429
    second = _client(jwks, clock, rate_limit_ip_per_minute=1)
    assert second.get("/me").status_code == 401


def test_rate_limit_settings_default_to_the_agreed_values() -> None:
    settings = Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)
    assert settings.rate_limit_ip_per_minute == 600
    assert settings.rate_limit_user_per_minute == 300
    assert settings.rate_limit_user_writes_per_minute == 60
    assert settings.client_ip_header is None


def test_rate_limit_settings_refuse_negative_values() -> None:
    with pytest.raises(ValueError):
        Settings(
            supabase_url="https://test-ref.supabase.co", _env_file=None, rate_limit_ip_per_minute=-1
        )
