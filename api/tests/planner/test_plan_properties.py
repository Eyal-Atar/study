"""The invariants of plan() (spec 7.6): hour packing keeps what the days hold."""

import datetime as dt
import importlib
from collections import Counter, defaultdict
from collections.abc import Sequence
from dataclasses import replace
from itertools import pairwise
from uuid import UUID

from hypothesis import example, given

from app.domain.planner import (
    BREAK_MINUTES,
    MIN_PART_MINUTES,
    BlockRole,
    DayAssignment,
    FillFallback,
    FixedState,
    Interval,
    PlannedBlock,
    PlanResult,
    Profile,
    StudyDay,
    Task,
    TaskKind,
    TaskStatus,
    assign_days,
    block_role,
    busy_intervals,
    exam_cutoff,
    fixed_state,
    last_study_day,
    pack_day,
    plan,
    resolve_dependencies,
    start_minute,
    study_days,
)
from app.domain.planner.dependencies import optional_layer
from tests.planner.strategies import PROPERTY_SETTINGS, PlanInputs, plan_inputs
from tests.planner.test_plan import rounds_yield_board
from tests.planner.test_properties import _core_tasks

BUDGET_STEP = 30
MAX_DAILY_MINUTES = 960
# The module, not the function the package exports under the same name.
_PLAN_MODULE = importlib.import_module("app.domain.planner.plan")


def _state(inputs: PlanInputs) -> FixedState:
    """The same rule as plan(): the fixed blocks take their time, their task's
    minutes and their day's budget."""
    start = start_minute(inputs.now)
    fixed = [
        block for block in inputs.existing_blocks if block_role(block, start) is BlockRole.FIXED
    ]
    return fixed_state(inputs.profile, inputs.tasks, fixed, start)


def _optional_layer(tasks: Sequence[Task]) -> frozenset[UUID]:
    """The optional tasks that no core task waits for, from the input tasks, as plan()
    computes it once for every assignment (an optional task that a core task waits for
    is core)."""
    core = _core_tasks(tasks)
    return frozenset(task.id for task in tasks if task.optional and task.id not in core)


def _one_round(inputs: PlanInputs) -> PlanResult:
    """One round of plan(): one assignment of what the fixed blocks leave, packed, before
    the plan settles, with no guard and no shortfalls (`_round` of the plan module, as a
    fresh plan's first round calls it, with the optional layer offered)."""
    result: PlanResult = _PLAN_MODULE._round(
        *inputs,
        keep_valid=False,
        keep_optional=True,
        layer=optional_layer(inputs.tasks),
        with_optional=True,
        spread=True,
    )[0]
    return result


def _assign(inputs: PlanInputs, state: FixedState, profile: Profile) -> DayAssignment:
    """assign_days as plan() calls it, with this profile."""
    return assign_days(
        profile,
        inputs.exams,
        state.tasks,
        inputs.now,
        state.busy,
        used=state.used,
        simulation_days=state.simulation_days,
        after=state.after,
        optional_layer=_optional_layer(inputs.tasks),
        spread=True,
    )


def _overlaps(a: Interval, b: Interval) -> bool:
    return a.start < b.end and b.start < a.end


def _free(profile: Profile, interval: Interval) -> bool:
    """Whether the interval overlaps no commitment and no busy event of the profile."""
    return busy_intervals(profile, interval.start, interval.end) == ()


def _window_of(block: PlannedBlock, days: Sequence[StudyDay]) -> tuple[dt.date, int]:
    """The study day and window index that hold the whole block; it fails if none does."""
    holders = [
        (day.date, index)
        for day in days
        for index, window in enumerate(day.windows)
        if window.start <= block.interval.start and block.interval.end <= window.end
    ]
    assert len(holders) == 1, f"no single window holds {block}"
    return holders[0]


def _by_task(blocks: Sequence[PlannedBlock]) -> dict[UUID, list[PlannedBlock]]:
    """Task -> its blocks in time order."""
    by_task: dict[UUID, list[PlannedBlock]] = defaultdict(list)
    for block in sorted(blocks, key=lambda block: block.interval.start):
        by_task[block.task_id].append(block)
    return by_task


def _new(result: PlanResult) -> list[PlannedBlock]:
    """The blocks the plan adds, in time order: those of no existing block."""
    return sorted(
        (block for block in result.blocks if block.block_id is None),
        key=lambda block: block.interval.start,
    )


def _missing_minutes(
    tasks: Sequence[Task], result: DayAssignment | PlanResult, optional: frozenset[UUID]
) -> Counter[UUID]:
    """Exam -> the unscheduled minutes of a result, except for tasks that time cannot fix:
    those on a dependency cycle or waiting, through any chain, on one; and except for
    the optional layer, which is no shortfall (N2)."""
    in_cycle = resolve_dependencies(tasks).in_cycle
    prerequisite = resolve_dependencies(tasks).prerequisite
    exam_of = {task.id: task.exam_id for task in tasks}

    def stuck(task_id: UUID) -> bool:
        seen: set[UUID] = set()
        node: UUID | None = task_id
        while node is not None and node not in seen:
            if node in in_cycle:
                return True
            seen.add(node)
            node = prerequisite.get(node)
        return False

    missing: Counter[UUID] = Counter()
    for entry in result.unscheduled:
        if not stuck(entry.task_id) and entry.task_id not in optional:
            missing[exam_of[entry.task_id]] += entry.minutes
    return missing


def _with_budget(profile: Profile, minutes: int) -> Profile:
    return replace(profile, daily_study_minutes=minutes)


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_a_round_packs_what_its_days_hold(inputs: PlanInputs) -> None:
    """The contract between assignment and packing, on one round of plan() (_one_round).
    Before S47 Task 8 this was test_blocks_pack_what_the_days_hold on plan() itself,
    which was one round; a settled plan also holds the blocks of its later rounds (see
    the test of that name below)."""
    profile, exams, tasks, _, now = inputs
    state = _state(inputs)
    busy = state.busy
    result = _one_round(inputs)
    days = study_days(profile, exams, now, busy)
    assignment = _assign(inputs, state, profile)
    tasks_by_id = {task.id: task for task in tasks}
    remaining = {task.id: task for task in state.tasks}
    exams_by_id = {exam.id: exam for exam in exams}
    # Windows, overlaps, breaks and day sums are about the new blocks; a fixed block
    # stays where it is.
    blocks = _new(result)

    # 1. Each block lies whole in one study window.
    places = [_window_of(block, days) for block in blocks]
    # 2. No two blocks overlap, and no block overlaps busy time.
    assert all(a.interval.end <= b.interval.start for a, b in pairwise(blocks))
    assert not any(_overlaps(block.interval, taken) for block in blocks for taken in busy)
    # No block the planner placed overlaps a commitment or a busy event.
    assert all(_free(profile, block.interval) for block in blocks)
    # 3. Two blocks in a row in the same window have a break between them.
    for (a, place_a), (b, place_b) in pairwise(zip(blocks, places, strict=True)):
        if place_a == place_b:
            assert b.interval.start - a.interval.end >= dt.timedelta(minutes=BREAK_MINUTES)
    # 4. Each day's blocks hold exactly the minutes its items have, and they are
    # what pack_day makes of those items, so plan() packed the same days.
    prerequisite = resolve_dependencies(state.tasks).prerequisite
    on_day: dict[dt.date, list[PlannedBlock]] = defaultdict(list)
    for block, (date, _) in zip(blocks, places, strict=True):
        on_day[date].append(block)
    assert on_day.keys() <= {day_plan.day.date for day_plan in assignment.days}
    for day_plan in assignment.days:
        packed = on_day.get(day_plan.day.date, [])
        minutes: Counter[UUID] = Counter()
        for block in packed:
            minutes[block.task_id] += block.interval.minutes
        items: Counter[UUID] = Counter()
        for item in day_plan.items:
            items[item.task_id] += item.minutes
        assert minutes == items
        # This pins the busy rule (only done or pinned blocks take time) and the call into
        # pack_day, not the packing rules; test_pack.py and the checks above pin those.
        expected = pack_day(day_plan.day, day_plan.items, remaining, prerequisite)
        assert [(block.task_id, block.interval) for block in packed] == list(expected)

    date_of = {block: date for block, (date, _) in zip(blocks, places, strict=True)}
    by_task = _by_task(result.blocks)
    new_by_task = _by_task(blocks)
    reported = Counter(entry.task_id for entry in result.unscheduled)
    assert by_task.keys() <= tasks_by_id.keys()
    for task in tasks:
        own = by_task.get(task.id, [])
        new = new_by_task.get(task.id, [])
        # 5. A todo task is planned whole (what the fixed blocks leave of it) or reported
        # once; any other task has no blocks.
        if task.status is not TaskStatus.TODO:
            assert not own
        elif task.id in reported:
            assert reported[task.id] == 1
            assert not new
        elif task.id in remaining:
            assert sum(block.interval.minutes for block in new) == (
                remaining[task.id].estimated_minutes
            )
        else:
            assert not new
        if not own:
            continue
        # 6. The parts, fixed and new, are numbered 1..n in time order.
        assert [block.part_index for block in own] == list(range(1, len(own) + 1))
        assert all(block.part_count == len(own) for block in own)
        if not new:
            continue
        # 7. A simulation is one block; the parts of a split task are long enough.
        if task.kind is TaskKind.SIMULATION:
            assert len(new) == 1
            assert new[0].interval.minutes == remaining[task.id].estimated_minutes
        elif len(new) > 1:
            assert all(block.interval.minutes >= MIN_PART_MINUTES for block in new)
        # 8. Every block is before its exam's cutoff, on a day the exam may use.
        exam = exams_by_id[task.exam_id]
        cutoff = exam_cutoff(exam, profile)
        assert all(block.interval.end <= cutoff for block in new)
        assert all(date_of[block] <= last_study_day(exam, profile) for block in new)


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_blocks_pack_what_the_days_hold(inputs: PlanInputs) -> None:
    """On the settled plan (S47 Task 8, test 5b): every new block lies in one window of
    its study day, no two blocks overlap and none overlaps busy time, two blocks in a
    row in one window have a break between them, each day with a new block stays within
    the daily budget, the parts of a split task are long enough, and each task's new
    blocks hold what is left of it (or it is reported, once, with no new block)."""
    profile, exams, tasks, _, now = inputs
    state = _state(inputs)
    busy = state.busy
    result = plan(*inputs)
    days = study_days(profile, exams, now, busy)
    remaining = {task.id: task for task in state.tasks}
    exams_by_id = {exam.id: exam for exam in exams}
    blocks = _new(result)

    places = [_window_of(block, days) for block in blocks]
    assert all(a.interval.end <= b.interval.start for a, b in pairwise(blocks))
    assert not any(_overlaps(block.interval, taken) for block in blocks for taken in busy)
    assert all(_free(profile, block.interval) for block in blocks)
    for (a, place_a), (b, place_b) in pairwise(zip(blocks, places, strict=True)):
        if place_a == place_b:
            assert b.interval.start - a.interval.end >= dt.timedelta(minutes=BREAK_MINUTES)
    day_minutes: Counter[dt.date] = Counter()
    for block, (date, _) in zip(blocks, places, strict=True):
        day_minutes[date] += block.interval.minutes
    for date, minutes in day_minutes.items():
        assert minutes + state.used.get(date, 0) <= profile.daily_study_minutes

    date_of = {id(block): date for block, (date, _) in zip(blocks, places, strict=True)}
    by_task = _by_task(result.blocks)
    new_by_task = _by_task(blocks)
    reported = Counter(entry.task_id for entry in result.unscheduled)
    for task in tasks:
        own = by_task.get(task.id, [])
        new = new_by_task.get(task.id, [])
        if task.status is not TaskStatus.TODO:
            assert not own
        elif task.id in reported:
            assert reported[task.id] == 1
            assert not new
        elif task.id in remaining:
            assert sum(block.interval.minutes for block in new) == (
                remaining[task.id].estimated_minutes
            )
        else:
            assert not new
        if own:
            assert [block.part_index for block in own] == list(range(1, len(own) + 1))
            assert all(block.part_count == len(own) for block in own)
        if not new:
            continue
        if task.kind is TaskKind.SIMULATION:
            assert len(new) == 1
        elif len(new) > 1:
            assert all(block.interval.minutes >= MIN_PART_MINUTES for block in new)
        exam = exams_by_id[task.exam_id]
        assert all(block.interval.end <= exam_cutoff(exam, profile) for block in new)
        assert all(date_of[id(block)] <= last_study_day(exam, profile) for block in new)


def _core_and_fixed(inputs: PlanInputs, result: PlanResult) -> tuple[int, int]:
    """The core minutes in the report, and of those the kinds that never fall."""
    optional = _optional_layer(inputs.tasks)
    kinds = {task.id: task.kind for task in inputs.tasks}
    never_fall = {
        TaskKind.REVIEW,
        TaskKind.LEARN,
        TaskKind.SIMULATION,
        TaskKind.SIMULATION_REVIEW,
        TaskKind.CUSTOM,
    }
    core = [entry for entry in result.unscheduled if entry.task_id not in optional]
    return (
        sum(entry.minutes for entry in core),
        sum(entry.minutes for entry in core if kinds[entry.task_id] in never_fall),
    )


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_spreading_reports_no_core_work_the_plain_plan_places(inputs: PlanInputs) -> None:
    """N5, on plan() (S47 Task 8; it was on assign_days, where the guard was): where the
    settled plan without spread reports no core work, plan() reports none either; and
    it never reports more minutes of the kinds that never fall."""
    spread_core, spread_fixed = _core_and_fixed(inputs, plan(*inputs))
    base_core, base_fixed = _core_and_fixed(inputs, _PLAN_MODULE.plan(*inputs, _spread=False))
    if base_core == 0:
        assert spread_core == 0
    assert spread_fixed <= base_fixed


def _rounds_yield_inputs() -> PlanInputs:
    """The fixed board on which plan() takes the rounds' yield (test_plan.py)."""
    profile, exams, tasks, now = rounds_yield_board()
    return PlanInputs(
        profile=profile,
        exams=tuple(exams),
        tasks=tuple(tasks),
        existing_blocks=(),
        now=now,
    )


def test_the_fixed_board_reaches_the_rounds_yield() -> None:
    """The example of the property below only means something if it takes the yield: the
    strategy itself never produces a board where it does."""
    assert plan(*_rounds_yield_inputs()).fallback is FillFallback.ROUNDS_YIELD


@PROPERTY_SETTINGS
@given(plan_inputs())
@example(_rounds_yield_inputs())
def test_a_rounds_yield_reports_no_core_work_the_plain_plan_places(inputs: PlanInputs) -> None:
    """N5 for the rounds' yield (Task 19, test 5): when plan() takes the spread in which
    the rounds yield, and the settled plan without spread reports no core work, the
    yield reports none either; and never more minutes of the kinds that never fall.
    The strategy never reaches the yield, so a fixed board is an @example (and
    test_the_fixed_board_reaches_the_rounds_yield makes sure it does)."""
    result = plan(*inputs)
    if result.fallback is not FillFallback.ROUNDS_YIELD:
        return
    core, fixed = _core_and_fixed(inputs, result)
    base_core, base_fixed = _core_and_fixed(inputs, _PLAN_MODULE.plan(*inputs, _spread=False))
    if base_core == 0:
        assert core == 0
    assert fixed <= base_fixed


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_a_fallback_is_the_plain_plan_and_says_why(inputs: PlanInputs) -> None:
    """Step 15a in plan(): without spread there is never a fallback; with spread, a
    fallback is exactly the settled plan without spread (its shortfalls aside, which are
    worked out by each plan's own assignment), with the condition that chose it. The
    rounds' yield (Task 19) is the one fallback that is not the plain plan: see
    test_a_rounds_yield_reports_no_core_work_the_plain_plan_places."""
    base = _PLAN_MODULE.plan(*inputs, _spread=False)
    assert base.fallback is None
    result = plan(*inputs)
    if result.fallback is None or result.fallback is FillFallback.ROUNDS_YIELD:
        return
    assert (result.blocks, result.removed, result.unscheduled, result.warnings) == (
        base.blocks,
        base.removed,
        base.unscheduled,
        base.warnings,
    )
    assert result.fallback in set(FillFallback)
    if result.fallback is FillFallback.BASE_REPORTS_NONE:
        assert _core_and_fixed(inputs, base)[0] == 0


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_dependencies_hold_in_time(inputs: PlanInputs) -> None:
    profile, exams, _, _, now = inputs
    state = _state(inputs)
    result = plan(*inputs)
    days = study_days(profile, exams, now, state.busy)
    tasks_by_id = {task.id: task for task in state.tasks}
    prerequisites = resolve_dependencies(state.tasks).prerequisite
    by_task = _by_task(_new(result))

    for task_id, own in by_task.items():
        prerequisite = prerequisites.get(task_id)
        if prerequisite is None:
            continue
        assert prerequisite in by_task
        last = by_task[prerequisite][-1]
        first = own[0]
        assert last.interval.end <= first.interval.start
        kinds = (tasks_by_id[task_id].kind, tasks_by_id[prerequisite].kind)
        if TaskKind.SIMULATION in kinds:
            assert _window_of(last, days)[0] < _window_of(first, days)[0]


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_shortfalls_match_the_report(inputs: PlanInputs) -> None:
    """Each shortfall has the exam's missing minutes, and its suggested budget is
    the smallest step of 30 that leaves the exam nothing missing."""
    profile = inputs.profile
    state = _state(inputs)
    result = plan(*inputs)
    optional = _optional_layer(inputs.tasks)
    missing = _missing_minutes(state.tasks, result, optional)

    shortfalls = {shortfall.exam_id: shortfall for shortfall in result.shortfalls}
    assert len(shortfalls) == len(result.shortfalls)
    assert shortfalls.keys() == {exam_id for exam_id, minutes in missing.items() if minutes > 0}
    budget = profile.daily_study_minutes
    trials: dict[int, Counter[UUID]] = {}

    def missing_with(minutes: int) -> Counter[UUID]:
        if minutes not in trials:
            trial = _assign(inputs, state, _with_budget(profile, minutes))
            trials[minutes] = _missing_minutes(state.tasks, trial, optional)
        return trials[minutes]

    for exam_id, shortfall in shortfalls.items():
        assert shortfall.minutes == missing[exam_id]
        suggested = shortfall.daily_minutes
        if suggested is None:
            if budget < MAX_DAILY_MINUTES:
                assert missing_with(MAX_DAILY_MINUTES)[exam_id] > 0
            continue
        assert suggested % BUDGET_STEP == 0
        assert budget < suggested <= MAX_DAILY_MINUTES
        assert missing_with(suggested)[exam_id] == 0
        if suggested - BUDGET_STEP > budget:
            assert missing_with(suggested - BUDGET_STEP)[exam_id] > 0


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_same_input_same_output(inputs: PlanInputs) -> None:
    assert plan(*inputs) == plan(*inputs)


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_the_report_holds_only_todo_tasks_of_the_input(inputs: PlanInputs) -> None:
    todo = {task.id for task in inputs.tasks if task.status is TaskStatus.TODO}
    reported = Counter(entry.task_id for entry in plan(*inputs).unscheduled)
    assert reported.keys() <= todo
    assert all(count == 1 for count in reported.values())
