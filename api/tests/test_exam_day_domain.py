"""The exam-day morning push (S48): when it is due, and its text and payload. Pure."""

import datetime as dt
import json
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest

from app.domain.exam_day import (
    EXAM_DAY_LEAD,
    exam_day_payload,
    exam_day_text,
    exam_day_window,
)

UTC = dt.UTC
JERUSALEM = ZoneInfo("Asia/Jerusalem")
EXAM_ID = UUID("11111111-2222-3333-4444-555555555555")
DAY = dt.date(2027, 1, 20)  # Jerusalem is UTC+2 in January


def test_the_lead_is_two_hours() -> None:
    assert EXAM_DAY_LEAD == dt.timedelta(hours=2)


@pytest.mark.parametrize(
    ("start", "wake", "due_local"),
    [
        # Two hours before the exam, at the earliest at wake_time.
        (dt.time(9), dt.time(7), dt.time(7)),
        (dt.time(14), dt.time(7), dt.time(12)),
        (dt.time(8), dt.time(7), dt.time(7)),
        # An exam before the student wakes: two hours before it, whatever the wake time.
        (dt.time(6), dt.time(7), dt.time(4)),
        (dt.time(7), dt.time(7), dt.time(5)),
    ],
)
def test_the_window_runs_from_due_to_the_start(
    start: dt.time, wake: dt.time, due_local: dt.time
) -> None:
    due, start_at = exam_day_window(DAY, start, wake, JERUSALEM)
    assert due.tzinfo is UTC and start_at.tzinfo is UTC
    assert due.astimezone(JERUSALEM).replace(tzinfo=None) == dt.datetime.combine(DAY, due_local)
    assert start_at.astimezone(JERUSALEM).replace(tzinfo=None) == dt.datetime.combine(DAY, start)


def test_an_exam_just_after_midnight_is_due_the_evening_before() -> None:
    due, start_at = exam_day_window(DAY, dt.time(0, 30), dt.time(7), JERUSALEM)
    assert start_at == dt.datetime(2027, 1, 19, 22, 30, tzinfo=UTC)
    assert due == dt.datetime(2027, 1, 19, 20, 30, tzinfo=UTC)


def test_the_text_is_exact() -> None:
    text = exam_day_text("Probability", dt.time(9, 0))
    assert text.title == "Probability starts at 09:00."
    assert text.body == "I'll be here when you're back."
    assert exam_day_text("  הסתברות ", dt.time(14, 5)).title == "הסתברות starts at 14:05."


def test_a_long_name_is_cut_at_eighty_characters() -> None:
    assert exam_day_text("x" * 200, dt.time(9)).title == f"{'x' * 79}… starts at 09:00."


def test_the_payload_is_compact_json_with_the_exam_day_tag() -> None:
    raw = exam_day_payload(EXAM_ID, exam_day_text("הסתברות", dt.time(9)))
    assert json.loads(raw) == {
        "title": "הסתברות starts at 09:00.",
        "body": "I'll be here when you're back.",
        "url": "/today",
        "tag": f"exam-day:{EXAM_ID}",
    }
    assert "הסתברות" in raw.decode("utf-8")
    assert b": " not in raw
