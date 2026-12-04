"""Personal study pace (S48): how much of the planned core work a student really does.

Pure functions of the block history, so the server and the virtual students share
the same code. The planner never reads history; it only gets the result in Profile.
"""

import datetime as dt
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Final
from uuid import UUID

from app.domain.planner.availability import study_date
from app.domain.planner.availability import window_of as window_of
from app.domain.planner.budget import share_day
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    BlockStatus,
    ExistingBlock,
    Profile,
    StudyWindow,
    Task,
    TaskStatus,
)
from app.domain.planner.pack import HIGH_FOCUS_MIN as HIGH_FOCUS_MIN

DEFAULT_PACE_PERCENT: Final = 85
MIN_PACE_PERCENT: Final = 50
MAX_PACE_PERCENT: Final = 100
PACE_STUDY_DAYS: Final = 14
PACE_MIN_STUDY_DAYS: Final = 5
PACE_STEP_PERCENT: Final = 5
PACE_UPDATE_EVERY: Final = dt.timedelta(days=7)
PACE_JUMP_PERCENT: Final = 10
PREFERRED_WINDOW_MIN_DONE: Final = 10
# A measurement older than this is not shown: the student's habits have moved on.
PACE_STALE_AFTER: Final = dt.timedelta(days=30)
# window_of and HIGH_FOCUS_MIN live in the planner (which packs by them) and are
# exported here too.


@dataclass(frozen=True, slots=True, kw_only=True)
class PaceBlock:
    interval: Interval  # UTC
    status: BlockStatus
    # Only core blocks are given; the caller filters optional tasks out.


@dataclass(frozen=True, slots=True, kw_only=True)
class PaceMeasure:
    percent: int | None  # None below PACE_MIN_STUDY_DAYS
    study_days: int  # how many study days were counted (0..PACE_STUDY_DAYS)
    preferred_window: StudyWindow | None  # None below PREFERRED_WINDOW_MIN_DONE done blocks
    done_blocks: int


def _rounded_percent(done: int, ended: int) -> int:
    """100 * done / ended rounded half up to PACE_STEP_PERCENT, in integers, clamped."""
    steps = (200 * done + ended * PACE_STEP_PERCENT) // (2 * ended * PACE_STEP_PERCENT)
    return max(MIN_PACE_PERCENT, min(MAX_PACE_PERCENT, steps * PACE_STEP_PERCENT))


def measure_pace(profile: Profile, history: Sequence[PaceBlock], now: dt.datetime) -> PaceMeasure:
    today = study_date(profile, now)
    dated = [
        (study_date(profile, b.interval.start), b)
        for b in history
        if b.interval.end <= now and study_date(profile, b.interval.start) < today
    ]
    days = sorted({day for day, _ in dated})[-PACE_STUDY_DAYS:]
    counted = [b for day, b in dated if day in days]
    done_blocks = sum(1 for b in counted if b.status is BlockStatus.DONE)
    ended = sum(b.interval.minutes for b in counted)
    done = sum(b.interval.minutes for b in counted if b.status is BlockStatus.DONE)
    percent = _rounded_percent(done, ended) if len(days) >= PACE_MIN_STUDY_DAYS and ended else None
    return PaceMeasure(
        percent=percent,
        study_days=len(days),
        preferred_window=_preferred_window(profile, counted, done_blocks),
        done_blocks=done_blocks,
    )


def _preferred_window(
    profile: Profile, counted: Sequence[PaceBlock], done_blocks: int
) -> StudyWindow | None:
    if done_blocks < PREFERRED_WINDOW_MIN_DONE:
        return None
    ended = dict.fromkeys(StudyWindow, 0)
    done = dict.fromkeys(StudyWindow, 0)
    for b in counted:
        window = window_of(profile, b.interval.start)
        if window is None:
            continue
        ended[window] += b.interval.minutes
        if b.status is BlockStatus.DONE:
            done[window] += b.interval.minutes
    best: StudyWindow | None = None
    for window in StudyWindow:  # fixed order: a tie keeps the earlier window
        if not ended[window]:
            continue
        if best is None or done[window] * ended[best] > done[best] * ended[window]:
            best = window
    return best


def next_pace(
    stored_percent: int, measured_at: dt.datetime | None, measured: PaceMeasure, now: dt.datetime
) -> tuple[int, bool]:
    """(percent to store, whether it changed). A week or a jump over the limit updates."""
    if measured.percent is None:
        return stored_percent, False
    if (
        measured_at is None
        or now - measured_at >= PACE_UPDATE_EVERY
        or abs(measured.percent - stored_percent) > PACE_JUMP_PERCENT
    ):
        return measured.percent, True
    return stored_percent, False


def current_pace(
    percent: int | None, measured_at: dt.datetime | None, now: dt.datetime
) -> int | None:
    """The stored pace when there is one worth showing, else None.

    None when it was never measured, or was measured more than PACE_STALE_AFTER ago. The exam
    screen and the settings decide whether to show a pace by this function alone.
    """
    if percent is None or measured_at is None or now - measured_at > PACE_STALE_AFTER:
        return None
    return percent


def over_pace(
    profile: Profile,
    pace_percent: int | None,
    tasks: Sequence[Task],
    blocks: Sequence[ExistingBlock],
    now: dt.datetime,
) -> dict[UUID, int]:
    """Minutes of future core work per exam that exceed the student's measured pace.

    pace_percent is the stored, current pace (current_pace), not Profile.pace_percent, which
    the planner always gets as 100. None or 100 gives {}. Per study day, the planned core
    minutes (todo, non-optional tasks; planned blocks that start at or after now) above
    daily_study_minutes * pace_percent // 100 are shared among that day's exams by their
    share of the day's core minutes, with the largest remainder method. An exam with 0 is
    left out.
    """
    if pace_percent is None or pace_percent >= MAX_PACE_PERCENT:
        return {}
    exam_of = {t.id: t.exam_id for t in tasks if t.status is TaskStatus.TODO and not t.optional}
    days: dict[dt.date, dict[UUID, int]] = {}
    for block in blocks:
        exam = exam_of.get(block.task_id)
        if exam is None or block.status is not BlockStatus.PLANNED or block.interval.start < now:
            continue
        per_exam = days.setdefault(study_date(profile, block.interval.start), {})
        per_exam[exam] = per_exam.get(exam, 0) + block.interval.minutes
    allowed = profile.daily_study_minutes * pace_percent // 100
    result: dict[UUID, int] = {}
    for per_exam in days.values():
        excess = sum(per_exam.values()) - allowed
        if excess <= 0:
            continue
        exams = list(per_exam)  # insertion order is the block order, so ties are stable
        for exam, part in zip(exams, share_day(excess, [per_exam[e] for e in exams]), strict=True):
            if part:
                result[exam] = result.get(exam, 0) + part
    return result
