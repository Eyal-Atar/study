"""The exam-day morning push (S48): when it is due, and what it says. Pure: no database.

Only an exam with a start time gets it. It is due EXAM_DAY_LEAD before the start, but not
before the student wakes on the exam day; when the exam starts before (or as) they wake,
EXAM_DAY_LEAD before the start after all. It may go out from then until the exam starts,
once at most (`exams.exam_day_notified_at`, app.jobs.exam_day_notifications).
"""

import datetime as dt
import json
from typing import Final
from uuid import UUID
from zoneinfo import ZoneInfo

from app.domain.notifications import EXAM_NAME_MAX_CHARS, REMINDER_URL, ReminderText, _truncate
from app.domain.time import at_local_time

EXAM_DAY_LEAD: Final = dt.timedelta(hours=2)
# A placeholder in the final shape; Task 15 sets the words.
EXAM_DAY_BODY: Final = "I'll be here when you're back."


def exam_day_window(
    exam_date: dt.date, start_time: dt.time, wake_time: dt.time, tz: ZoneInfo
) -> tuple[dt.datetime, dt.datetime]:
    """(due, start_at) in UTC: the push may go out at or after due and before start_at."""
    start_at = at_local_time(exam_date, start_time, tz)
    wake_at = at_local_time(exam_date, wake_time, tz)
    due = max(start_at - EXAM_DAY_LEAD, wake_at)
    if due >= start_at:
        due = start_at - EXAM_DAY_LEAD
    return due, start_at


def exam_day_text(exam_name: str, start_time: dt.time) -> ReminderText:
    """Archi's morning line. The name is shown as stored (Hebrew stays Hebrew), cut at 80."""
    name = _truncate(exam_name, EXAM_NAME_MAX_CHARS)
    return ReminderText(
        title=f"{name} starts at {start_time.strftime('%H:%M')}.",
        body=EXAM_DAY_BODY,
    )


def exam_day_payload(exam_id: UUID, text: ReminderText) -> bytes:
    """The JSON the service worker reads; the tag replaces an earlier push for this exam."""
    data = {
        "title": text.title,
        "body": text.body,
        "url": REMINDER_URL,
        "tag": f"exam-day:{exam_id}",
    }
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
