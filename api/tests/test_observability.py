"""Sentry without personal data or content (S21 Task 4).

The pure scrubbers are tested on hand-made events; one end-to-end test runs a real request
through the app with a fake transport, so nothing reaches the network.
"""

import json
import logging
from collections.abc import Iterator
from typing import Any
from unittest.mock import MagicMock

import psycopg.errors
import pytest
import sentry_sdk
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from app.auth import AuthenticatedUser
from app.config import Settings
from app.observability import init_sentry, scrub_breadcrumb, scrub_event
from tests.tokens import USER_ID, TokenFactory, bearer

FAKE_DSN = "https://public@o0.ingest.invalid/1"
# A user's value. The end-to-end test names it only through this constant, so the source
# lines Sentry attaches to each frame do not contain it.
USER_VALUE = "Calculus"


def _exc_info(exc: BaseException) -> tuple[type[BaseException], BaseException, None]:
    return (type(exc), exc, None)


# --- scrub_event -----------------------------------------------------------------------------


def test_request_loses_body_cookies_query_and_auth_header() -> None:
    event: dict[str, Any] = {
        "request": {
            "url": "https://api.example.com/exams?name=Calculus#frag",
            "method": "POST",
            "query_string": "name=Calculus",
            "data": {"name": "Calculus"},
            "cookies": {"sb": "secret"},
            "headers": {"Authorization": "Bearer abc", "Content-Type": "application/json"},
            "env": {"REMOTE_ADDR": "1.2.3.4"},
        }
    }
    scrubbed = scrub_event(event, {})
    assert scrubbed is not None
    request = scrubbed["request"]
    assert request["url"] == "https://api.example.com/exams"
    assert request["method"] == "POST"
    for key in ("query_string", "data", "cookies", "env"):
        assert key not in request
    assert "Authorization" not in request.get("headers", {})
    assert "Calculus" not in json.dumps(scrubbed)
    assert "abc" not in json.dumps(scrubbed)


def test_user_keeps_only_the_id() -> None:
    event: dict[str, Any] = {"user": {"id": "u1", "email": "a@b.c", "ip_address": "1.2.3.4"}}
    scrubbed = scrub_event(event, {})
    assert scrubbed is not None
    assert scrubbed["user"] == {"id": "u1"}


def test_user_without_an_id_is_dropped() -> None:
    event: dict[str, Any] = {"user": {"ip_address": "1.2.3.4"}}
    scrubbed = scrub_event(event, {})
    assert scrubbed is not None
    assert "user" not in scrubbed


def test_psycopg_message_becomes_class_and_sqlstate() -> None:
    message = "duplicate key value violates unique\n\nDETAIL: Key (name)=(Calculus) exists."
    exc = psycopg.errors.UniqueViolation(message)
    event: dict[str, Any] = {
        "exception": {
            "values": [
                {"type": "UniqueViolation", "module": "psycopg.errors", "value": message},
            ]
        },
        "logentry": {"message": "Unhandled exception"},
    }
    scrubbed = scrub_event(event, {"exc_info": _exc_info(exc)})
    assert scrubbed is not None
    assert scrubbed["exception"]["values"][0]["value"] == "UniqueViolation (23505)"
    assert "Calculus" not in json.dumps(scrubbed)


def test_psycopg_cause_in_a_chain_is_scrubbed_too() -> None:
    inner = psycopg.errors.UniqueViolation("Key (name)=(Calculus)")
    outer = RuntimeError("wrapped")
    outer.__cause__ = inner
    event: dict[str, Any] = {
        "exception": {
            "values": [
                {"type": "UniqueViolation", "module": "psycopg.errors", "value": str(inner)},
                {"type": "RuntimeError", "module": "builtins", "value": "wrapped"},
            ]
        }
    }
    scrubbed = scrub_event(event, {"exc_info": _exc_info(outer)})
    assert scrubbed is not None
    values = scrubbed["exception"]["values"]
    assert values[0]["value"] == "UniqueViolation (23505)"
    assert values[1]["value"] == "wrapped"


def test_psycopg_error_without_sqlstate_keeps_only_the_class() -> None:
    exc = psycopg.OperationalError("connection to host db.example failed for user x")
    event: dict[str, Any] = {
        "exception": {
            "values": [{"type": "OperationalError", "module": "psycopg", "value": str(exc)}]
        }
    }
    scrubbed = scrub_event(event, {"exc_info": _exc_info(exc)})
    assert scrubbed is not None
    assert scrubbed["exception"]["values"][0]["value"] == "OperationalError"


def test_frame_variables_are_removed() -> None:
    event: dict[str, Any] = {
        "exception": {
            "values": [
                {
                    "type": "RuntimeError",
                    "module": "builtins",
                    "value": "x",
                    "stacktrace": {"frames": [{"function": "f", "vars": {"name": "Calculus"}}]},
                }
            ]
        }
    }
    scrubbed = scrub_event(event, {})
    assert scrubbed is not None
    assert "Calculus" not in json.dumps(scrubbed)


def test_http_breadcrumbs_inside_the_event_are_removed() -> None:
    event: dict[str, Any] = {
        "breadcrumbs": {
            "values": [
                {"type": "http", "category": "httplib", "data": {"url": "https://x/o/f.pdf"}},
                {"type": "log", "category": "app.jobs", "message": "job done"},
            ]
        }
    }
    scrubbed = scrub_event(event, {})
    assert scrubbed is not None
    assert scrubbed["breadcrumbs"]["values"] == [
        {"type": "log", "category": "app.jobs", "message": "job done"}
    ]


# --- scrub_breadcrumb ------------------------------------------------------------------------

STORAGE_URL = "https://ref.supabase.co/storage/v1/object/materials/u1/calculus-notes.pdf"


@pytest.mark.parametrize(
    "crumb",
    [
        {"type": "http", "category": "httplib", "data": {"url": STORAGE_URL}},
        {"type": "http", "category": "other", "data": {"url": STORAGE_URL}},
        {"type": "default", "category": "httplib", "data": {"url": STORAGE_URL}},
    ],
)
def test_outgoing_http_breadcrumb_is_dropped(crumb: dict[str, Any]) -> None:
    assert scrub_breadcrumb(crumb, {}) is None


def test_logging_breadcrumb_stays() -> None:
    crumb = {"type": "log", "category": "app.jobs", "level": "info", "message": "job done"}
    assert scrub_breadcrumb(crumb, {}) == crumb


# --- init_sentry -----------------------------------------------------------------------------


def test_no_dsn_means_no_init(monkeypatch: pytest.MonkeyPatch, settings: Settings) -> None:
    init = MagicMock()
    monkeypatch.setattr(sentry_sdk, "init", init)
    init_sentry(settings, component="api")
    init.assert_not_called()


def test_dsn_inits_with_the_privacy_policy(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    init = MagicMock()
    monkeypatch.setattr(sentry_sdk, "init", init)
    configured = settings.model_copy(
        update={
            "sentry_dsn": FAKE_DSN,
            "sentry_environment": "production",
            "sentry_release": "abc123",
        }
    )
    init_sentry(configured, component="worker")
    init.assert_called_once()
    kwargs = init.call_args.kwargs
    assert kwargs["dsn"] == FAKE_DSN
    assert kwargs["environment"] == "production"
    assert kwargs["release"] == "abc123"
    assert kwargs["max_request_body_size"] == "never"
    assert kwargs["traces_sample_rate"] == 0.0
    assert kwargs["before_send"] is scrub_event
    assert kwargs["before_breadcrumb"] is scrub_breadcrumb
    collection = kwargs["data_collection"]
    assert collection["user_info"] is False
    assert collection["cookies"] == {"mode": "off"}
    assert collection["http_headers"] == {"request": {"mode": "off"}}
    assert collection["http_bodies"] == []
    assert collection["url_query_params"] == {"mode": "off"}
    assert collection["gen_ai"] == {"inputs": False, "outputs": False}
    assert collection["stack_frame_variables"] is False
    assert collection["database_query_data"] is False
    disabled = {getattr(i, "identifier", None) for i in kwargs["disabled_integrations"]}
    assert "anthropic" in disabled
    # Errors become events and info lines breadcrumbs; no log line is shipped as a Sentry log.
    logging_integrations = [
        i for i in kwargs["integrations"] if getattr(i, "identifier", None) == "logging"
    ]
    assert len(logging_integrations) == 1
    handler = logging_integrations[0]
    assert handler._logs_handler is None
    assert handler._event_handler.level == logging.ERROR
    assert handler._breadcrumb_handler.level == logging.INFO


# --- end to end ------------------------------------------------------------------------------


class CapturingTransport(Transport):
    def __init__(self) -> None:
        super().__init__()
        self.envelopes: list[Envelope] = []

    def capture_envelope(self, envelope: Envelope) -> None:
        self.envelopes.append(envelope)

    def events(self) -> list[dict[str, Any]]:
        found: list[dict[str, Any]] = []
        for envelope in self.envelopes:
            for item in envelope.items:
                if item.headers.get("type") == "event":
                    payload = item.payload.json
                    assert payload is not None
                    found.append(payload)
        return found


@pytest.fixture
def transport(settings: Settings) -> Iterator[CapturingTransport]:
    fake = CapturingTransport()
    configured = settings.model_copy(update={"sentry_dsn": FAKE_DSN, "sentry_release": "test"})
    init_sentry(configured, component="api", transport=fake)
    try:
        yield fake
    finally:
        client = sentry_sdk.get_client()
        client.close()
        sentry_sdk.get_global_scope().set_client(None)
        sentry_sdk.get_global_scope().remove_tag("component")
        sentry_sdk.get_isolation_scope().set_user(None)


def test_an_unhandled_error_reaches_sentry_without_personal_data(
    transport: CapturingTransport, app: FastAPI, make_token: TokenFactory
) -> None:
    async def explode(request: Request, user: AuthenticatedUser) -> None:
        body = await request.json()
        name = body["name"]
        # Like a real DETAIL line: the user's value inside the database's message.
        raise psycopg.errors.UniqueViolation(f"duplicate key\nDETAIL: Key (name)=({name}) exists.")

    app.add_api_route("/explode", explode, methods=["POST"])
    token = make_token()
    response = TestClient(app, raise_server_exceptions=False).post(
        f"/explode?name={USER_VALUE}&q={USER_VALUE}#frag",
        json={"name": USER_VALUE},
        headers={**bearer(token), "Cookie": "sb-session=cookie-secret"},
    )
    assert response.status_code == 500
    sentry_sdk.flush()

    events = transport.events()
    assert len(events) == 1
    event = events[0]
    dumped = json.dumps(event)
    assert USER_VALUE not in dumped
    assert token not in dumped
    assert "cookie-secret" not in dumped
    assert "student@example.com" not in dumped
    assert event["user"] == {"id": str(USER_ID)}
    assert event["tags"]["component"] == "api"
    request = event["request"]
    assert request["method"] == "POST"
    assert request["url"].endswith("/explode")
    for key in ("data", "cookies", "query_string", "env"):
        assert key not in request
    assert "authorization" not in {name.lower() for name in request.get("headers", {})}
    assert "?" not in request.get("url", "")
    values = event["exception"]["values"]
    assert any(v["value"] == "UniqueViolation (23505)" for v in values)
    for value in values:
        for frame in value.get("stacktrace", {}).get("frames", []):
            assert "vars" not in frame
    crumbs = event.get("breadcrumbs", {}).get("values", [])
    assert not [c for c in crumbs if c.get("type") == "http" or c.get("category") == "httplib"]


def test_an_outgoing_http_call_leaves_no_breadcrumb(
    transport: CapturingTransport, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="app.jobs")
    caplog.set_level(logging.INFO, logger="uvicorn.access")
    sentry_sdk.add_breadcrumb(type="http", category="httplib", data={"url": STORAGE_URL})
    logging.getLogger("app.jobs").info("job done")
    # uvicorn's access line carries the query string; it must never become a breadcrumb.
    logging.getLogger("uvicorn.access").info("GET /courses?name=calculus-secret HTTP/1.1 200")
    logging.getLogger("app.jobs").error("delete_account failed for good")
    sentry_sdk.flush()

    events = transport.events()
    assert len(events) == 1
    crumbs = events[0].get("breadcrumbs", {}).get("values", [])
    assert [c.get("message") for c in crumbs] == ["job done"]
    assert "calculus-notes" not in json.dumps(events[0])


def test_create_app_starts_sentry_as_the_api(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    import app.main

    calls: list[tuple[Settings, str]] = []
    monkeypatch.setattr(app.main, "init_sentry", lambda s, component: calls.append((s, component)))
    app.main.create_app(settings, signing_keys=MagicMock())
    assert calls == [(settings, "api")]
