import json
import logging
from collections.abc import Callable
from typing import Any

import anthropic
import httpx2
import pytest

from app.ai.client import AiError, AnthropicAnalysisClient
from app.config import Settings

SCHEMA = {"type": "object", "properties": {"a": {"type": "string"}}}
KEY = "sk-ant-secret-key"


def _event(kind: str, data: dict[str, Any]) -> str:
    return f"event: {kind}\ndata: {json.dumps({'type': kind, **data})}\n\n"


def _sse(text: str = '{"a":"b"}') -> bytes:
    events = [
        _event(
            "message_start",
            {
                "message": {
                    "id": "msg_1",
                    "type": "message",
                    "role": "assistant",
                    "model": "test-model",
                    "content": [],
                    "stop_reason": None,
                    "stop_sequence": None,
                    "usage": {"input_tokens": 120, "output_tokens": 1},
                }
            },
        ),
        _event("content_block_start", {"index": 0, "content_block": {"type": "text", "text": ""}}),
        _event(
            "content_block_delta",
            {"index": 0, "delta": {"type": "text_delta", "text": text}},
        ),
        _event("content_block_stop", {"index": 0}),
        _event(
            "message_delta",
            {
                "delta": {"stop_reason": "end_turn", "stop_sequence": None},
                "usage": {"output_tokens": 42},
            },
        ),
        _event("message_stop", {}),
    ]
    return "".join(events).encode()


def _client(
    transport: httpx2.MockTransport, on_event: Callable[[Any], None] | None = None
) -> AnthropicAnalysisClient:
    return AnthropicAnalysisClient(
        api_key=KEY,
        model="test-model",
        effort="medium",
        max_tokens=1000,
        timeout=5.0,
        http_client=anthropic.DefaultHttpxClient(transport=transport),
        max_retries=0,
        on_event=on_event,
    )


def _error_client(status: int, kind: str) -> AnthropicAnalysisClient:
    body = {"type": "error", "error": {"type": kind, "message": "x"}}
    return _client(httpx2.MockTransport(lambda request: httpx2.Response(status, json=body)))


def _call(client: AnthropicAnalysisClient) -> Any:
    return client.complete(
        system="sys", messages=[{"role": "user", "content": "hi"}], schema=SCHEMA
    )


def test_request_uses_the_configured_model_and_json_schema() -> None:
    bodies: list[dict[str, Any]] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        bodies.append(json.loads(request.content))
        return httpx2.Response(200, headers={"content-type": "text/event-stream"}, content=_sse())

    _call(_client(httpx2.MockTransport(handler)))
    body = bodies[0]
    assert body["model"] == "test-model"
    assert body["stream"] is True
    assert body["max_tokens"] == 1000
    assert body["system"] == "sys"
    assert body["output_config"]["effort"] == "medium"
    assert body["output_config"]["format"] == {"type": "json_schema", "schema": SCHEMA}
    for absent in ("tool_choice", "temperature", "thinking", "tools"):
        assert absent not in body
    assert "cache_control" not in json.dumps(body)


def test_reply_carries_text_usage_and_stop_reason() -> None:
    transport = httpx2.MockTransport(
        lambda request: httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, content=_sse()
        )
    )
    result = _call(_client(transport))
    assert result.text == '{"a":"b"}'
    assert result.stop_reason == "end_turn"
    assert result.usage.model == "test-model"
    assert result.usage.input_tokens == 120
    assert result.usage.output_tokens == 42
    assert result.usage.cache_creation_input_tokens == 0
    assert result.usage.cache_read_input_tokens == 0
    assert result.content[0].type == "text"


def test_overloaded_is_ai_unavailable() -> None:
    with pytest.raises(AiError) as info:
        _call(_error_client(529, "overloaded_error"))
    assert info.value.code == "ai_unavailable"
    assert info.value.retry is True


def test_bad_request_is_ai_rejected() -> None:
    with pytest.raises(AiError) as info:
        _call(_error_client(400, "invalid_request_error"))
    assert info.value.code == "ai_rejected"
    assert info.value.retry is False


def test_auth_error_is_ai_not_configured() -> None:
    with pytest.raises(AiError) as info:
        _call(_error_client(401, "authentication_error"))
    assert info.value.code == "ai_not_configured"
    assert info.value.retry is False


def test_connection_error_is_ai_unavailable() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ConnectError("down")

    with pytest.raises(AiError) as info:
        _call(_client(httpx2.MockTransport(handler)))
    assert info.value.code == "ai_unavailable"
    assert info.value.retry is True


def test_errors_log_class_and_status_only(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level("WARNING"), pytest.raises(AiError):
        _call(_error_client(529, "overloaded_error"))
    assert "OverloadedError" in caplog.text
    assert "529" in caplog.text
    assert KEY not in caplog.text


def test_repr_hides_the_key() -> None:
    assert KEY not in repr(_client(httpx2.MockTransport(lambda r: httpx2.Response(500))))


def _settings(key: str | None, model: str | None) -> Settings:
    return Settings(
        supabase_url="https://test-ref.supabase.co",
        anthropic_api_key=key,
        ai_model_analysis=model,
        _env_file=None,
    )


def test_from_settings_requires_key_and_model() -> None:
    for key, model in ((None, None), (KEY, None), (None, "test-model")):
        with pytest.raises(AiError) as info:
            AnthropicAnalysisClient.from_settings(_settings(key, model))
        assert info.value.code == "ai_not_configured"
    client = AnthropicAnalysisClient.from_settings(_settings(KEY, "test-model"))
    assert KEY not in repr(client)


@pytest.mark.parametrize(
    ("status", "kind", "code"),
    [
        (429, "rate_limit_error", "ai_unavailable"),
        (500, "api_error", "ai_unavailable"),
        (403, "permission_error", "ai_not_configured"),
    ],
)
def test_status_mapping(status: int, kind: str, code: str) -> None:
    with pytest.raises(AiError) as info:
        _call(_error_client(status, kind))
    assert info.value.code == code
    assert info.value.retry is (code == "ai_unavailable")


def test_timeout_is_ai_unavailable() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("slow")

    with pytest.raises(AiError) as info:
        _call(_client(httpx2.MockTransport(handler)))
    assert info.value.code == "ai_unavailable"
    assert info.value.retry is True


def test_error_event_mid_stream_is_ai_unavailable() -> None:
    start = _sse().decode().split("event: content_block_start")[0]
    error = _event("error", {"error": {"type": "overloaded_error", "message": "x"}})
    transport = httpx2.MockTransport(
        lambda request: httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, content=(start + error).encode()
        )
    )
    with pytest.raises(AiError) as info:
        _call(_client(transport))
    assert info.value.code == "ai_unavailable"
    assert info.value.retry is True


def _message_error(status: int, kind: str, message: str) -> AnthropicAnalysisClient:
    body = {"type": "error", "error": {"type": kind, "message": message}}
    return _client(httpx2.MockTransport(lambda request: httpx2.Response(status, json=body)))


def test_billing_error_is_no_credit(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.ERROR), pytest.raises(AiError) as info:
        _call(_error_client(402, "billing_error"))
    assert info.value.code == "ai_no_credit"
    assert info.value.retry is False
    assert any(
        r.levelno == logging.ERROR and "status=402" in r.getMessage() for r in caplog.records
    )


def test_billing_error_type_on_another_status_is_no_credit() -> None:
    with pytest.raises(AiError) as info:
        _call(_error_client(400, "billing_error"))
    assert info.value.code == "ai_no_credit"


def test_credit_balance_400_is_no_credit(caplog: pytest.LogCaptureFixture) -> None:
    message = "Your credit balance is too low to access the Anthropic API."
    with caplog.at_level(logging.DEBUG), pytest.raises(AiError) as info:
        _call(_message_error(400, "invalid_request_error", message))
    assert info.value.code == "ai_no_credit"
    assert info.value.retry is False
    assert "credit balance" not in caplog.text.lower()


def test_other_400_is_still_rejected() -> None:
    with pytest.raises(AiError) as info:
        _call(_message_error(400, "invalid_request_error", "messages: bad"))
    assert info.value.code == "ai_rejected"


def test_spend_limit_and_org_on_hold_are_no_credit(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.ERROR)
    for status, kind, code in (
        (429, "rate_limit_error", "enforced_spend_limit_reached"),
        (400, "invalid_request_error", "organization_on_hold"),
    ):
        body = {
            "type": "error",
            "error": {"type": kind, "message": "x", "details": {"error_code": code}},
        }
        client = _client(
            httpx2.MockTransport(lambda r, s=status, b=body: httpx2.Response(s, json=b))
        )
        with pytest.raises(AiError) as info:
            _call(client)
        assert info.value.code == "ai_no_credit", code
        assert any(
            r.levelno == logging.ERROR and f"status={status}" in r.getMessage()
            for r in caplog.records
        ), code
        caplog.clear()
        assert info.value.retry is False


@pytest.mark.parametrize("scope", ["API", "workspace API"])
def test_specified_usage_limit_400_is_no_credit(
    scope: str, caplog: pytest.LogCaptureFixture
) -> None:
    message = (
        f"You have reached your specified {scope} usage limits. "
        "You will regain access on 2026-12-01 at 00:00 UTC."
    )
    with caplog.at_level(logging.ERROR), pytest.raises(AiError) as info:
        _call(_message_error(400, "invalid_request_error", message))
    assert info.value.code == "ai_no_credit"
    assert info.value.retry is False
    assert any(
        r.levelno == logging.ERROR and "claude account has no credit" in r.getMessage()
        for r in caplog.records
    )


def test_enforced_spend_limit_429_is_no_credit_without_retry() -> None:
    body = {
        "type": "error",
        "error": {
            "type": "rate_limit_error",
            "message": "Spend limit reached.",
            "details": {"error_code": "enforced_spend_limit_reached"},
        },
    }
    client = _client(httpx2.MockTransport(lambda r: httpx2.Response(429, json=body)))
    with pytest.raises(AiError) as info:
        _call(client)
    assert info.value.code == "ai_no_credit"
    assert info.value.retry is False


def test_plain_429_is_still_unavailable_with_retry() -> None:
    with pytest.raises(AiError) as info:
        _call(_message_error(429, "rate_limit_error", "Rate limited."))
    assert info.value.code == "ai_unavailable"
    assert info.value.retry is True


def _stream_transport(content: bytes) -> httpx2.MockTransport:
    return httpx2.MockTransport(
        lambda request: httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, content=content
        )
    )


def _keepalive_count(content: bytes) -> tuple[int, Any]:
    calls: list[int] = []
    result = _client(_stream_transport(content)).complete(
        system="sys",
        messages=[{"role": "user", "content": "hi"}],
        schema=SCHEMA,
        keepalive=lambda: calls.append(1),
    )
    return len(calls), result


def test_keepalive_runs_on_stream_events() -> None:
    plain = _sse()
    ping = ("event: ping\ndata: " + json.dumps({"type": "ping"}) + "\n\n").encode()
    with_pings = plain.replace(b"event: message_stop", ping * 3 + b"event: message_stop")
    base, result = _keepalive_count(plain)
    assert result.text == '{"a":"b"}'
    assert base >= 6  # at least one call per event of the stream
    # The SDK drops ping events before the iterator, so they parse fine but do not call keepalive.
    pinged, pinged_result = _keepalive_count(with_pings)
    assert pinged_result.text == '{"a":"b"}'
    assert pinged >= 6


def test_from_settings_passes_max_retries() -> None:
    settings = _settings(KEY, "test-model").model_copy(update={"ai_max_retries": 4})
    client = AnthropicAnalysisClient.from_settings(settings)
    assert client._client.max_retries == 4


class _Stop(BaseException):
    pass


class _Boom(Exception):
    pass


@pytest.mark.parametrize("exc", [_Stop, _Boom])
def test_keepalive_exception_escapes_unchanged(exc: type[BaseException]) -> None:
    def keepalive() -> None:
        raise exc

    client = _client(_stream_transport(_sse()))
    with pytest.raises(exc):
        client.complete(
            system="sys",
            messages=[{"role": "user", "content": "hi"}],
            schema=SCHEMA,
            keepalive=keepalive,
        )


def test_malformed_error_body_never_raises_attribute_error() -> None:
    transport = httpx2.MockTransport(
        lambda r: httpx2.Response(400, json={"type": "error", "error": "boom"})
    )
    with pytest.raises(AiError) as info:
        _call(_client(transport))
    assert info.value.code == "ai_rejected"


def test_on_event_sees_every_stream_event_in_order() -> None:
    events: list[Any] = []
    _call(_client(_stream_transport(_sse()), on_event=events.append))
    # The SDK adds a convenience "text" event right after each text delta. A consumer that counts
    # content must use only the raw content_block_* events, or it counts every chunk twice.
    assert [event.type for event in events] == [
        "message_start",
        "content_block_start",
        "content_block_delta",
        "text",
        "content_block_stop",
        "message_delta",
        "message_stop",
    ]
    delta = events[2]
    assert delta.delta.type == "text_delta"
    assert delta.delta.text == '{"a":"b"}'
    assert events[3].text == '{"a":"b"}'


def test_on_event_default_none_changes_nothing() -> None:
    result = _call(_client(_stream_transport(_sse())))
    assert result.text == '{"a":"b"}'
    assert result.stop_reason == "end_turn"
    assert _client(_stream_transport(_sse()))._on_event is None


def test_on_event_runs_before_keepalive() -> None:
    order: list[str] = []
    client = _client(_stream_transport(_sse()), on_event=lambda event: order.append("e"))
    client.complete(
        system="sys",
        messages=[{"role": "user", "content": "hi"}],
        schema=SCHEMA,
        keepalive=lambda: order.append("k"),
    )
    assert order[:4] == ["e", "k", "e", "k"]
    assert len(order) % 2 == 0
    assert order == ["e", "k"] * (len(order) // 2)


def test_on_event_error_surfaces_like_any_error() -> None:
    def boom(event: Any) -> None:
        raise RuntimeError("observer bug")

    with pytest.raises(RuntimeError, match="observer bug"):
        _call(_client(_stream_transport(_sse()), on_event=boom))


def test_from_settings_has_no_observer() -> None:
    settings = _settings(KEY, "test-model").model_copy(update={"ai_model_timetable": "tt-model"})
    assert AnthropicAnalysisClient.from_settings(settings)._on_event is None
    assert AnthropicAnalysisClient.for_timetable(settings)._on_event is None


def _sse_chunks(chunks: list[str], *, thinking: str | None = None) -> bytes:
    """A stream with several text_delta events, after an optional thinking block."""
    start = _event(
        "message_start",
        {
            "message": {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "model": "test-model",
                "content": [],
                "stop_reason": None,
                "stop_sequence": None,
                "usage": {"input_tokens": 120, "output_tokens": 1},
            }
        },
    )
    events = [start]
    index = 0
    if thinking is not None:
        events += [
            _event(
                "content_block_start",
                {
                    "index": 0,
                    "content_block": {"type": "thinking", "thinking": "", "signature": ""},
                },
            ),
            _event(
                "content_block_delta",
                {"index": 0, "delta": {"type": "thinking_delta", "thinking": thinking}},
            ),
            _event("content_block_stop", {"index": 0}),
        ]
        index = 1
    events.append(
        _event(
            "content_block_start", {"index": index, "content_block": {"type": "text", "text": ""}}
        )
    )
    events += [
        _event(
            "content_block_delta",
            {"index": index, "delta": {"type": "text_delta", "text": chunk}},
        )
        for chunk in chunks
    ]
    events += [
        _event("content_block_stop", {"index": index}),
        _event(
            "message_delta",
            {
                "delta": {"stop_reason": "end_turn", "stop_sequence": None},
                "usage": {"output_tokens": 42},
            },
        ),
        _event("message_stop", {}),
    ]
    return "".join(events).encode()


def test_on_text_receives_each_text_delta() -> None:
    chunks: list[str] = []
    result = _client(_stream_transport(_sse_chunks(['{"a":', '"b"}']))).complete(
        system="sys",
        messages=[{"role": "user", "content": "hi"}],
        schema=SCHEMA,
        on_text=chunks.append,
    )
    assert chunks == ['{"a":', '"b"}']
    assert result.text == '{"a":"b"}'


def test_without_on_text_everything_is_as_before() -> None:
    result = _call(_client(_stream_transport(_sse_chunks(['{"a":', '"b"}']))))
    assert result.text == '{"a":"b"}'
    assert result.stop_reason == "end_turn"


def test_on_text_runs_before_keepalive_on_the_same_event() -> None:
    order: list[str] = []
    _client(_stream_transport(_sse_chunks(["x"]))).complete(
        system="sys",
        messages=[{"role": "user", "content": "hi"}],
        schema=SCHEMA,
        keepalive=lambda: order.append("k"),
        on_text=lambda text: order.append("t"),
    )
    # keepalive runs once per event; on_text only on the text delta, and before its keepalive
    assert order.count("t") == 1
    at = order.index("t")
    assert at + 1 < len(order) and order[at + 1] == "k"
    assert at == 0 or order[at - 1] == "k"


def test_thinking_deltas_do_not_reach_on_text() -> None:
    chunks: list[str] = []
    _client(_stream_transport(_sse_chunks(['{"a":"b"}'], thinking="hmm"))).complete(
        system="sys",
        messages=[{"role": "user", "content": "hi"}],
        schema=SCHEMA,
        on_text=chunks.append,
    )
    assert chunks == ['{"a":"b"}']
