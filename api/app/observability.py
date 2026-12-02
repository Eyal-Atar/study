"""Error reporting to Sentry, with no personal data and no content.

The SDK's own data_collection policy turns off everything that could carry a user's data
(identity, cookies, headers, bodies, query strings, AI prompts, frame variables). The two
hooks below are a second layer that holds even if an integration adds something the policy
does not cover:

- scrub_event keeps the request's method and path only, keeps only the user's id, removes
  frame variables, and replaces the message of a psycopg error with its class and SQLSTATE
  (Postgres puts the row's values in DETAIL, for example an exam's name).
- scrub_breadcrumb drops every outgoing HTTP breadcrumb: Storage URLs carry the file's path.
"""

import logging
from typing import TYPE_CHECKING, Any, Literal
from urllib.parse import urlsplit, urlunsplit

import psycopg
import psycopg.errors
import sentry_sdk
from sentry_sdk.integrations.anthropic import AnthropicIntegration
from sentry_sdk.integrations.logging import LoggingIntegration, ignore_logger_for_events
from sentry_sdk.transport import Transport

from app.config import Settings

if TYPE_CHECKING:
    from sentry_sdk.types import DataCollectionUserOptions

# Everything the SDK could collect on its own, off.
DATA_COLLECTION: DataCollectionUserOptions = {
    "user_info": False,
    "cookies": {"mode": "off"},
    "http_headers": {"request": {"mode": "off"}},
    "http_bodies": [],
    "url_query_params": {"mode": "off"},
    "graphql": {"document": False, "variables": False},
    "gen_ai": {"inputs": False, "outputs": False},
    "mcp": {"inputs": False, "outputs": False},
    "database_query_data": False,
    "queues": False,
    "stack_frame_variables": False,
}

# The request fields that say which endpoint failed and nothing about the user.
_REQUEST_KEPT = ("method", "url")


def _is_outgoing_http(crumb: dict[str, Any]) -> bool:
    return crumb.get("type") == "http" or crumb.get("category") == "httplib"


def _exception_chain(exc: BaseException | None) -> list[BaseException]:
    chain: list[BaseException] = []
    while exc is not None and exc not in chain:
        chain.append(exc)
        exc = exc.__cause__ or exc.__context__
    return chain


def _psycopg_summary(value: dict[str, Any], chain: list[BaseException]) -> str:
    name = str(value.get("type") or "DatabaseError")
    sqlstate: str | None = None
    for exc in chain:
        if isinstance(exc, psycopg.Error) and type(exc).__name__ == name:
            sqlstate = exc.sqlstate
            break
    else:
        cls = getattr(psycopg.errors, name, None)
        sqlstate = getattr(cls, "sqlstate", None)
    return f"{name} ({sqlstate})" if sqlstate else name


def _scrub_request(request: dict[str, Any]) -> dict[str, Any]:
    kept = {key: request[key] for key in _REQUEST_KEPT if key in request}
    url = kept.get("url")
    if isinstance(url, str):
        parts = urlsplit(url)
        kept["url"] = urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))
    return kept


def scrub_event(event: Any, hint: Any) -> Any:
    """before_send: remove personal data and content from an event before it leaves."""
    if "request" in event and isinstance(event["request"], dict):
        event["request"] = _scrub_request(event["request"])

    user = event.get("user")
    if isinstance(user, dict) and user.get("id"):
        event["user"] = {"id": user["id"]}
    else:
        event.pop("user", None)

    exc_info = hint.get("exc_info") if isinstance(hint, dict) else None
    chain = _exception_chain(exc_info[1] if exc_info else None)
    for value in (event.get("exception") or {}).get("values") or []:
        module = str(value.get("module") or "")
        if module == "psycopg" or module.startswith("psycopg."):
            value["value"] = _psycopg_summary(value, chain)
        for frame in (value.get("stacktrace") or {}).get("frames") or []:
            frame.pop("vars", None)
    for thread in (event.get("threads") or {}).get("values") or []:
        for frame in (thread.get("stacktrace") or {}).get("frames") or []:
            frame.pop("vars", None)

    crumbs = event.get("breadcrumbs")
    if isinstance(crumbs, dict) and isinstance(crumbs.get("values"), list):
        crumbs["values"] = [c for c in crumbs["values"] if not _is_outgoing_http(c)]
    return event


def scrub_breadcrumb(crumb: Any, hint: Any) -> Any:
    """before_breadcrumb: drop outgoing HTTP calls (their URLs carry file paths)."""
    if _is_outgoing_http(crumb):
        return None
    return crumb


def init_sentry(
    settings: Settings,
    component: Literal["api", "worker"],
    *,
    transport: Transport | None = None,
) -> None:
    """Start error reporting when SENTRY_DSN is set; without it, do nothing.

    `transport` is for tests only: a fake that captures events instead of sending them.
    """
    if not settings.sentry_dsn:
        return
    # uvicorn's access line is the request line with its query string; never a breadcrumb.
    ignore_logger_for_events("uvicorn.access")
    options: dict[str, Any] = {}
    if transport is not None:
        options["transport"] = transport
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.sentry_environment,
        release=settings.sentry_release,
        data_collection=DATA_COLLECTION,
        max_request_body_size="never",
        traces_sample_rate=0.0,
        before_send=scrub_event,
        before_breadcrumb=scrub_breadcrumb,
        integrations=[
            # logger.error and above become issues; INFO lines become breadcrumbs. No line is
            # shipped as a Sentry log (level=None), so log text stays on the machine.
            LoggingIntegration(level=None, event_level=logging.ERROR, breadcrumb_level=logging.INFO)
        ],
        # Prompts and answers are course content; the policy above hides them, and this keeps
        # the integration from wrapping the client at all.
        disabled_integrations=[AnthropicIntegration()],
        **options,
    )
    sentry_sdk.get_global_scope().set_tag("component", component)
