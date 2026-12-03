"""Tests for the stream parser of the analysis output (S59 Task 7).

The ``ObjectScanner`` tests are copied from ``tests/eval_latency/test_stream.py``, which
keeps testing the same class through ``eval.latency_stream``.
"""

import json
import logging
import threading
import time
from typing import Any

import pytest

from app.ai.schema import AnalysisOutput, TaskOut, parse_output
from app.ai.stream_tasks import ObjectScanner, TaskStream
from tests.ai.samples import valid_output_dict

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


def test_scanner_escaped_top_level_key_is_decoded() -> None:
    # "tasks" with the k written as a unicode escape: the key must still be "tasks".
    text = '{"topics": [], "tas\\u006bs": [' + json.dumps(TASKS[0]) + '], "gaps": []}'
    expected = [("tasks", TASKS[0])]
    assert _feed_all([text]) == expected
    at = text.index("\\u006b")
    for offset in range(1, 6):
        assert _feed_all([text[: at + offset], text[at + offset :]]) == expected, offset
    assert _feed_all(list(text)) == expected


# --- TaskStream ------------------------------------------------------------------------


def _full(doc: dict[str, Any] | None = None) -> str:
    return json.dumps(valid_output_dict() if doc is None else doc, ensure_ascii=False)


def _expected_tasks(text: str) -> tuple[TaskOut, ...]:
    parsed = parse_output(text)
    assert isinstance(parsed, AnalysisOutput)
    return tuple(parsed.tasks)


def _chunks(text: str, size: int) -> list[str]:
    return [text[i : i + size] for i in range(0, len(text), size)]


@pytest.mark.parametrize("size", [1, 7, 64])
def test_task_stream_matches_parse_output_at_any_chunk_size(size: int) -> None:
    text = _full()
    stream = TaskStream()
    added = sum(stream.feed(chunk) for chunk in _chunks(text, size))
    expected = _expected_tasks(text)
    assert stream.tasks() == expected
    assert added == len(expected)
    assert dict(stream.topic_weights()) == {"T1": 5, "T2": 3, "T3": 1}


def test_task_stream_feed_returns_new_tasks_per_call() -> None:
    text = _full()
    first_task_end = text.index("}", text.index('"K1"')) + 1
    stream = TaskStream()
    assert stream.feed(text[:first_task_end]) == 1
    assert stream.feed(text[first_task_end:]) == 6


@pytest.mark.parametrize(
    "bad",
    [
        {"minutes": 2},
        {"kind": "recall"},
        {"kind": "final_review"},
        {"surprise": "x"},
        {"key": "X1"},
        {"title": ""},
    ],
)
def test_task_stream_drops_an_invalid_task_and_keeps_the_rest(bad: dict[str, Any]) -> None:
    doc = valid_output_dict()
    doc["tasks"][1] = {**doc["tasks"][1], **bad}
    stream = TaskStream()
    assert stream.feed(_full(doc)) == 6
    valid = _expected_tasks(_full())
    assert stream.tasks() == valid[:1] + valid[2:]


def test_task_stream_drops_an_invalid_topic_and_keeps_the_rest() -> None:
    doc = valid_output_dict()
    doc["topics"][0] = {**doc["topics"][0], "weight": 99}
    doc["topics"][1] = {**doc["topics"][1], "extra": 1}
    stream = TaskStream()
    stream.feed(_full(doc))
    assert dict(stream.topic_weights()) == {"T3": 1}
    assert len(stream.tasks()) == 7


def test_task_stream_duplicate_topic_key_last_one_wins() -> None:
    doc = valid_output_dict()
    doc["topics"].append({"key": "T1", "name": "Again", "weight": 2, "evidence": ""})
    stream = TaskStream()
    stream.feed(_full(doc))
    assert dict(stream.topic_weights()) == {"T1": 2, "T2": 3, "T3": 1}


def test_task_stream_ignores_gaps() -> None:
    stream = TaskStream()
    stream.feed(_full())
    assert all(isinstance(task, TaskOut) for task in stream.tasks())
    assert set(stream.topic_weights()) == {"T1", "T2", "T3"}


def test_task_stream_new_attempt_resets_everything() -> None:
    stream = TaskStream()
    text = _full()
    stream.feed(text[: len(text) // 2])
    assert stream.tasks()
    stream.new_attempt()
    assert stream.tasks() == ()
    assert dict(stream.topic_weights()) == {}
    assert stream.minutes() == 0

    other = valid_output_dict()
    other["topics"] = [{"key": "T9", "name": "Other", "weight": 2, "evidence": ""}]
    other["tasks"] = [
        {**task, "topic_key": None, "title": f"Second {task['key']}"} for task in other["tasks"][:3]
    ]
    second = _full(other)
    stream.feed(second)
    assert stream.tasks() == _expected_tasks(second)
    assert dict(stream.topic_weights()) == {"T9": 2}


def test_task_stream_new_attempt_mid_string_does_not_leak_scanner_state() -> None:
    stream = TaskStream()
    text = _full()
    # Cut inside the title string of K3: the old scanner would still be "in a string".
    stream.feed(text[: text.index('"K3"') + 20])
    stream.new_attempt()
    stream.feed(text)
    assert stream.tasks() == _expected_tasks(text)


def test_task_stream_minutes_is_the_sum_of_task_minutes() -> None:
    stream = TaskStream()
    assert stream.minutes() == 0
    text = _full()
    stream.feed(text[: text.index('"K4"')])
    assert stream.minutes() == sum(task.minutes for task in stream.tasks()) == 45 + 60 + 60
    stream.feed(text[text.index('"K4"') :])
    assert stream.minutes() == sum(task.minutes for task in _expected_tasks(text)) == 420


def test_task_stream_snapshot_returns_tasks_and_weights() -> None:
    stream = TaskStream()
    stream.feed(_full())
    tasks, weights = stream.snapshot()
    assert tasks == stream.tasks()
    assert dict(weights) == {"T1": 5, "T2": 3, "T3": 1}


def test_task_stream_returned_weights_are_a_copy() -> None:
    stream = TaskStream()
    text = _full()
    stream.feed(text[: text.index('"T2"')])
    _, weights = stream.snapshot()
    stream.feed(text[text.index('"T2"') :])
    assert dict(weights) == {"T1": 5}


def test_task_stream_reader_thread_sees_only_prefixes() -> None:
    doc = valid_output_dict()
    doc["tasks"] = [
        {**task, "key": f"K{i + 1}", "depends_on": None} for i, task in enumerate(doc["tasks"] * 20)
    ]
    text = _full(doc)
    stream = TaskStream()
    done = threading.Event()
    saw_middle = threading.Event()
    snapshots: list[tuple[tuple[TaskOut, ...], dict[str, int]]] = []
    errors: list[BaseException] = []

    def read() -> None:
        try:
            while not done.is_set():
                tasks, weights = stream.snapshot()
                # Keep one snapshot per length, so the checks below stay fast.
                if not snapshots or len(snapshots[-1][0]) != len(tasks):
                    snapshots.append((tasks, dict(weights)))
                if 0 < len(tasks) < 140:
                    saw_middle.set()
        except BaseException as exc:  # pragma: no cover - reported below
            errors.append(exc)

    reader = threading.Thread(target=read)
    reader.start()
    chunks = _chunks(text, 3)
    half = len(chunks) // 2
    try:
        for chunk in chunks[:half]:
            stream.feed(chunk)
            time.sleep(0)
        # Hold the feeder until the reader saw the stream mid-way, so the prefix check
        # below covers at least one partial snapshot, not only empty and full ones.
        assert saw_middle.wait(timeout=10)
        for chunk in chunks[half:]:
            stream.feed(chunk)
            time.sleep(0)
    finally:
        done.set()
        reader.join(timeout=10)
    assert not reader.is_alive()
    assert errors == []
    final = stream.tasks()
    assert len(final) == 140
    assert any(0 < len(tasks) < len(final) for tasks, _ in snapshots)
    for tasks, weights in snapshots:
        assert final[: len(tasks)] == tasks
        assert set(weights) <= {"T1", "T2", "T3"}


def test_task_stream_never_logs(caplog: pytest.LogCaptureFixture) -> None:
    doc = valid_output_dict()
    doc["tasks"][0] = {**doc["tasks"][0], "minutes": 2, "kind": "recall"}
    doc["topics"][0] = {**doc["topics"][0], "weight": 0}
    caplog.set_level(logging.DEBUG)
    stream = TaskStream()
    stream.feed(_full(doc))
    stream.feed('{"broken": [{"a": ,}]}')
    stream.new_attempt()
    assert caplog.records == []
    assert caplog.text == ""
