"""The personal pace in the planner (S48 Task 2): the core work is planned within the
daily budget times the pace, the optional work up to the whole budget, and the
preferred study window only changes the order of a day's items."""

from collections import defaultdict
from dataclasses import replace
from datetime import UTC, date, datetime, time
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
from hypothesis import given, settings

from app.domain.planner import (
    DayItem,
    Exam,
    FillFallback,
    Interval,
    PlannerInputError,
    PlanResult,
    Profile,
    StudyDay,
    StudyWindow,
    Task,
    TaskKind,
    pack_day,
    plan,
    replan,
    study_date,
)
from tests.planner.factories import NOW, as_existing, make_exam, make_profile, make_task
from tests.planner.strategies import PROPERTY_SETTINGS, PlanInputs, plan_inputs

# make_profile(): one window a day, 09:00-17:00 in Israel (480 minutes).
DAILY = 240
PACE = 75
CORE_LIMIT = DAILY * PACE // 100  # 180


def nov(day: int) -> date:
    return date(2026, 11, day)


def _minutes_by_day(
    profile: Profile, result: PlanResult, tasks: list[Task]
) -> tuple[dict[date, int], dict[date, int]]:
    """(core minutes by study date, all minutes by study date) of the plan's blocks."""
    optional = {task.id for task in tasks if task.optional}
    core: dict[date, int] = defaultdict(int)
    total: dict[date, int] = defaultdict(int)
    for block in result.blocks:
        day = study_date(profile, block.interval.start)
        total[day] += block.interval.minutes
        if block.task_id not in optional:
            core[day] += block.interval.minutes
    return core, total


def _paced_board(core_percent: int) -> tuple[Profile, Exam, list[Task], int]:
    """A board of ten study days (November 1-10, exam on the 12th, one rest day) at
    DAILY a day and PACE: hour-long core tasks of core_percent of the window's capacity
    (ten days times DAILY), and plenty of half-hour optional tasks. With the study days."""
    profile = make_profile(daily_study_minutes=DAILY, pace_percent=PACE)
    exam = make_exam(nov(12))
    days = 10
    core_count = days * DAILY * core_percent // 100 // 60
    kinds = (TaskKind.LEARN, TaskKind.PRACTICE)
    core = [make_task(exam, 60, kinds[index % 2]) for index in range(core_count)]
    optional = [make_task(exam, 30, TaskKind.PRACTICE, optional=True) for _ in range(60)]
    return profile, exam, [*core, *optional], days


def test_profile_takes_pace_and_preferred_window() -> None:
    profile = make_profile()
    assert profile.pace_percent == 100
    assert profile.preferred_window is None
    paced = make_profile(pace_percent=50, preferred_window=StudyWindow.EVENING)
    assert paced.pace_percent == 50
    assert paced.preferred_window is StudyWindow.EVENING


@pytest.mark.parametrize("pace", [49, 101, 0, True, 75.0, "75"])
def test_profile_rejects_a_pace_out_of_range(pace: object) -> None:
    with pytest.raises(PlannerInputError):
        make_profile(pace_percent=pace)


def test_profile_rejects_a_preferred_window_that_is_not_a_study_window() -> None:
    with pytest.raises(PlannerInputError):
        make_profile(preferred_window="evening")


@settings(PROPERTY_SETTINGS, max_examples=3)
@given(plan_inputs())
def test_pace_100_is_today(inputs: PlanInputs) -> None:
    profile, exams, tasks, blocks, now = inputs
    full = replace(profile, pace_percent=100)
    assert plan(full, exams, tasks, blocks, now) == plan(profile, exams, tasks, blocks, now)


def test_core_stays_within_pace_when_it_fits() -> None:
    profile, exam, tasks, days = _paced_board(60)
    result = plan(profile, [exam], tasks, [], NOW)
    core, total = _minutes_by_day(profile, result, tasks)
    optional = {task.id for task in tasks if task.optional}
    assert not [item for item in result.unscheduled if item.task_id not in optional]
    assert len(total) == days
    for day in total:
        assert core[day] <= CORE_LIMIT
        assert total[day] <= DAILY
        # The optional work fills the rest of the day: there is plenty of it.
        assert total[day] == DAILY


def test_core_over_pace_takes_the_optional_room() -> None:
    """Eyal's decision (3.12.2026): core work over the pace stays in the calendar, in
    the room of the optional work, and is never reported while the day has room."""
    profile, exam, tasks, _ = _paced_board(95)
    result = plan(profile, [exam], tasks, [], NOW)
    optional = {task.id for task in tasks if task.optional}
    assert not [item for item in result.unscheduled if item.task_id not in optional]
    assert result.shortfalls == ()
    _, total = _minutes_by_day(profile, result, tasks)
    assert all(minutes <= DAILY for minutes in total.values())


def test_pace_does_not_invalidate_blocks() -> None:
    profile, exam, tasks, _ = _paced_board(60)
    full = replace(profile, pace_percent=100)
    stored = as_existing(plan(full, [exam], tasks, [], NOW))
    result = replan(replace(profile, pace_percent=60), [exam], tasks, stored, NOW)
    assert result.removed == ()
    kept = {block.block_id: block.interval for block in result.blocks}
    assert kept == {block.id: block.interval for block in stored}


# The pack tests: a day with a morning and an evening window, in UTC.
def _at(hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 11, 2, hour, minute, tzinfo=UTC)


MORNING = Interval(_at(11), _at(12))
EVENING = Interval(_at(17), _at(21))
DAY = StudyDay(date=date(2026, 11, 2), windows=(MORNING, EVENING))
PACK_EXAM = make_exam(nov(20))


def _pack(
    tasks: list[Task], prerequisite: dict[UUID, UUID], preferred: Interval | None
) -> dict[UUID, list[Interval]]:
    items = [DayItem(task_id=task.id, minutes=task.estimated_minutes) for task in tasks]
    packed = pack_day(
        DAY, items, {task.id: task for task in tasks}, prerequisite, preferred=preferred
    )
    found: dict[UUID, list[Interval]] = defaultdict(list)
    for task_id, interval in packed:
        found[task_id].append(interval)
    return found


def test_preferred_window_gets_high_focus() -> None:
    sharp = make_task(PACK_EXAM, 60, focus=8)
    light = make_task(PACK_EXAM, 60, focus=3)
    with_preference = _pack([sharp, light], {}, EVENING)
    assert with_preference[sharp.id] == [Interval(_at(17), _at(18))]
    assert with_preference[light.id] == [MORNING]
    without = _pack([sharp, light], {}, None)
    assert without[sharp.id] == [MORNING]
    # The preferred window first in the day changes nothing.
    assert _pack([sharp, light], {}, MORNING) == without


def test_preferred_window_keeps_prerequisite_order() -> None:
    light = make_task(PACK_EXAM, 60, focus=3)
    first = make_task(PACK_EXAM, 60, focus=9)
    sharp = make_task(PACK_EXAM, 60, focus=9, depends_on=first.id)
    # Without the dependency sharp would go first in the evening; it waits for first.
    found = _pack([light, sharp, first], {sharp.id: first.id}, EVENING)
    assert found[light.id] == [MORNING]
    assert found[first.id][0].end <= found[sharp.id][0].start


def test_plan_packs_high_focus_into_the_preferred_window() -> None:
    """End to end: plan() hands the profile's preferred window to the packing."""
    profile = make_profile(
        timezone=ZoneInfo("UTC"),
        wake_time=time(10),
        sleep_time=time(23),
        daily_study_minutes=120,
        study_windows=frozenset({StudyWindow.MORNING, StudyWindow.EVENING}),
    )
    exam = make_exam(nov(3))  # one study day, November 1
    sharp = make_task(exam, 60, focus=8)
    light = make_task(exam, 60, focus=3)
    now = datetime(2026, 11, 1, 5, tzinfo=UTC)
    plain = plan(profile, [exam], [sharp, light], [], now)
    preferred = plan(
        replace(profile, preferred_window=StudyWindow.EVENING), [exam], [sharp, light], [], now
    )
    start = {block.task_id: block.interval.start for block in plain.blocks}
    assert start[sharp.id].hour == 11
    start = {block.task_id: block.interval.start for block in preferred.blocks}
    assert start[sharp.id].hour == 17
    assert start[light.id].hour == 11


def test_the_full_pace_plan_replaces_a_paced_plan_that_reports_more() -> None:
    """The guard of the pace in plan(), on the board hypothesis found: at pace 50 each
    day takes one half hour in the core passes and another in OVER_PACE, so the 45-minute
    task never goes in; at pace 100 it does. The plan at pace 100 is taken, and says so."""
    profile = make_profile(
        wake_time=time(0),
        sleep_time=time(14),
        daily_study_minutes=60,
        study_windows=frozenset({StudyWindow.MORNING}),
        rest_days_before_exam=0,
        pace_percent=50,
    )
    exam = make_exam(date(2026, 10, 27), difficulty=1)
    tasks = [make_task(exam, minutes, focus=1) for minutes in (30, 30, 45, *(30,) * 7)]
    now = datetime(2026, 10, 24, 12, tzinfo=UTC)
    result = plan(profile, [exam], tasks, [], now)
    full = plan(replace(profile, pace_percent=100), [exam], tasks, [], now)
    assert result.fallback is FillFallback.FULL_PACE
    assert (result.blocks, result.unscheduled) == (full.blocks, full.unscheduled)
    assert tasks[2].id not in {item.task_id for item in result.unscheduled}


def test_the_pace_guard_raises_the_pace_by_steps() -> None:
    """Fix round 1: on a crowded board the guard raises the pace by 10 at a time and takes
    the first pace that places every core task pace 100 places: here 60 reports such a
    task and 70 does not, so the plan is the one at 70 (which needs no guard of its own),
    not the one at 100."""
    profile = make_profile(
        timezone=ZoneInfo("America/New_York"),
        wake_time=time(0),
        sleep_time=time(14),
        daily_study_minutes=90,
        study_windows=frozenset({StudyWindow.MORNING, StudyWindow.AFTERNOON, StudyWindow.EVENING}),
        rest_days_before_exam=0,
        pace_percent=60,
    )
    exam = make_exam(date(2026, 10, 28), difficulty=1)
    tasks = [make_task(exam, minutes, focus=1) for minutes in (*(30,) * 8, 90, 45)]
    now = datetime(2026, 10, 24, 12, tzinfo=UTC)
    result = plan(profile, [exam], tasks, [], now)
    at_70 = plan(replace(profile, pace_percent=70), [exam], tasks, [], now)
    assert at_70.fallback is None
    assert result.fallback is FillFallback.PACE_RAISED
    assert (result.blocks, result.unscheduled) == (at_70.blocks, at_70.unscheduled)
    assert replan(profile, [exam], tasks, as_existing(result), now).removed == ()
