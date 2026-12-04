"""The exam's start time in the planner (S48 Task 13).

With no rest days, the night before an exam ends at sleep_time or at the exam's start,
whichever comes first, instead of at midnight; and a simulation goes into the window
of the exam's hour when the day still holds everything there. An exam with no start
time plans as before.
"""

from collections import Counter
from dataclasses import replace
from datetime import UTC, date, datetime, time
from uuid import uuid4

import pytest
from hypothesis import given

from app.domain.planner import (
    DayItem,
    Exam,
    Interval,
    PlannerInputError,
    Profile,
    StudyDay,
    StudyWindow,
    TaskKind,
    TaskStatus,
    exam_cutoff,
    last_study_day,
    place_task,
    plan,
    replan,
    study_days,
)
from app.domain.planner.pack import pack_day
from app.domain.planner.plan import pack_assignment
from tests.planner.factories import JLM, NOW, make_profile, make_task
from tests.planner.strategies import (
    PROPERTY_SETTINGS,
    PlanInputs,
    ReplanScenario,
    timed_plan_inputs,
    timed_replan_scenarios,
)
from tests.planner.test_plan_properties import _assign, _new, _state
from tests.planner.test_replan_properties import _settles

M, E, N = StudyWindow.MORNING, StudyWindow.EVENING, StudyWindow.NIGHT


def Z(y: int, mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=UTC)


def exam_at(day: date, start: time | None) -> Exam:
    return Exam(id=uuid4(), exam_date=day, difficulty=3, start_time=start)


# The model.


def test_start_time_defaults_to_none() -> None:
    assert Exam(id=uuid4(), exam_date=date(2026, 11, 5), difficulty=3).start_time is None


@pytest.mark.parametrize(
    "value",
    [time(9, 0, 30), time(9, 0, tzinfo=UTC), "09:00"],
)
def test_start_time_must_be_a_wall_time_on_a_whole_minute(value: object) -> None:
    with pytest.raises(PlannerInputError):
        Exam(id=uuid4(), exam_date=date(2026, 11, 5), difficulty=3, start_time=value)  # type: ignore[arg-type]


# The cutoff. Israel is UTC+2 in November.


def _night_owl() -> Profile:
    # Awake 08:00 to 01:00; the night window 21:00-02:00 ends at 01:00.
    return make_profile(
        sleep_time=time(1), study_windows=frozenset({M, E, N}), rest_days_before_exam=0
    )


def test_night_before_ends_at_sleep() -> None:
    profile = _night_owl()
    timed = exam_at(date(2026, 11, 5), time(9))
    untimed = exam_at(date(2026, 11, 5), None)
    # With the time: the night of November 4 runs to 01:00, sleep_time.
    assert exam_cutoff(timed, profile) == Z(2026, 11, 4, 23)
    days = {d.date: d for d in study_days(profile, [timed], NOW)}
    assert days[date(2026, 11, 4)].windows[-1] == Interval(Z(2026, 11, 4, 15), Z(2026, 11, 4, 23))
    # Without it: midnight, as before.
    assert exam_cutoff(untimed, profile) == Z(2026, 11, 4, 22)
    days = {d.date: d for d in study_days(profile, [untimed], NOW)}
    assert days[date(2026, 11, 4)].windows[-1] == Interval(Z(2026, 11, 4, 15), Z(2026, 11, 4, 22))


def test_a_block_can_go_after_midnight_before_a_timed_exam() -> None:
    # Only the night window: 21:00-01:00 on November 1, the last study day.
    profile = replace(_night_owl(), study_windows=frozenset({N}))
    timed = exam_at(date(2026, 11, 2), time(9))
    [block] = plan(profile, [timed], [make_task(timed, 240)], (), NOW).blocks
    assert block.interval == Interval(Z(2026, 11, 1, 19), Z(2026, 11, 1, 23))
    untimed = exam_at(date(2026, 11, 2), None)
    result = plan(profile, [untimed], [make_task(untimed, 240)], (), NOW)
    assert all(block.interval.end <= Z(2026, 11, 1, 22) for block in result.blocks)


def test_cutoff_never_after_exam_start() -> None:
    profile = make_profile(
        sleep_time=time(5), study_windows=frozenset({M, E, N}), rest_days_before_exam=0
    )
    exam = exam_at(date(2026, 11, 5), time(4))
    assert exam_cutoff(exam, profile) == Z(2026, 11, 5, 2)


def test_rest_days_ignore_the_start_time() -> None:
    profile = make_profile(sleep_time=time(1), study_windows=frozenset({M, E, N}))
    timed = exam_at(date(2026, 11, 5), time(9))
    untimed = exam_at(date(2026, 11, 5), None)
    assert exam_cutoff(timed, profile) == exam_cutoff(untimed, profile)


# The simulation in the window of the exam's hour.


def _two_windows() -> StudyDay:
    # A morning of 360 minutes and an evening of 240, on November 2 in UTC.
    return StudyDay(
        date=date(2026, 11, 2),
        windows=(
            Interval(Z(2026, 11, 2, 4), Z(2026, 11, 2, 10)),
            Interval(Z(2026, 11, 2, 15), Z(2026, 11, 2, 19)),
        ),
    )


def _pack(day: StudyDay, minutes: list[int], exam_window: Interval | None) -> dict[str, Interval]:
    exam = exam_at(date(2026, 12, 1), time(9))
    simulation = make_task(exam, 180, TaskKind.SIMULATION)
    rest = [make_task(exam, m) for m in minutes]
    tasks = {t.id: t for t in [simulation, *rest]}
    items = [DayItem(task_id=t.id, minutes=t.estimated_minutes) for t in tasks.values()]
    blocks = pack_day(day, items, tasks, {}, exam_window=exam_window)
    return {"simulation" if task_id == simulation.id else str(task_id): i for task_id, i in blocks}


def test_simulation_in_exam_hour_window() -> None:
    day = _two_windows()
    morning, evening = day.windows
    # Without the exam's window: the smallest window that holds it, the evening.
    assert _pack(day, [], None)["simulation"].start == evening.start
    # With it: the morning.
    assert _pack(day, [], morning)["simulation"].start == morning.start


def test_simulation_stays_when_the_exam_window_is_too_small() -> None:
    day = StudyDay(
        date=date(2026, 11, 2),
        windows=(
            Interval(Z(2026, 11, 2, 7), Z(2026, 11, 2, 9, 30)),  # 150 minutes
            Interval(Z(2026, 11, 2, 15), Z(2026, 11, 2, 19)),
        ),
    )
    assert _pack(day, [], day.windows[0])["simulation"].start == day.windows[1].start


def test_simulation_stays_when_the_day_would_not_fit_there() -> None:
    # A morning of 360 and an evening of 200. In the evening the simulation leaves less
    # than a part, so the morning holds the 300 alone; in the morning it would leave 170
    # and the evening 200, two windows that do not hold 300 with the window reserve.
    day = StudyDay(
        date=date(2026, 11, 2),
        windows=(
            Interval(Z(2026, 11, 2, 4), Z(2026, 11, 2, 10)),
            Interval(Z(2026, 11, 2, 15), Z(2026, 11, 2, 18, 20)),
        ),
    )
    blocks = _pack(day, [300], day.windows[0])
    assert blocks["simulation"].start == day.windows[1].start


def test_plan_puts_the_simulation_in_the_exam_hour() -> None:
    # Awake 05:00 to 23:00, studying from 06:00: a morning of 360 and an evening of 240.
    profile = make_profile(
        wake_time=time(5), study_windows=frozenset({M, E}), daily_study_minutes=600
    )
    for start, in_morning in ((time(9), True), (None, False), (time(18), False)):
        exam = exam_at(date(2026, 11, 5), start)
        simulation = make_task(exam, 180, TaskKind.SIMULATION)
        result = plan(profile, [exam], [simulation], (), NOW)
        [block] = result.blocks
        local = block.interval.start.astimezone(JLM).time()
        assert (local < time(12)) is in_morning, start
        if not in_morning:
            assert local == time(17)


def test_place_task_puts_the_simulation_in_the_exam_hour() -> None:
    # As above, for a simulation placed on its own (a manual move or a deferral, S48 Task 14).
    profile = make_profile(
        wake_time=time(5), study_windows=frozenset({M, E}), daily_study_minutes=600
    )
    for start, in_morning in ((time(9), True), (None, False), (time(18), False)):
        exam = exam_at(date(2026, 11, 5), start)
        simulation = make_task(exam, 180, TaskKind.SIMULATION)
        result = place_task(profile, [exam], [simulation], (), simulation.id, NOW)
        [block] = result.blocks
        local = block.interval.start.astimezone(JLM).time()
        assert (local < time(12)) is in_morning, start


# Properties, with a start time or none for each exam.


@PROPERTY_SETTINGS
@given(timed_plan_inputs())
def test_days_that_fit_pack_whole_and_no_block_after_the_cutoff(inputs: PlanInputs) -> None:
    profile, exams, tasks, _, now = inputs
    state = _state(inputs)
    assignment = _assign(inputs, state, profile)
    # Every day that day_fits accepted packs completely (pack_day raises otherwise).
    placed = pack_assignment(state.tasks, assignment, profile, exams)
    packed: Counter[object] = Counter()
    for task_id, interval, _ in placed:
        packed[task_id] += interval.minutes
    assigned: Counter[object] = Counter()
    for day_plan in assignment.days:
        for item in day_plan.items:
            assigned[item.task_id] += item.minutes
    assert packed == assigned

    result = plan(*inputs)
    exams_by_id = {exam.id: exam for exam in exams}
    tasks_by_id = {task.id: task for task in tasks}
    days = study_days(profile, exams, now, state.busy)
    for block in _new(result):
        exam = exams_by_id[tasks_by_id[block.task_id].exam_id]
        assert block.interval.end <= exam_cutoff(exam, profile)
        holders = [
            d.date
            for d in days
            for w in d.windows
            if w.start <= block.interval.start and block.interval.end <= w.end
        ]
        assert len(holders) == 1
        assert holders[0] <= last_study_day(exam, profile)
    assert all(tasks_by_id[block.task_id].status is TaskStatus.TODO for block in _new(result))


@PROPERTY_SETTINGS
@given(timed_replan_scenarios())
def test_a_replan_right_after_a_plan_changes_nothing_with_times(
    scenario: ReplanScenario,
) -> None:
    """N4 with exam times, on a calendar first planned before the times were set."""
    _settles(scenario, plan(*scenario), "planned")


@PROPERTY_SETTINGS
@given(timed_replan_scenarios())
def test_a_replan_right_after_a_replan_changes_nothing_with_times(
    scenario: ReplanScenario,
) -> None:
    _settles(scenario, replan(*scenario), "replanned")
