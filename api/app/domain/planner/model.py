"""Planner input and output types.

Profile, Exam and Task mirror the CHECK constraints of the database tables, so the
planner only ever sees valid input. They also check the types the planner relies
on: a plain str where an enum belongs fails the planner's identity checks (`is`),
and one where a UUID belongs compares unequal to it, so the task would silently
drop out of the plan. Every violation raises PlannerInputError.
"""

import datetime as dt
from dataclasses import dataclass
from enum import StrEnum
from itertools import pairwise
from uuid import UUID
from zoneinfo import ZoneInfo

from app.domain.planner.intervals import Interval


class StudyWindow(StrEnum):
    MORNING = "morning"
    AFTERNOON = "afternoon"
    EVENING = "evening"
    NIGHT = "night"


class TaskKind(StrEnum):
    LEARN = "learn"
    PRACTICE = "practice"
    REVIEW = "review"
    SIMULATION = "simulation"
    SIMULATION_REVIEW = "simulation_review"
    CUSTOM = "custom"
    # Planner-made kinds (S47); a user cannot create them (schemas/tasks.py UserTaskKind).
    RECALL = "recall"
    FINAL_REVIEW = "final_review"


class TaskStatus(StrEnum):
    TODO = "todo"
    DONE = "done"
    SKIPPED = "skipped"


class UnscheduledReason(StrEnum):
    NO_STUDY_DAYS = "no_study_days"
    NOT_ENOUGH_TIME = "not_enough_time"
    NO_CONTIGUOUS_WINDOW = "no_contiguous_window"
    DEPENDENCY_CYCLE = "dependency_cycle"
    DEPENDENCY_NOT_SCHEDULED = "dependency_not_scheduled"
    DEPENDENCY_TOO_LATE = "dependency_too_late"
    LONGER_THAN_DAILY_MINUTES = "longer_than_daily_minutes"
    DEPENDENT_TOO_EARLY = "dependent_too_early"
    OPTIONAL_NO_TIME = "optional_no_time"


class BlockStatus(StrEnum):
    PLANNED = "planned"
    DONE = "done"
    MISSED = "missed"
    SKIPPED = "skipped"


class WarningCode(StrEnum):
    NO_STUDY_TIME = "no_study_time"


class FillFallback(StrEnum):
    """Why a whole plan is not the plain spread fill (step 15a of S47): the spread fill
    reported core work, and the fill without spread reports none (BASE_REPORTS_NONE)
    or fewer minutes of the kinds that never fall (BASE_REPORTS_LESS_FIXED). Before that
    replacement, the spread in which the round work (recalls and final reviews) gives way
    to the list is tried (Task 19): ROUNDS_YIELD when plan() takes it, since it reports no
    core work or the plain fill would not replace it either. No replacement is silent."""

    BASE_REPORTS_NONE = "base_reports_none"
    BASE_REPORTS_LESS_FIXED = "base_reports_less_fixed"
    ROUNDS_YIELD = "rounds_yield"
    # S48 (plan.py, _pace_guard): the plan at the personal pace reports more core
    # minutes than the same plan at pace 100, so the plan at pace 100 is taken (its own
    # fallback aside).
    FULL_PACE = "full_pace"


class WhyCode(StrEnum):
    """Why the planner put a block where it is (BlockWhy.code)."""

    PHASE_LEARN = "phase_learn"
    PHASE_PRACTICE = "phase_practice"
    PHASE_FINAL = "phase_final"
    RECALL_ROUND = "recall_round"
    SIMULATION_SPREAD = "simulation_spread"
    AFTER_SIMULATION = "after_simulation"
    CATCH_UP = "catch_up"
    OPTIONAL_LAYER = "optional_layer"


class PlannerInputError(ValueError):
    pass


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise PlannerInputError(message)


def _is_int(value: object) -> bool:
    # type() rather than isinstance(): bool is a subclass of int.
    return type(value) is int


def _check_wall_time(name: str, value: dt.time) -> None:
    _require(isinstance(value, dt.time), f"{name} must be a time")
    _require(value.tzinfo is None, f"{name} must not have a tzinfo")
    _require(value.second == 0 and value.microsecond == 0, f"{name} must be a whole minute")


# The shortest commitment, on the wall clock (the CHECK of app.commitments).
MIN_COMMITMENT_MINUTES = 15
_MINUTES_PER_DAY = 24 * 60


def sunday_weekday(day: dt.date) -> int:
    """The day of the week with Sunday = 0 and Saturday = 6, as Commitment.weekday holds it.

    The one place that converts from Python's weekday(), where Monday = 0. Sunday = 0 is
    the week of JavaScript's getDay(), Postgres's extract(dow) and the Israeli calendar.
    """
    return (day.weekday() + 1) % 7


def _wall_minutes(value: dt.time) -> int:
    return value.hour * 60 + value.minute


@dataclass(frozen=True, slots=True, kw_only=True)
class Commitment:
    """A weekly busy time: work, a class, training (app.commitments).

    It starts at start on every local date whose sunday_weekday is weekday and that lies
    in valid_from..valid_until (inclusive; None is open-ended), and ends at end, the next
    day when end is before start. Validity is that of the date the occurrence starts on,
    so the last night shift of a range counts whole.
    """

    weekday: int
    start: dt.time
    end: dt.time
    valid_from: dt.date
    valid_until: dt.date | None = None

    def __post_init__(self) -> None:
        _require(_is_int(self.weekday), "weekday must be an int")
        _require(0 <= self.weekday <= 6, "weekday must be 0-6 (0 is Sunday)")
        _check_wall_time("start", self.start)
        _check_wall_time("end", self.end)
        _require(self.start != self.end, "start must differ from end")
        wall = (_wall_minutes(self.end) - _wall_minutes(self.start)) % _MINUTES_PER_DAY
        _require(
            wall >= MIN_COMMITMENT_MINUTES,
            f"a commitment must be at least {MIN_COMMITMENT_MINUTES} minutes",
        )
        _require(type(self.valid_from) is dt.date, "valid_from must be a date")
        if self.valid_until is not None:
            _require(type(self.valid_until) is dt.date, "valid_until must be a date or None")
            _require(
                self.valid_until >= self.valid_from, "valid_until must not be before valid_from"
            )


@dataclass(frozen=True, slots=True, kw_only=True)
class Profile:
    timezone: ZoneInfo
    wake_time: dt.time
    sleep_time: dt.time
    daily_study_minutes: int
    study_windows: frozenset[StudyWindow]
    rest_days_before_exam: int
    # How long after wake_time studying may start (profiles.study_start_delay_minutes).
    study_start_delay: dt.timedelta = dt.timedelta(hours=1)
    # Weekly busy times (app.commitments) and one-off busy events in UTC (app.busy_events).
    # Neither is ever study time; see busy.busy_intervals.
    commitments: tuple[Commitment, ...] = ()
    busy: tuple[Interval, ...] = ()
    # The personal pace (S48): the percent of daily_study_minutes the core work is
    # planned in (the optional work still goes up to the whole budget), and the study
    # window the student does most of the work in, which gets the high-focus items.
    pace_percent: int = 100
    preferred_window: StudyWindow | None = None

    def __post_init__(self) -> None:
        _require(isinstance(self.timezone, ZoneInfo), "timezone must be a ZoneInfo")
        _require(isinstance(self.study_windows, frozenset), "study_windows must be a frozenset")
        _require(
            all(isinstance(window, StudyWindow) for window in self.study_windows),
            "study_windows must hold StudyWindow members",
        )
        _check_wall_time("wake_time", self.wake_time)
        _check_wall_time("sleep_time", self.sleep_time)
        _require(self.wake_time != self.sleep_time, "wake_time must differ from sleep_time")
        _require(_is_int(self.daily_study_minutes), "daily_study_minutes must be an int")
        _require(30 <= self.daily_study_minutes <= 960, "daily_study_minutes must be 30-960")
        _require(1 <= len(self.study_windows) <= 4, "study_windows must hold 1-4 windows")
        _require(_is_int(self.rest_days_before_exam), "rest_days_before_exam must be an int")
        _require(0 <= self.rest_days_before_exam <= 14, "rest_days_before_exam must be 0-14")
        _require(
            isinstance(self.study_start_delay, dt.timedelta),
            "study_start_delay must be a timedelta",
        )
        _require(
            dt.timedelta(0) <= self.study_start_delay <= dt.timedelta(hours=6),
            "study_start_delay must be between 0 and 6 hours",
        )
        _require(
            self.study_start_delay % dt.timedelta(minutes=1) == dt.timedelta(0),
            "study_start_delay must be a whole number of minutes",
        )
        _require(
            isinstance(self.commitments, tuple)
            and all(isinstance(item, Commitment) for item in self.commitments),
            "commitments must be a tuple of Commitment",
        )
        _require(
            isinstance(self.busy, tuple) and all(isinstance(item, Interval) for item in self.busy),
            "busy must be a tuple of Interval",
        )
        _require(_is_int(self.pace_percent), "pace_percent must be an int")
        _require(50 <= self.pace_percent <= 100, "pace_percent must be 50-100")
        _require(
            self.preferred_window is None or isinstance(self.preferred_window, StudyWindow),
            "preferred_window must be a StudyWindow or None",
        )


@dataclass(frozen=True, slots=True, kw_only=True)
class Exam:
    id: UUID
    exam_date: dt.date
    difficulty: int
    # The local wall time the exam starts (exams.start_time, S48); None when unknown.
    start_time: dt.time | None = None

    def __post_init__(self) -> None:
        _require(isinstance(self.id, UUID), "id must be a UUID")
        _require(type(self.exam_date) is dt.date, "exam_date must be a date")
        _require(_is_int(self.difficulty), "difficulty must be an int")
        _require(1 <= self.difficulty <= 5, "difficulty must be 1-5")
        if self.start_time is not None:
            _check_wall_time("start_time", self.start_time)


@dataclass(frozen=True, slots=True)
class BlockWhy:
    """The reason for a block: a code plus the numbers that code speaks of."""

    code: WhyCode
    round: int | None = None
    days: int | None = None
    layer: int | None = None

    def __post_init__(self) -> None:
        _require(isinstance(self.code, WhyCode), "code must be a WhyCode")
        for name in ("round", "days", "layer"):
            value = getattr(self, name)
            _require(value is None or _is_int(value), f"{name} must be an int or None")
        if self.round is not None:
            _require(1 <= self.round <= 4, "round must be 1-4")
        if self.days is not None:
            _require(self.days >= 0, "days must be 0 or more")
        if self.layer is not None:
            _require(2 <= self.layer <= 4, "layer must be 2-4")


def _check_why(why: object) -> None:
    _require(why is None or isinstance(why, BlockWhy), "why must be a BlockWhy or None")


@dataclass(frozen=True, slots=True, kw_only=True)
class Task:
    id: UUID
    exam_id: UUID
    kind: TaskKind
    estimated_minutes: int
    focus: int = 5
    depends_on: UUID | None = None
    status: TaskStatus = TaskStatus.TODO
    # A task the user split (S44): the planner gives it one part of this length a day
    # (assign.py). None packs the task as before.
    bite_minutes: int | None = None
    # The topic the task belongs to, its weight 1-5 (None: unweighted), the calendar days
    # it must wait after the task it depends on, and whether it is an optional extra (S47).
    topic_id: UUID | None = None
    topic_weight: int | None = None
    gap_days: int = 0
    optional: bool = False

    def __post_init__(self) -> None:
        _require(isinstance(self.id, UUID), "id must be a UUID")
        _require(isinstance(self.exam_id, UUID), "exam_id must be a UUID")
        _require(isinstance(self.kind, TaskKind), "kind must be a TaskKind")
        _require(isinstance(self.status, TaskStatus), "status must be a TaskStatus")
        _require(
            self.depends_on is None or isinstance(self.depends_on, UUID),
            "depends_on must be a UUID or None",
        )
        _require(_is_int(self.estimated_minutes), "estimated_minutes must be an int")
        _require(_is_int(self.focus), "focus must be an int")
        _require(5 <= self.estimated_minutes <= 600, "estimated_minutes must be 5-600")
        _require(1 <= self.focus <= 10, "focus must be 1-10")
        _require(self.depends_on != self.id, "a task cannot depend on itself")
        if self.bite_minutes is not None:
            _require(_is_int(self.bite_minutes), "bite_minutes must be an int or None")
            _require(30 <= self.bite_minutes <= 300, "bite_minutes must be 30-300")
        _require(
            self.topic_id is None or isinstance(self.topic_id, UUID),
            "topic_id must be a UUID or None",
        )
        if self.topic_weight is not None:
            _require(_is_int(self.topic_weight), "topic_weight must be an int or None")
            _require(1 <= self.topic_weight <= 5, "topic_weight must be 1-5")
        _require(_is_int(self.gap_days), "gap_days must be an int")
        _require(0 <= self.gap_days <= 60, "gap_days must be 0-60")
        _require(type(self.optional) is bool, "optional must be a bool")


@dataclass(frozen=True, slots=True, kw_only=True)
class StudyDay:
    date: dt.date
    windows: tuple[Interval, ...]

    def __post_init__(self) -> None:
        for window in self.windows:
            _require(window.minutes >= 30, "a study window must be at least 30 minutes")
        for earlier, later in pairwise(self.windows):
            _require(earlier.end <= later.start, "study windows must be sorted and disjoint")


@dataclass(frozen=True, slots=True, kw_only=True)
class DayItem:
    task_id: UUID
    minutes: int
    why: BlockWhy | None = None

    def __post_init__(self) -> None:
        _check_why(self.why)


@dataclass(frozen=True, slots=True, kw_only=True)
class DayPlan:
    day: StudyDay
    items: tuple[DayItem, ...]


@dataclass(frozen=True, slots=True, kw_only=True)
class Unscheduled:
    task_id: UUID
    minutes: int
    reason: UnscheduledReason
    blocked_by: UUID | None = None

    def __post_init__(self) -> None:
        _require(_is_int(self.minutes), "minutes must be an int")


@dataclass(frozen=True, slots=True, kw_only=True)
class PlanWarning:
    code: WarningCode


@dataclass(frozen=True, slots=True, kw_only=True)
class DayAssignment:
    days: tuple[DayPlan, ...]
    unscheduled: tuple[Unscheduled, ...]
    warnings: tuple[PlanWarning, ...]


@dataclass(frozen=True, slots=True, kw_only=True)
class ExistingBlock:
    """A block already in the calendar, as the planner is given it."""

    id: UUID
    task_id: UUID
    interval: Interval
    status: BlockStatus
    pinned: bool

    def __post_init__(self) -> None:
        _require(isinstance(self.id, UUID), "id must be a UUID")
        _require(isinstance(self.task_id, UUID), "task_id must be a UUID")
        _require(isinstance(self.interval, Interval), "interval must be an Interval")
        _require(isinstance(self.status, BlockStatus), "status must be a BlockStatus")
        _require(isinstance(self.pinned, bool), "pinned must be a bool")


@dataclass(frozen=True, slots=True, kw_only=True)
class PlannedBlock:
    """One timed part of a task: part part_index of part_count."""

    task_id: UUID
    interval: Interval
    part_index: int
    part_count: int
    # None is a new block; otherwise the existing block that stays where it is.
    block_id: UUID | None = None
    # An existing block keeps its flag. A new block is pinned only where the user said
    # when it happens ("I have time now"), so that no replan moves it.
    pinned: bool = False
    why: BlockWhy | None = None

    def __post_init__(self) -> None:
        _require(isinstance(self.task_id, UUID), "task_id must be a UUID")
        _require(isinstance(self.pinned, bool), "pinned must be a bool")
        _check_why(self.why)
        _require(
            self.block_id is None or isinstance(self.block_id, UUID),
            "block_id must be a UUID or None",
        )
        _require(isinstance(self.interval, Interval), "interval must be an Interval")
        _require(_is_int(self.part_index), "part_index must be an int")
        _require(_is_int(self.part_count), "part_count must be an int")
        _require(self.part_count >= 1, "part_count must be at least 1")
        _require(1 <= self.part_index <= self.part_count, "part_index must be 1-part_count")


@dataclass(frozen=True, slots=True, kw_only=True)
class ExamShortfall:
    exam_id: UUID
    minutes: int
    daily_minutes: int | None

    def __post_init__(self) -> None:
        _require(_is_int(self.minutes), "minutes must be an int")
        _require(self.minutes > 0, "minutes must be positive")
        _require(
            self.daily_minutes is None or _is_int(self.daily_minutes),
            "daily_minutes must be an int or None",
        )


@dataclass(frozen=True, slots=True, kw_only=True)
class PlanResult:
    blocks: tuple[PlannedBlock, ...]
    # Ids of existing blocks that leave the calendar.
    removed: tuple[UUID, ...]
    unscheduled: tuple[Unscheduled, ...]
    warnings: tuple[PlanWarning, ...]
    shortfalls: tuple[ExamShortfall, ...]
    # Why plan() returned a fill other than the spread one (the guard of step 15a, or the
    # rounds-yield fill); None when it returned the spread fill.
    fallback: FillFallback | None = None
