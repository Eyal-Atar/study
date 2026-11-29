"""The invariants of stages 1-3 (spec 7.6), for every input the strategies produce."""

import datetime as dt
from collections import Counter, defaultdict
from collections.abc import Mapping, Sequence
from itertools import pairwise
from uuid import UUID

import pytest
from hypothesis import given

from app.domain.planner import (
    MIN_PART_MINUTES,
    DayAssignment,
    DayPlan,
    FillFallback,
    Task,
    TaskKind,
    TaskStatus,
    UnscheduledReason,
    assign_days,
    awake_span,
    busy_intervals,
    day_fits,
    exam_cutoff,
    last_study_day,
    open_windows,
    resolve_dependencies,
    study_date,
    study_days,
)
from tests.planner.strategies import PROPERTY_SETTINGS, PlannerInputs, planner_inputs

# The properties of assign_days hold with spread (a whole plan) and without it (the
# next free place, as for a single task).
both_modes = pytest.mark.parametrize("spread", [False, True])

MIN_WINDOW_MINUTES = 30  # spec 7.6: a stretch shorter than 30 minutes does not count


def _ceil_to_minute(instant: dt.datetime) -> dt.datetime:
    floored = instant.replace(second=0, microsecond=0)
    return floored if floored == instant else floored + dt.timedelta(minutes=1)


def _tasks_by_id(inputs: PlannerInputs) -> dict[UUID, Task]:
    return {task.id: task for task in inputs.tasks}


def _split(plan: DayPlan, tasks: Mapping[UUID, Task]) -> tuple[list[int], int | None]:
    """The minutes of the day's regular items, and of its simulation if it has one
    (a day never holds two)."""
    regular: list[int] = []
    simulations: list[int] = []
    for item in plan.items:
        is_simulation = tasks[item.task_id].kind is TaskKind.SIMULATION
        (simulations if is_simulation else regular).append(item.minutes)
    assert len(simulations) <= 1
    return regular, simulations[0] if simulations else None


def _goes_in_whole(plan: DayPlan, minutes: int, tasks: Mapping[UUID, Task], daily: int) -> bool:
    """Whether an item of these minutes still goes whole into the day as planned:
    within the daily budget, and with the capacity rule."""
    regular, simulation = _split(plan, tasks)
    used = sum(item.minutes for item in plan.items)
    windows = [window.minutes for window in plan.day.windows]
    return used + minutes <= daily and day_fits(windows, [*regular, minutes], simulation)


def _wait(task: Task, prerequisite: Task) -> int:
    """The calendar days the task waits after its prerequisite's last day: its
    gap_days, and at least one for a dependent of a simulation and for a simulation
    that has a prerequisite (spec N1)."""
    simulation = TaskKind.SIMULATION in (task.kind, prerequisite.kind)
    return max(task.gap_days, 1 if simulation else 0)


def _places(result: DayAssignment) -> dict[UUID, list[tuple[dt.date, int, int]]]:
    """Each task on the board -> its items as (date, position in the day, minutes)."""
    places: dict[UUID, list[tuple[dt.date, int, int]]] = defaultdict(list)
    for plan in result.days:
        for position, item in enumerate(plan.items):
            places[item.task_id].append((plan.day.date, position, item.minutes))
    return places


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_study_days_invariants(inputs: PlannerInputs) -> None:
    profile, exams, _, now, busy = inputs
    days = study_days(profile, exams, now, busy)
    start = _ceil_to_minute(now)

    assert all(earlier.date < later.date for earlier, later in pairwise(days))
    # Sorted and disjoint within each day and across days.
    windows = [window for day in days for window in day.windows]
    assert all(earlier.end <= later.start for earlier, later in pairwise(windows))
    for day in days:
        awake = awake_span(profile, day.date)
        cutoffs = [
            exam_cutoff(exam, profile)
            for exam in exams
            if last_study_day(exam, profile) == day.date
        ]
        for window in day.windows:
            assert window.minutes >= MIN_WINDOW_MINUTES
            for bound in (window.start, window.end):
                assert bound.tzinfo is dt.UTC
                assert bound.second == 0 and bound.microsecond == 0
            assert window.start >= start
            assert awake is not None and awake.start <= window.start and window.end <= awake.end
            # Ends by the cutoff, so it cannot cross it: the night before a rest day ends then.
            assert all(window.end <= cutoff for cutoff in cutoffs)
            assert all(window.end <= taken.start or taken.end <= window.start for taken in busy)
            # Commitments and busy events are never study time.
            assert busy_intervals(profile, window.start, window.end) == ()


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_every_task_is_scheduled_or_reported(inputs: PlannerInputs, spread: bool) -> None:
    result = assign_days(*inputs, spread=spread)
    placed: Counter[UUID] = Counter()
    for plan in result.days:
        on_day = [item.task_id for item in plan.items]
        assert len(on_day) == len(set(on_day))
        for item in plan.items:
            assert item.minutes > 0
            placed[item.task_id] += item.minutes
    reported = Counter(entry.task_id for entry in result.unscheduled)
    reported_minutes = {entry.task_id: entry.minutes for entry in result.unscheduled}

    for task in inputs.tasks:
        if task.status is not TaskStatus.TODO:
            assert task.id not in placed and task.id not in reported
        elif task.id in placed:
            assert placed[task.id] == task.estimated_minutes
            assert task.id not in reported
        else:
            assert reported[task.id] == 1
            assert reported_minutes[task.id] == task.estimated_minutes
    known = _tasks_by_id(inputs).keys()
    assert placed.keys() <= known and reported.keys() <= known


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_days_respect_deadlines_and_capacity(inputs: PlannerInputs, spread: bool) -> None:
    profile, exams, _, now, busy = inputs
    result = assign_days(*inputs, spread=spread)
    tasks = _tasks_by_id(inputs)
    exams_by_id = {exam.id: exam for exam in exams}

    # A plan for every study day, so the windows checked below are the real ones.
    assert [plan.day for plan in result.days] == list(study_days(profile, exams, now, busy))
    for plan in result.days:
        for item in plan.items:
            exam = exams_by_id[tasks[item.task_id].exam_id]
            assert plan.day.date <= last_study_day(exam, profile)
            cutoff = exam_cutoff(exam, profile)
            assert all(window.end <= cutoff for window in plan.day.windows)
        assert sum(item.minutes for item in plan.items) <= profile.daily_study_minutes
        regular, simulation = _split(plan, tasks)
        assert day_fits([window.minutes for window in plan.day.windows], regular, simulation)


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_simulations_and_parts(inputs: PlannerInputs, spread: bool) -> None:
    result = assign_days(*inputs, spread=spread)
    tasks = _tasks_by_id(inputs)
    for plan in result.days:
        on_day = [item for item in plan.items if tasks[item.task_id].kind is TaskKind.SIMULATION]
        assert len(on_day) <= 1
    study = {plan.day.date: plan.day for plan in result.days}

    for task_id, parts in _places(result).items():
        task = tasks[task_id]
        if task.kind is TaskKind.SIMULATION:
            assert len(parts) == 1
            ((date, _, minutes),) = parts
            assert minutes == task.estimated_minutes
            assert any(window.minutes >= minutes for window in study[date].windows)
        elif len(parts) > 1:
            assert all(minutes >= MIN_PART_MINUTES for _, _, minutes in parts)


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_dependencies_hold(inputs: PlannerInputs, spread: bool) -> None:
    result = assign_days(*inputs, spread=spread)
    tasks = _tasks_by_id(inputs)
    prerequisites = resolve_dependencies(inputs.tasks).prerequisite
    places = _places(result)

    for task_id, parts in places.items():
        prerequisite = prerequisites.get(task_id)
        if prerequisite is None:
            continue
        assert prerequisite in places
        last_date, last_position, _ = max(places[prerequisite])
        first_date, first_position, _ = min(parts)
        assert (last_date, last_position) < (first_date, first_position)
        assert (first_date - last_date).days >= _wait(tasks[task_id], tasks[prerequisite])


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_reported_tasks_did_not_fit(inputs: PlannerInputs, spread: bool) -> None:
    """A task reported for lack of time went whole into none of the days it was
    ready on. Only for a task that an empty day of its exam holds whole (a longer
    one spans days), and not a simulation or a review, which have their own steps.
    Readiness comes from the board: from the prerequisite's last day, plus the
    calendar days the task waits after it."""
    _check_reported_did_not_fit(inputs, UnscheduledReason.NOT_ENOUGH_TIME, spread)


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_reported_optional_tasks_did_not_fit(inputs: PlannerInputs, spread: bool) -> None:
    """The optional pass meets every day after all core work, so an optional task
    reported for lack of time did not fit either (N2)."""
    _check_reported_did_not_fit(inputs, UnscheduledReason.OPTIONAL_NO_TIME, spread)


def _check_reported_did_not_fit(
    inputs: PlannerInputs, reason: UnscheduledReason, spread: bool
) -> None:
    profile = inputs.profile
    result = assign_days(*inputs, spread=spread)
    tasks = _tasks_by_id(inputs)
    last_days = {exam.id: last_study_day(exam, profile) for exam in inputs.exams}
    prerequisites = resolve_dependencies(inputs.tasks).prerequisite
    places = _places(result)
    daily = profile.daily_study_minutes
    own_steps = (TaskKind.SIMULATION, TaskKind.SIMULATION_REVIEW)

    for entry in result.unscheduled:
        task = tasks[entry.task_id]
        if entry.reason is not reason or task.kind in own_steps:
            continue
        minutes = task.estimated_minutes
        eligible = [
            plan
            for plan in result.days
            if plan.day.windows and plan.day.date <= last_days[task.exam_id]
        ]
        if not any(
            _goes_in_whole(DayPlan(day=plan.day, items=()), minutes, tasks, daily)
            for plan in eligible
        ):
            continue  # a multi-day task
        ready_from = dt.date.min
        prerequisite = prerequisites.get(task.id)
        if prerequisite is not None:
            assert prerequisite in places  # else the reason is dependency_not_scheduled
            ready_from = max(date for date, _, _ in places[prerequisite])
            ready_from += dt.timedelta(days=_wait(task, tasks[prerequisite]))
        for plan in eligible:
            if plan.day.date >= ready_from:
                assert not _goes_in_whole(plan, minutes, tasks, daily)


def _core_tasks(tasks: Sequence[Task]) -> frozenset[UUID]:
    """The todo tasks that are not optional, and the optional ones that a core task
    waits for, directly or through other tasks."""
    prerequisites = resolve_dependencies(tasks).prerequisite
    core = {task.id for task in tasks if task.status is TaskStatus.TODO and not task.optional}
    for task_id in list(core):
        node = prerequisites.get(task_id)
        while node is not None and node not in core:
            core.add(node)
            node = prerequisites.get(node)
    return frozenset(core)


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_optional_tasks_are_extra(inputs: PlannerInputs, spread: bool) -> None:
    """N2: only an optional task is reported with optional_no_time, and lack of time
    reports an optional task so unless a core task waits for it. On a board where no
    core task waits for an optional one, the core work is placed and reported
    exactly as on the board without the optional tasks."""
    result = assign_days(*inputs, spread=spread)
    tasks = _tasks_by_id(inputs)
    core = _core_tasks(inputs.tasks)
    for entry in result.unscheduled:
        if entry.reason is UnscheduledReason.OPTIONAL_NO_TIME:
            assert tasks[entry.task_id].optional and entry.task_id not in core
        if entry.reason is UnscheduledReason.NOT_ENOUGH_TIME:
            assert entry.task_id in core

    if any(task.optional for task in inputs.tasks if task.id in core):
        return  # a core task waits for an optional one
    alone = assign_days(
        *inputs._replace(tasks=tuple(t for t in inputs.tasks if not t.optional)), spread=spread
    )

    def core_items(found: DayAssignment) -> list[tuple[dt.date, list[tuple[UUID, int]]]]:
        return [
            (plan.day.date, [(i.task_id, i.minutes) for i in plan.items if i.task_id in core])
            for plan in found.days
        ]

    assert core_items(result) == core_items(alone)
    assert [entry for entry in result.unscheduled if entry.task_id in core] == list(
        alone.unscheduled
    )


@both_modes
@PROPERTY_SETTINGS
@given(inputs=planner_inputs())
def test_same_input_same_output(inputs: PlannerInputs, spread: bool) -> None:
    assert assign_days(*inputs, spread=spread) == assign_days(*inputs, spread=spread)


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_every_window_belongs_to_its_study_day(inputs: PlannerInputs) -> None:
    profile, exams, _, now, busy = inputs
    one_minute = dt.timedelta(minutes=1)
    pairs = [(day.date, day.windows) for day in study_days(profile, exams, now, busy)]
    pairs += list(open_windows(profile, exams, now).items())
    for date, windows in pairs:
        for window in windows:
            assert study_date(profile, window.start) == date
            assert study_date(profile, window.end - one_minute) == date


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_spreading_reports_no_core_work_the_plain_fill_places(inputs: PlannerInputs) -> None:
    """N5: where the fill without spread reports no core work, the fill with spread
    reports none either; and it never reports more minutes of the kinds that never
    fall. Core is every task but the optional layer of the input."""
    core = _core_tasks(inputs.tasks)
    never_fall = {
        TaskKind.REVIEW,
        TaskKind.LEARN,
        TaskKind.SIMULATION,
        TaskKind.SIMULATION_REVIEW,
        TaskKind.CUSTOM,
    }
    tasks = _tasks_by_id(inputs)

    def reported(result: DayAssignment) -> tuple[int, int]:
        entries = [entry for entry in result.unscheduled if entry.task_id in core]
        return (
            sum(entry.minutes for entry in entries),
            sum(entry.minutes for entry in entries if tasks[entry.task_id].kind in never_fall),
        )

    spread_core, spread_fixed = reported(assign_days(*inputs, spread=True))
    base_core, base_fixed = reported(assign_days(*inputs))
    if base_core == 0:
        assert spread_core == 0
    assert spread_fixed <= base_fixed


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_a_fallback_is_the_fill_without_spread_and_says_why(inputs: PlannerInputs) -> None:
    """Step 15a: without spread there is never a fallback; with spread, a fallback is
    exactly the fill without spread, with the condition that chose it."""
    base = assign_days(*inputs)
    assert base.fallback is None
    result = assign_days(*inputs, spread=True)
    if result.fallback is None:
        return
    assert (result.days, result.unscheduled, result.warnings) == (
        base.days,
        base.unscheduled,
        base.warnings,
    )
    assert result.fallback in set(FillFallback)
    core = _core_tasks(inputs.tasks)
    if result.fallback is FillFallback.BASE_REPORTS_NONE:
        assert not any(entry.task_id in core for entry in base.unscheduled)
