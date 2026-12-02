"""Tests for the partial JSON scanner and the stream observer (S61 Task 2)."""

import json
from collections.abc import Callable, Iterator
from types import SimpleNamespace
from typing import Any

import anthropic
import httpx2

from app.ai.client import AnthropicAnalysisClient
from eval.latency_stream import ObjectScanner, StreamObserver

TOPICS: list[dict[str, Any]] = [
    {"key": "T1", "name": "Limits", "weight": 3, "evidence": "slides 1-4"},
    {"key": "T2", "name": "Series", "weight": 2, "evidence": ""},
]
TASKS: list[dict[str, Any]] = [
    {
        "key": "K1",
        "title": "Read limits",
        "kind": "learn",
        "topic_key": "T1",
        "minutes": 30,
        "focus": 5,
        "depends_on": None,
        "material_key": "M1",
        "reason": "basics",
    },
    {
        "key": "K2",
        "title": "Practice series",
        "kind": "practice",
        "topic_key": None,
        "minutes": 45,
        "focus": 6,
        "depends_on": "K1",
        "material_key": None,
        "reason": "",
    },
    {
        "key": "K3",
        "title": "Review all",
        "kind": "review",
        "topic_key": "T2",
        "minutes": 20,
        "focus": 4,
        "depends_on": None,
        "material_key": None,
        "reason": "end",
    },
]
GAPS: list[dict[str, Any]] = [
    {"topic": "Proofs", "note": "no material"},
    {"topic": "Taylor", "note": ""},
]
DOC = {"topics": TOPICS, "tasks": TASKS, "gaps": GAPS}
EXPECTED = (
    [("topics", t) for t in TOPICS] + [("tasks", t) for t in TASKS] + [("gaps", g) for g in GAPS]
)


def _text(doc: Any = DOC, *, ascii_only: bool = True) -> str:
    return json.dumps(doc, ensure_ascii=ascii_only)


def _feed_all(chunks: list[str]) -> list[tuple[str, dict[str, Any]]]:
    scanner = ObjectScanner()
    found: list[tuple[str, dict[str, Any]]] = []
    for chunk in chunks:
        found.extend(scanner.feed(chunk))
    return found


# --- ObjectScanner ---------------------------------------------------------------------


def test_scanner_one_chunk_returns_every_object_in_order() -> None:
    assert _feed_all([_text()]) == EXPECTED


def test_scanner_any_two_chunk_cut_and_char_by_char_match() -> None:
    text = _text()
    for cut in range(len(text)):
        assert _feed_all([text[:cut], text[cut:]]) == EXPECTED, cut
    assert _feed_all(list(text)) == EXPECTED


def test_scanner_compact_and_pretty_json_both_work() -> None:
    assert _feed_all([json.dumps(DOC, separators=(",", ":"))]) == EXPECTED
    assert _feed_all([json.dumps(DOC, indent=2)]) == EXPECTED


def test_scanner_tricky_strings_close_once_at_the_right_place() -> None:
    tricky = dict(TASKS[0], title='a } b { c "q" \\', reason='מבוא {לגבולות} \\\\ "x" end\\')
    doc = {"topics": [], "tasks": [tricky, TASKS[1]], "gaps": []}
    for ascii_only in (True, False):
        text = _text(doc, ascii_only=ascii_only)
        expected = [("tasks", tricky), ("tasks", TASKS[1])]
        assert _feed_all([text]) == expected
        assert _feed_all(list(text)) == expected
        for cut in range(len(text)):
            assert _feed_all([text[:cut], text[cut:]]) == expected, (ascii_only, cut)
        # The first object closes exactly at the end of its own text, not before.
        end = text.index(json.dumps(tricky, ensure_ascii=ascii_only)) + len(
            json.dumps(tricky, ensure_ascii=ascii_only)
        )
        scanner = ObjectScanner()
        assert scanner.feed(text[: end - 1]) == []
        assert scanner.feed(text[end - 1 : end]) == [("tasks", tricky)]


def test_scanner_escape_split_at_chunk_end() -> None:
    task = dict(TASKS[0], title='x\\"} {y\\\\')
    text = _text({"topics": [], "tasks": [task], "gaps": []})
    backslash = text.index("\\")
    found = _feed_all([text[: backslash + 1], text[backslash + 1 :]])
    assert found == [("tasks", task)]


def test_scanner_unicode_escape_split_mid_sequence() -> None:
    task = dict(TASKS[0], title="א")
    text = _text({"topics": [], "tasks": [task], "gaps": []})
    at = text.index("\\u05d0")
    for offset in range(1, 6):
        assert _feed_all([text[: at + offset], text[at + offset :]]) == [("tasks", task)]


def test_scanner_nulls_are_not_objects() -> None:
    doc = {"topics": [], "tasks": TASKS, "gaps": []}
    found = _feed_all([_text(doc)])
    assert [key for key, _ in found] == ["tasks"] * 3
    assert found[1][1]["topic_key"] is None
    assert found[1][1]["material_key"] is None


def test_scanner_drops_an_unparseable_object_silently() -> None:
    text = '{"topics": [], "tasks": [{"title": "a",}, ' + json.dumps(TASKS[0]) + "]}"
    assert _feed_all([text]) == [("tasks", TASKS[0])]


# --- StreamObserver --------------------------------------------------------------------


def _clock(values: list[float]) -> Callable[[], float]:
    it: Iterator[float] = iter(values)
    return lambda: next(it)


def _ev(kind: str, **fields: Any) -> SimpleNamespace:
    return SimpleNamespace(type=kind, **fields)


def _start() -> SimpleNamespace:
    return _ev("message_start")


def _block(kind: str) -> SimpleNamespace:
    return _ev("content_block_start", content_block=SimpleNamespace(type=kind))


def _delta(text: str) -> SimpleNamespace:
    return _ev("content_block_delta", delta=SimpleNamespace(type="text_delta", text=text))


def _thinking_delta() -> SimpleNamespace:
    return _ev("content_block_delta", delta=SimpleNamespace(type="thinking_delta", thinking="hm"))


def _tasks_text(tasks: list[dict[str, Any]]) -> str:
    return _text({"topics": TOPICS, "tasks": tasks, "gaps": GAPS})


def test_observer_thinking_then_text() -> None:
    text = _tasks_text(TASKS)
    first_end = text.index("}", text.index('"K1"')) + 1
    # clock: start, message_start, thinking block, thinking delta, block stop,
    # text block, delta 1, delta 2, block stop, message_stop
    observer = StreamObserver(
        clock=_clock([100.0, 101.0, 101.5, 102.0, 103.0, 103.5, 104.0, 105.0, 105.5, 106.0])
    )
    observer.start()
    for event in (
        _start(),
        _block("thinking"),
        _thinking_delta(),
        _ev("content_block_stop"),
        _block("text"),
        _delta(text[:first_end]),
        _delta(text[first_end:]),
        _ev("content_block_stop"),
        _ev("message_stop"),
    ):
        observer(event)
    assert len(observer.attempts) == 1
    attempt = observer.attempts[0]
    assert attempt.thinking_seen is True
    assert attempt.t_first_event == 1.0
    assert attempt.t_text_start == 4.0
    assert attempt.t_end == 6.0
    assert attempt.t_first_event < attempt.t_text_start < attempt.t_end
    assert attempt.topics_closed == 2
    assert [(t.t, t.title, t.kind, t.minutes, t.cumulative_minutes) for t in attempt.tasks] == [
        (4.0, "Read limits", "learn", 30, 30),
        (5.0, "Practice series", "practice", 45, 75),
        (5.0, "Review all", "review", 20, 95),
    ]


def test_observer_without_thinking() -> None:
    observer = StreamObserver(clock=_clock([0.0, 0.5, 0.7, 2.0, 3.0]))
    observer.start()
    for event in (_start(), _block("text"), _delta(_tasks_text(TASKS)), _ev("message_stop")):
        observer(event)
    attempt = observer.attempts[0]
    assert attempt.thinking_seen is False
    assert attempt.t_first_event == 0.5
    assert attempt.t_text_start == 2.0
    assert attempt.t_end == 3.0
    assert [t.t for t in attempt.tasks] == [2.0, 2.0, 2.0]


def test_observer_second_message_start_is_a_new_attempt() -> None:
    observer = StreamObserver(clock=_clock([float(i) for i in range(20)]))
    observer.start()
    for event in (
        _start(),
        _delta(_tasks_text(TASKS[:2])),
        _ev("message_stop"),
        _start(),
        _delta(_tasks_text([TASKS[2], TASKS[0]])),
        _ev("message_stop"),
    ):
        observer(event)
    assert len(observer.attempts) == 2
    first, second = observer.attempts
    assert [t.cumulative_minutes for t in first.tasks] == [30, 75]
    assert [t.cumulative_minutes for t in second.tasks] == [20, 50]
    assert (first.t_first_event, first.t_text_start, first.t_end) == (1.0, 2.0, 3.0)
    assert (second.t_first_event, second.t_text_start, second.t_end) == (4.0, 5.0, 6.0)


def test_observer_event_before_message_start_joins_the_first_attempt() -> None:
    observer = StreamObserver(clock=_clock([0.0, 1.0, 2.0, 3.0]))
    observer.start()
    observer(_ev("content_block_stop"))
    observer(_start())
    observer(_ev("message_stop"))
    assert len(observer.attempts) == 1
    assert observer.attempts[0].t_first_event == 1.0
    assert observer.attempts[0].t_end == 3.0


def test_observer_ignores_sdk_text_and_thinking_events() -> None:
    text = _tasks_text(TASKS)
    observer = StreamObserver(clock=_clock([float(i) for i in range(20)]))
    observer.start()
    observer(_start())
    observer(_ev("text", text=text, snapshot=text))
    observer(_ev("thinking", thinking="hm", snapshot="hm"))
    observer(_thinking_delta())
    observer(_ev("ping"))
    observer(_ev("content_block_delta", delta=SimpleNamespace(type="signature_delta")))
    attempt = observer.attempts[0]
    assert attempt.t_text_start is None
    assert attempt.t_end is None
    assert attempt.thinking_seen is False
    assert attempt.tasks == []
    assert attempt.topics_closed == 0
    observer(_delta(text))
    observer(_ev("text", text=text, snapshot=text))
    assert len(attempt.tasks) == 3


def test_observer_missing_task_fields_default() -> None:
    observer = StreamObserver(clock=_clock([0.0, 1.0, 2.0]))
    observer.start()
    observer(_start())
    observer(_delta('{"topics": [], "tasks": [{"key": "K1"}], "gaps": []}'))
    task = observer.attempts[0].tasks[0]
    assert (task.title, task.kind, task.minutes, task.cumulative_minutes) == ("", "", 0, 0)


def test_observer_start_again_resets_everything() -> None:
    observer = StreamObserver(clock=_clock([10.0, 11.0, 12.0, 50.0, 52.0, 53.0]))
    observer.start()
    observer(_start())
    observer(_delta(_tasks_text(TASKS)[:200]))
    observer.start()
    assert observer.attempts == []
    observer(_start())
    observer(_delta(_tasks_text(TASKS)))
    assert len(observer.attempts) == 1
    attempt = observer.attempts[0]
    assert attempt.t_first_event == 2.0
    assert [t.cumulative_minutes for t in attempt.tasks] == [30, 75, 95]
    assert [t.t for t in attempt.tasks] == [3.0, 3.0, 3.0]


# --- integration over the real client --------------------------------------------------


def _event(kind: str, data: dict[str, Any]) -> str:
    return f"event: {kind}\ndata: {json.dumps({'type': kind, **data})}\n\n"


def _sse(chunks: list[str]) -> bytes:
    message: dict[str, Any] = {
        "id": "msg_1",
        "type": "message",
        "role": "assistant",
        "model": "test-model",
        "content": [],
        "stop_reason": None,
        "stop_sequence": None,
        "usage": {"input_tokens": 120, "output_tokens": 1},
    }
    events = [
        _event("message_start", {"message": message}),
        _event("content_block_start", {"index": 0, "content_block": {"type": "text", "text": ""}}),
        *(
            _event("content_block_delta", {"index": 0, "delta": {"type": "text_delta", "text": c}})
            for c in chunks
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


def test_observer_on_a_real_client_stream() -> None:
    text = _text({"topics": [], "tasks": TASKS, "gaps": []})
    one = text.index('"Practice series"')
    two = text.index('"Review all"')
    chunks = [text[:one], text[one:two], text[two:]]
    assert "".join(chunks) == text
    content = _sse(chunks)
    transport = httpx2.MockTransport(
        lambda request: httpx2.Response(
            200, headers={"content-type": "text/event-stream"}, content=content
        )
    )
    observer = StreamObserver()
    client = AnthropicAnalysisClient(
        api_key="sk-ant-test",
        model="test-model",
        effort="medium",
        max_tokens=1000,
        timeout=5.0,
        http_client=anthropic.DefaultHttpxClient(transport=transport),
        max_retries=0,
        on_event=observer,
    )
    observer.start()
    reply = client.complete(
        system="sys", messages=[{"role": "user", "content": "hi"}], schema={"type": "object"}
    )
    assert reply.text == text
    assert len(observer.attempts) == 1
    attempt = observer.attempts[0]
    assert attempt.thinking_seen is False
    assert attempt.t_first_event is not None
    assert attempt.t_text_start is not None
    assert attempt.t_end is not None
    assert attempt.t_first_event <= attempt.t_text_start <= attempt.t_end
    assert [(t.title, t.cumulative_minutes) for t in attempt.tasks] == [
        ("Read limits", 30),
        ("Practice series", 75),
        ("Review all", 95),
    ]
    times = [t.t for t in attempt.tasks]
    assert times == sorted(times)
