"""The invariants of replanning (spec 7.6), on calendars a few days into their life.

"Fixed", "candidate" and "history" are the block roles at the scenario's now. A
candidate is "kept" when its id is in the result's blocks; a block is "new" when
it has no block_id. "Live" blocks are the fixed, the kept and the new ones. The
helpers compute all of these from the scenario and the result, with block_role,
fixed_state, study_days and study_date only, not with the planner's own passes.
"""

import datetime as dt
import importlib
import json
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import replace
from itertools import pairwise
from typing import NamedTuple
from uuid import NAMESPACE_OID, UUID, uuid5
from zoneinfo import ZoneInfo

import pytest
from hypothesis import HealthCheck, example, given, settings
from hypothesis import strategies as st

from app.domain.planner import (
    BREAK_MINUTES,
    MIN_PART_MINUTES,
    BlockRole,
    BlockStatus,
    Exam,
    ExistingBlock,
    FillFallback,
    Interval,
    PlannedBlock,
    PlanResult,
    Profile,
    SnapshotBlock,
    StudyDay,
    StudyWindow,
    Task,
    TaskKind,
    TaskStatus,
    block_role,
    busy_intervals,
    exam_cutoff,
    fixed_state,
    last_study_day,
    parse_snapshot,
    place_task,
    plan,
    replan,
    resolve_dependencies,
    snapshot,
    start_minute,
    study_date,
    study_days,
    undo,
    valid_blocks,
)
from tests.planner.factories import make_profile
from tests.planner.strategies import PROPERTY_SETTINGS, ReplanScenario, replan_scenarios
from tests.planner.test_plan import rounds_yield_board
from tests.planner.test_properties import _core_tasks

# The module, not the function the package exports under the same name.
_PLAN_MODULE = importlib.import_module("app.domain.planner.plan")
FRESH_MIN_GAIN_MINUTES = _PLAN_MODULE.FRESH_MIN_GAIN_MINUTES
FRESH_MIN_GAIN_PERCENT = _PLAN_MODULE.FRESH_MIN_GAIN_PERCENT

_BREAK = dt.timedelta(minutes=BREAK_MINUTES)
# The smallest task the model accepts: what a partly done task keeps at least.
_MIN_REMAINDER = 5
# A new block may top a task up past its estimate to that smallest remainder.
_MAX_OVERSHOOT = _MIN_REMAINDER - 1


# The minimal reproductions of the findings of S08 Task 7, kept as explicit examples
# so that every run checks them first.
def _id(number: int) -> UUID:
    return UUID(int=number)


def _at(month: int, day: int, hour: int, minute: int = 0) -> dt.datetime:
    return dt.datetime(2026, month, day, hour, minute, tzinfo=dt.UTC)


def _scenario(
    profile: Profile, tasks: Sequence[Task], blocks: Sequence[ExistingBlock], now: dt.datetime
) -> ReplanScenario:
    exams = tuple({task.exam_id: None for task in tasks})
    return ReplanScenario(
        profile=profile,
        exams=tuple(Exam(id=exam_id, exam_date=_EXAM_DATE, difficulty=3) for exam_id in exams),
        tasks=tuple(tasks),
        existing_blocks=tuple(blocks),
        now=now,
    )


_EXAM_DATE = dt.date(2026, 11, 20)
_PROFILE = Profile(
    timezone=ZoneInfo("UTC"),
    wake_time=dt.time(7),
    sleep_time=dt.time(23),
    daily_study_minutes=240,
    study_windows=frozenset({StudyWindow.MORNING, StudyWindow.AFTERNOON}),
    rest_days_before_exam=0,
    study_start_delay=dt.timedelta(0),
)


def _block(
    number: int,
    task: int,
    start: dt.datetime,
    minutes: int,
    status: BlockStatus = BlockStatus.PLANNED,
    *,
    pinned: bool = False,
) -> ExistingBlock:
    return ExistingBlock(
        id=_id(number),
        task_id=_id(task),
        interval=Interval(start, start + dt.timedelta(minutes=minutes)),
        status=status,
        pinned=pinned,
    )


# Finding 2: tasks 2 and 4 wait for each other, and a pinned block covers task 2.
FINDING_2 = _scenario(
    _PROFILE,
    [
        Task(
            id=_id(2), exam_id=_id(1), kind=TaskKind.LEARN, estimated_minutes=30, depends_on=_id(4)
        ),
        Task(
            id=_id(4), exam_id=_id(1), kind=TaskKind.LEARN, estimated_minutes=30, depends_on=_id(2)
        ),
    ],
    [_block(101, 2, _at(11, 14, 10), 30, pinned=True)],
    _at(11, 14, 9),
)
# Finding 4: 30 minutes of a task done, then its estimate raised to 32.
FINDING_4 = _scenario(
    _PROFILE,
    [Task(id=_id(2), exam_id=_id(1), kind=TaskKind.LEARN, estimated_minutes=32)],
    [_block(101, 2, _at(11, 14, 8), 30, BlockStatus.DONE)],
    _at(11, 14, 9),
)
# Finding 3: a planned block that overlaps a done block of the same task, both later
# today. The database forbids that overlap, so the undo property drops the done block
# from its board (see _as_in_the_database).
FINDING_3 = _scenario(
    _PROFILE,
    [Task(id=_id(2), exam_id=_id(1), kind=TaskKind.LEARN, estimated_minutes=30)],
    [
        _block(101, 2, _at(11, 14, 13), 30),
        _block(102, 2, _at(11, 14, 13), 15, BlockStatus.DONE, pinned=True),
    ],
    _at(11, 14, 9),
)


# Final review C1: a simulation pair whose prerequisite was finished earlier today,
# on the exam's only study day (November 1 in Israel; the study window starts at
# 07:00Z). The dependent must not land later the same day.
def _done_today_pair(prerequisite: TaskKind, dependent: TaskKind) -> ReplanScenario:
    exam = Exam(id=_id(1), exam_date=dt.date(2026, 11, 3), difficulty=3)
    return ReplanScenario(
        profile=make_profile(),
        exams=(exam,),
        tasks=(
            Task(id=_id(2), exam_id=exam.id, kind=prerequisite, estimated_minutes=60),
            Task(
                id=_id(3),
                exam_id=exam.id,
                kind=dependent,
                estimated_minutes=60,
                depends_on=_id(2),
            ),
        ),
        existing_blocks=(_block(101, 2, _at(11, 1, 6), 60, BlockStatus.DONE),),
        now=_at(11, 1, 7, 30),
    )


FINAL_C1 = _done_today_pair(TaskKind.SIMULATION, TaskKind.REVIEW)
FINAL_C1_MIRROR = _done_today_pair(TaskKind.LEARN, TaskKind.SIMULATION)


# Boards of plan_eval (S47 Task 8) on which a replan right after plan() moved blocks or
# changed the report before plan() settled, shrunk by removing tasks while it still did.
# A spec lists the tasks in input order: kind (L learn, P practice, R review,
# S simulation, V simulation_review), minutes, focus, and "<n" for a prerequisite.
_SPEC_KINDS = {
    "L": TaskKind.LEARN,
    "P": TaskKind.PRACTICE,
    "R": TaskKind.REVIEW,
    "S": TaskKind.SIMULATION,
    "V": TaskKind.SIMULATION_REVIEW,
}
_EVAL_NOW = dt.datetime(2026, 11, 16, 8, 30, tzinfo=ZoneInfo("Asia/Jerusalem"))


def _eval_board(
    spec: str,
    exam_date: dt.date,
    difficulty: int,
    *,
    wake: dt.time,
    sleep: dt.time,
    daily: int,
    windows: frozenset[StudyWindow],
    rest: int,
) -> ReplanScenario:
    exam = Exam(id=_id(999), exam_date=exam_date, difficulty=difficulty)
    tasks = []
    for number, word in enumerate(spec.split()):
        head, _, prerequisite = word.partition("<")
        minutes, _, focus = head[1:].partition("f")
        tasks.append(
            Task(
                id=_id(1000 + number),
                exam_id=exam.id,
                kind=_SPEC_KINDS[head[0]],
                estimated_minutes=int(minutes),
                focus=int(focus),
                depends_on=_id(1000 + int(prerequisite)) if prerequisite else None,
            )
        )
    profile = Profile(
        timezone=ZoneInfo("Asia/Jerusalem"),
        wake_time=wake,
        sleep_time=sleep,
        daily_study_minutes=daily,
        study_windows=windows,
        rest_days_before_exam=rest,
        study_start_delay=dt.timedelta(hours=1),
    )
    return ReplanScenario(
        profile=profile, exams=(exam,), tasks=tuple(tasks), existing_blocks=(), now=_EVAL_NOW
    )


# Board 49: a whole practice the plan reported, which the replan split into two parts.
EVAL_49 = _eval_board(
    "L90f5 L90f6 P90f7<1 L90f5 P90f6<3 L90f5 P90f6<5 L90f6 P90f7<7 L90f4 P90f5<9 "
    "P90f7<2 P90f6<4 S180f9<12 V90f6<13 L90f5 P90f6<15 L90f6 P90f7<17 L90f5 P90f6<19 "
    "L90f5 P90f6<21 L90f6 P90f7<23 L90f4 P90f5<25 P90f7<18 P90f6<20 S180f9<28 "
    "V90f6<29 L90f5 P90f6<31 L90f6 P90f7<33 L90f5 P90f6<35 L90f5 P90f6<37 L90f6 "
    "P90f7<39 L90f4 P90f5<41 P90f7<34 P90f6<36 S180f9<44 V90f6<45",
    dt.date(2026, 12, 13),
    3,
    wake=dt.time(6, 30),
    sleep=dt.time(23),
    daily=240,
    windows=frozenset({StudyWindow.MORNING, StudyWindow.NIGHT}),
    rest=2,
)
# Board 54: the same blocks, and the reason went from not_enough_time to
# dependency_too_late (the blocks that stay hold the task past its last day).
EVAL_54 = _eval_board(
    "L90f7 P90f8<0 L90f7<1 P90f8<2 L90f8<3 P90f8<4 L90f7<5 P90f8<6 L70f6<7 P70f6<8 "
    "L90f7<9 P90f7<10 L70f6<11 L90f6<12 P90f7<13 L70f6<14 L90f7 P90f8<16 L90f7<17 "
    "P90f8<18 L90f8<19 P90f8<20 L90f7<21 P90f8<22 L70f6<23 P70f6<24 L90f7<25 P90f7<26 "
    "L70f6<27 L90f6<28 P90f7<29 L70f6<30",
    dt.date(2026, 12, 18),
    2,
    wake=dt.time(7),
    sleep=dt.time(23, 30),
    daily=120,
    windows=frozenset({StudyWindow.AFTERNOON, StudyWindow.NIGHT}),
    rest=1,
)
# Board 197: a replan of the replan still added blocks (not shrunk: every task counts).
EVAL_197 = _eval_board(
    "V85f6 R60f4 L85f6<1 L85f6<2 P85f7<3 L60f6<3 P85f7<5 L90f8<3 P90f8<7 L85f7<7 "
    "P85f7<9 V85f6 R60f4 L85f6<12 L85f6<13 P85f7<14 L60f6<14 P85f7<16 L90f8<14 "
    "P90f8<18 L85f7<18 P85f7<20 P85f8<20 S90f9<22 V85f6<23 R60f4 L85f6<25 L85f6<26 "
    "P85f7<27 L60f6<27 P85f7<29 L90f8<27 P90f8<31 L85f7<31 P85f7<33 P85f8<33 S90f9<35 "
    "V85f6<36 R60f4 L85f6<38 L85f6<39 P85f7<40 L60f6<40 P85f7<42 L90f8<40 P90f8<44 "
    "L85f7<44 P85f7<46 P85f8<46 S90f9<48 V85f6<49 R60f4 L85f6<51 L85f6<52 P85f7<53 "
    "L60f6<53 P85f7<55 L90f8<53 P90f8<57 L85f7<57 P85f7<59 P85f8<59 S90f9<61 V85f6<62 "
    "R60f4 L85f6<64 L85f6<65 P85f7<66 L60f6<66 P85f7<68 L90f8<66 P90f8<70 L85f7<70 "
    "P85f7<72 P85f8<72 S90f9<74 V85f6<75 R60f4 L85f6<77 L85f6<78 P85f7<79 L60f6<79 "
    "P85f7<81 L90f8<79 P90f8<83 L85f7<83 P85f7<85 P85f8<85 S90f9<87 V85f6<88 R60f4 "
    "L85f6<90 L85f6<91 P85f7<92 L60f6<92 P85f7<94 L90f8<92 P90f8<96 L85f7<96 P85f7<98 "
    "P85f8<98",
    dt.date(2026, 12, 20),
    1,
    wake=dt.time(7),
    sleep=dt.time(23, 30),
    daily=360,
    windows=frozenset({StudyWindow.MORNING, StudyWindow.NIGHT}),
    rest=2,
)


class _Roles(NamedTuple):
    start: dt.datetime
    fixed: list[ExistingBlock]
    candidates: list[ExistingBlock]
    history: list[ExistingBlock]


def _roles(scenario: ReplanScenario) -> _Roles:
    start = start_minute(scenario.now)
    roles = _Roles(start, [], [], [])
    for block in scenario.existing_blocks:
        match block_role(block, start):
            case BlockRole.FIXED:
                roles.fixed.append(block)
            case BlockRole.CANDIDATE:
                roles.candidates.append(block)
            case BlockRole.HISTORY:
                roles.history.append(block)
    return roles


def _overlaps(a: Interval, b: Interval) -> bool:
    return a.start < b.end and b.start < a.end


def _free(profile: Profile, interval: Interval) -> bool:
    """Whether the interval overlaps no commitment and no busy event of the profile."""
    return busy_intervals(profile, interval.start, interval.end) == ()


def _apart(a: Interval, b: Interval) -> bool:
    """Whether a break of BREAK_MINUTES fits between the two."""
    return a.end + _BREAK <= b.start or b.end + _BREAK <= a.start


def _window_date(interval: Interval, days: Sequence[StudyDay]) -> dt.date:
    """The study day of the one window that holds the whole interval; fails if none does."""
    holders = [
        day.date
        for day in days
        for window in day.windows
        if window.start <= interval.start and interval.end <= window.end
    ]
    assert len(holders) == 1, f"no single window holds {interval}"
    return holders[0]


def _unscheduled_minutes(result: PlanResult) -> int:
    return sum(item.minutes for item in result.unscheduled)


def _new_id(block: PlannedBlock, generation: str) -> UUID:
    """A deterministic id for a new block, as as_existing makes one. The generation
    keeps it apart from the ids of the scenario's own blocks: a history block of the
    same task at the same time has the id as_existing gives."""
    return uuid5(NAMESPACE_OID, f"{generation}:{block.task_id}:{block.interval.start.isoformat()}")


def _wait(task: Task, prerequisite: Task) -> int:
    """The calendar days the task waits after its todo prerequisite's last day: its
    gap_days, and at least one when either of the two is a simulation."""
    simulation = TaskKind.SIMULATION in (task.kind, prerequisite.kind)
    return max(task.gap_days, 1 if simulation else 0)


def _check_invariants(scenario: ReplanScenario, result: PlanResult) -> None:
    """Rules 1-11 of the brief, with rule 7 as the user decided it: a simulation
    that has a fixed or kept block is covered by it, whatever its length."""
    profile, exams, tasks, _, now = scenario
    roles = _roles(scenario)
    start = roles.start
    tasks_by_id = {task.id: task for task in tasks}
    exams_by_id = {exam.id: exam for exam in exams}
    todo = {task.id for task in tasks if task.status is TaskStatus.TODO}
    fixed_by_id = {block.id: block for block in roles.fixed}
    candidates_by_id = {block.id: block for block in roles.candidates}

    def date_of(interval: Interval) -> dt.date:
        return study_date(profile, interval.start)

    def is_simulation(task_id: UUID) -> bool:
        task = tasks_by_id.get(task_id)
        return task is not None and task.kind is TaskKind.SIMULATION

    # 1. Fixed blocks of todo tasks come back in place; a fixed id is never removed;
    # every block_id is an existing fixed or candidate block, in its place.
    ids = [block.block_id for block in result.blocks if block.block_id is not None]
    assert len(ids) == len(set(ids))
    placed = {block.block_id: block for block in result.blocks if block.block_id is not None}
    for existing in roles.fixed:
        if existing.task_id in todo:
            assert existing.id in placed, f"fixed block {existing.id} is missing"
            assert placed[existing.id].interval == existing.interval
        assert existing.id not in result.removed
    for block_id, block in placed.items():
        original = fixed_by_id.get(block_id) or candidates_by_id.get(block_id)
        assert original is not None, f"block_id {block_id} is no fixed or candidate block"
        assert block.interval == original.interval
        assert block.task_id == original.task_id

    # 2. Each candidate is either kept or removed; removed holds only candidates;
    # history is in neither.
    removed = Counter(result.removed)
    assert all(count == 1 for count in removed.values())
    assert removed.keys() <= candidates_by_id.keys()
    for existing in roles.candidates:
        assert (existing.id in placed) != (existing.id in removed)
    for existing in roles.history:
        assert existing.id not in placed
        assert existing.id not in removed

    kept = [block for block in roles.candidates if block.id in placed]
    new = sorted(
        (block for block in result.blocks if block.block_id is None),
        key=lambda block: block.interval.start,
    )

    # 3. Each new block lies in one window of what the fixed and kept blocks leave,
    # so it overlaps no live block and keeps a break from the fixed and kept ones.
    state = fixed_state(profile, tasks, [*roles.fixed, *kept], start)
    days = study_days(profile, exams, now, state.busy)
    window_date = {id(block): _window_date(block.interval, days) for block in new}
    standing = [block.interval for block in [*roles.fixed, *kept] if block.interval.end > start]
    for block in new:
        assert all(_apart(block.interval, other) for other in standing)
    for a, b in pairwise(new):
        assert a.interval.end <= b.interval.start

    # 3b. No new or kept block overlaps a commitment or a busy event; fixed blocks are
    # where the user put them.
    for interval in [*(block.interval for block in new), *(block.interval for block in kept)]:
        assert _free(profile, interval), f"{interval} overlaps busy time"

    # 4. Kept blocks overlap neither each other nor a fixed block.
    for index, existing in enumerate(kept):
        interval = existing.interval
        assert not any(_overlaps(interval, other.interval) for other in kept[index + 1 :])
        assert not any(_overlaps(interval, other.interval) for other in roles.fixed)

    # 5. A day with a new or kept block stays within the daily budget.
    live = [
        *((block.task_id, block.interval) for block in [*roles.fixed, *kept]),
        *((block.task_id, block.interval) for block in new),
    ]
    day_minutes: Counter[dt.date] = Counter()
    for _, interval in live:
        day_minutes[date_of(interval)] += interval.minutes
    movable = [
        *((block.task_id, block.interval) for block in new),
        *((existing.task_id, existing.interval) for existing in kept),
    ]
    for _, interval in movable:
        day = date_of(interval)
        assert day_minutes[day] <= profile.daily_study_minutes, f"day {day} is over budget"

    # 6. At most one movable simulation a day, and none on a day with a fixed one.
    fixed_simulation_days = {
        date_of(block.interval) for block in roles.fixed if is_simulation(block.task_id)
    }
    movable_simulations = Counter(
        date_of(interval) for task_id, interval in movable if is_simulation(task_id)
    )
    for day, count in movable_simulations.items():
        assert count == 1, f"day {day} holds {count} simulations"
        assert day not in fixed_simulation_days

    # 7. A todo task is reported once, with what is left of it, or is covered.
    by_task: dict[UUID, list[PlannedBlock]] = defaultdict(list)
    for block in sorted(result.blocks, key=lambda b: (b.interval.start, b.interval.end)):
        by_task[block.task_id].append(block)
    new_by_task: dict[UUID, list[PlannedBlock]] = defaultdict(list)
    for block in new:
        new_by_task[block.task_id].append(block)
    settled: Counter[UUID] = Counter()
    for existing in [*roles.fixed, *kept]:
        settled[existing.task_id] += existing.interval.minutes
    reported = Counter(item.task_id for item in result.unscheduled)
    unscheduled = {item.task_id: item for item in result.unscheduled}
    assert by_task.keys() <= todo
    assert reported.keys() <= todo
    for task in tasks:
        if task.id not in todo:
            continue
        estimate = task.estimated_minutes
        live_minutes = sum(block.interval.minutes for block in by_task.get(task.id, []))
        if task.kind is TaskKind.SIMULATION and settled[task.id]:
            # A simulation never splits: any fixed or kept block of it covers it.
            assert task.id not in reported, f"covered simulation {task.id} is reported"
            assert not new_by_task.get(task.id), f"covered simulation {task.id} got a block"
        elif task.id in reported:
            assert reported[task.id] == 1
            assert not new_by_task.get(task.id)
            if task.kind is TaskKind.SIMULATION:
                assert settled[task.id] == 0
                assert unscheduled[task.id].minutes == estimate
            else:
                assert unscheduled[task.id].minutes == max(
                    _MIN_REMAINDER, estimate - settled[task.id]
                )
        else:
            assert live_minutes >= estimate, f"task {task.id} has {live_minutes} of {estimate}"
            if new_by_task.get(task.id):
                assert live_minutes - estimate <= _MAX_OVERSHOOT

    # 8. Each task's blocks are numbered 1..n in time order.
    for own in by_task.values():
        ordered = sorted(own, key=lambda b: (b.interval.start, b.interval.end, b.part_index))
        assert [block.part_index for block in ordered] == list(range(1, len(own) + 1))
        assert all(block.part_count == len(own) for block in own)

    # 9. A new simulation is one block of its estimate; split parts are long enough.
    for task_id, own_new in new_by_task.items():
        task = tasks_by_id[task_id]
        if task.kind is TaskKind.SIMULATION:
            assert len(own_new) == 1
            assert own_new[0].interval.minutes == task.estimated_minutes
        elif len(own_new) > 1:
            assert all(block.interval.minutes >= MIN_PART_MINUTES for block in own_new)

    # 10. A task with new or kept blocks starts them after all of its prerequisite,
    # and its wait in calendar days after the prerequisite's last day (N1). A done
    # prerequisite holds the task back only by its gap, from its fixed blocks.
    prerequisites = resolve_dependencies(tasks).prerequisite
    moving: dict[UUID, list[Interval]] = defaultdict(list)
    for block in new:
        moving[block.task_id].append(block.interval)
    for existing in kept:
        moving[existing.task_id].append(existing.interval)
    for task_id, intervals in moving.items():
        task = tasks_by_id[task_id]
        first = min(intervals, key=lambda interval: interval.start)
        prerequisite = prerequisites.get(task_id)
        if prerequisite is None:
            done = tasks_by_id.get(task.depends_on) if task.depends_on is not None else None
            if done is not None and done.status is TaskStatus.DONE and task.gap_days:
                for existing in roles.fixed:
                    if existing.task_id == done.id:
                        apart = (date_of(first) - date_of(existing.interval)).days
                        assert apart >= task.gap_days, f"{task_id} is {apart} days after {done.id}"
            continue
        assert prerequisite not in reported
        wait = _wait(task, tasks_by_id[prerequisite])
        for block in by_task.get(prerequisite, []):
            assert block.interval.end <= first.start, f"{task_id} starts before {prerequisite}"
            apart = (date_of(first) - date_of(block.interval)).days
            assert apart >= wait, f"{task_id} is {apart} days after {prerequisite}, waits {wait}"

    # 11. Each new block ends by its exam's cutoff, on a day the exam may use.
    for block in new:
        exam = exams_by_id[tasks_by_id[block.task_id].exam_id]
        assert block.interval.end <= exam_cutoff(exam, profile)
        assert date_of(block.interval) <= last_study_day(exam, profile)
        assert window_date[id(block)] == date_of(block.interval)


_PLANNERS: dict[str, Callable[[ReplanScenario], PlanResult]] = {
    "replan": lambda s: replan(*s),
    "plan": lambda s: plan(*s),
    "plan_keep_valid": lambda s: plan(*s, keep_valid=True),
}


@PROPERTY_SETTINGS
@given(replan_scenarios())
@example(FINAL_C1)
@example(FINAL_C1_MIRROR)
def test_replanning_keeps_the_invariants(scenario: ReplanScenario) -> None:
    for name, planner in _PLANNERS.items():
        try:
            _check_invariants(scenario, planner(scenario))
        except AssertionError as error:
            raise AssertionError(f"{name}: {error}") from error


# Random scenarios rarely save enough for the fresh plan to win (decision 1 of S47),
# so two explicit examples take that branch: one where the fresh plan is the result,
# and one where the stable plan without its optional blocks is.
def _fresh_wins_scenario() -> ReplanScenario:
    """A new exam the day after: its 240 minutes fit only on the day an old block holds."""
    profile = make_profile()
    old_exam = Exam(id=_id(1), exam_date=dt.date(2026, 11, 5), difficulty=3)
    new_exam = Exam(id=_id(2), exam_date=dt.date(2026, 11, 3), difficulty=3)
    old = Task(id=_id(11), exam_id=old_exam.id, kind=TaskKind.LEARN, estimated_minutes=240)
    new = Task(id=_id(12), exam_id=new_exam.id, kind=TaskKind.LEARN, estimated_minutes=240)
    return ReplanScenario(
        profile=profile,
        exams=(old_exam, new_exam),
        tasks=(old, new),
        existing_blocks=(_block(101, 11, _at(11, 1, 7), 240),),
        now=_at(11, 1, 5),
    )


def _freed_scenario() -> ReplanScenario:
    """A missed core task fits on the last study day only where an optional block is."""
    exam = Exam(id=_id(1), exam_date=dt.date(2026, 11, 4), difficulty=3)  # November 1-2
    missed = Task(id=_id(11), exam_id=exam.id, kind=TaskKind.LEARN, estimated_minutes=90)
    kept = Task(id=_id(12), exam_id=exam.id, kind=TaskKind.LEARN, estimated_minutes=120)
    extra = Task(
        id=_id(13), exam_id=exam.id, kind=TaskKind.LEARN, estimated_minutes=120, optional=True
    )
    return ReplanScenario(
        profile=make_profile(),
        exams=(exam,),
        tasks=(missed, kept, extra),
        existing_blocks=(
            _block(101, 11, _at(11, 1, 7), 90, BlockStatus.MISSED),
            _block(102, 12, _at(11, 2, 7), 120),
            _block(103, 13, _at(11, 2, 9, 10), 120),
        ),
        now=_at(11, 2, 5),
    )


FRESH_WINS = _fresh_wins_scenario()
FREED = _freed_scenario()


def _core_minutes(scenario: ReplanScenario, result: PlanResult) -> int:
    """The minutes in the report of the core layer: every task but the optional ones
    that no core task waits for. An optional task that does not fit is no shortfall
    (N2); one that a core task waits for is core."""
    core = _core_tasks(scenario.tasks)
    optional = {task.id for task in scenario.tasks if task.optional and task.id not in core}
    return sum(item.minutes for item in result.unscheduled if item.task_id not in optional)


@PROPERTY_SETTINGS
@given(replan_scenarios())
@example(FRESH_WINS)
@example(FREED)
def test_replan_is_never_worse_than_a_fresh_plan(scenario: ReplanScenario) -> None:
    """Decision 1 of S47, as softened: the result leaves no more core minutes than the
    fresh plan, unless the difference is under FRESH_MIN_GAIN_MINUTES or under
    FRESH_MIN_GAIN_PERCENT of the result's own; and never more than the stable plan.
    A FRESH_MIN_GAIN_PER_MOVE other than 0 must be added to this property."""
    result = _core_minutes(scenario, replan(*scenario))
    fresh = _core_minutes(scenario, plan(*scenario))
    assert (
        result <= fresh
        or result - fresh < FRESH_MIN_GAIN_MINUTES
        or 100 * (result - fresh) < FRESH_MIN_GAIN_PERCENT * result
    )
    assert result <= _core_minutes(scenario, plan(*scenario, keep_valid=True))


@settings(PROPERTY_SETTINGS, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(scenario=replan_scenarios())
@example(scenario=FRESH_WINS)
@example(scenario=FREED)
def test_without_a_threshold_replan_is_never_worse_than_a_fresh_plan(
    scenario: ReplanScenario, monkeypatch: pytest.MonkeyPatch
) -> None:
    """With the thresholds at (0, 1), the rule before decision 1: any saving wins."""
    monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_PERCENT", 0)
    monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_MINUTES", 1)
    result = replan(*scenario)
    assert _core_minutes(scenario, result) <= _core_minutes(scenario, plan(*scenario))


def _applied(scenario: ReplanScenario, result: PlanResult, generation: str) -> ReplanScenario:
    """The scenario with the result stored: fixed and history blocks as they were,
    the kept candidates, and the new blocks as planned and not pinned."""
    roles = _roles(scenario)
    placed = {block.block_id for block in result.blocks if block.block_id is not None}
    stays = [
        block
        for block in scenario.existing_blocks
        if block_role(block, roles.start) is not BlockRole.CANDIDATE or block.id in placed
    ]
    new = [
        ExistingBlock(
            id=_new_id(block, generation),
            task_id=block.task_id,
            interval=block.interval,
            status=BlockStatus.PLANNED,
            pinned=False,
        )
        for block in result.blocks
        if block.block_id is None
    ]
    return scenario._replace(existing_blocks=(*stays, *new))


@PROPERTY_SETTINGS
@given(replan_scenarios())
@example(FINDING_2)
@example(FINDING_4)
@example(FINAL_C1)
@example(FINAL_C1_MIRROR)
def test_replanning_twice_moves_nothing(scenario: ReplanScenario) -> None:
    first = replan(*scenario)
    second = replan(*_applied(scenario, first, "replanned"))
    assert second.removed == ()
    assert _unscheduled_minutes(second) <= _unscheduled_minutes(first)


def _report(result: PlanResult) -> list[tuple[UUID, int, str]]:
    """The report as N4 compares it: each task with its minutes and its reason code."""
    return sorted((item.task_id, item.minutes, item.reason.value) for item in result.unscheduled)


def _settles(scenario: ReplanScenario, first: PlanResult, generation: str) -> None:
    """N4: a replan of the stored result, at the same now and with nothing changed,
    adds no block, removes none and gives the same report (reason codes included)."""
    second = replan(*_applied(scenario, first, generation))
    assert second.removed == ()
    assert all(block.block_id is not None for block in second.blocks)
    assert _report(second) == _report(first)


@PROPERTY_SETTINGS
@given(replan_scenarios())
@example(FINDING_2)
@example(FINDING_4)
@example(FINAL_C1)
@example(FINAL_C1_MIRROR)
@example(EVAL_49)
@example(EVAL_54)
@example(EVAL_197)
def test_a_replan_right_after_a_plan_changes_nothing(scenario: ReplanScenario) -> None:
    """N4 (S47 Task 8): plan() settles, so a replan right after it has nothing to do.
    With optional work too: the replan releases no optional block (test 7)."""
    _settles(scenario, plan(*scenario), "planned")


@PROPERTY_SETTINGS
@given(replan_scenarios())
@example(FINDING_2)
@example(FINDING_4)
@example(FINAL_C1)
@example(FINAL_C1_MIRROR)
@example(EVAL_49)
@example(EVAL_54)
@example(EVAL_197)
def test_a_replan_right_after_a_replan_changes_nothing(scenario: ReplanScenario) -> None:
    """N4 after a replan: stronger than test_replanning_twice_moves_nothing, which asks
    only for no more minutes in the report."""
    _settles(scenario, replan(*scenario), "replanned")


def test_a_replan_right_after_a_rounds_yield_changes_nothing() -> None:
    """Task 19, test 6: N4 on the board where plan() takes the rounds' yield."""
    profile, exams, tasks, now = rounds_yield_board()
    scenario = ReplanScenario(
        profile=profile, exams=tuple(exams), tasks=tuple(tasks), existing_blocks=(), now=now
    )
    first = plan(*scenario)
    assert first.fallback is FillFallback.ROUNDS_YIELD
    _settles(scenario, first, "planned")
    _settles(scenario, replan(*scenario), "replanned")


@PROPERTY_SETTINGS
@given(replan_scenarios())
def test_the_rounds_yield_leaves_a_spread_plan_as_it_was(scenario: ReplanScenario) -> None:
    """Task 19, test 4, as far as a property can show it: where plan() or replan()
    returns fallback None, it returns the same with the yield's branch in plan()
    switched off (_has_round_work patched to False). So the yield is never taken, and
    never changes a result, where the guard keeps the spread. It does not compare with
    the code before Task 19: that the default assignment (rounds_yield off) offers what
    it did is test_without_the_yield_the_assignment_offers_what_it_did (test_phases.py),
    and the unchanged older tests and the plan_eval runs back it up."""
    planned = plan(*scenario)
    replanned = replan(*scenario)
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(_PLAN_MODULE, "_has_round_work", lambda *_: False)
        if planned.fallback is None:
            assert plan(*scenario) == planned
        if replanned.fallback is None:
            assert replan(*scenario) == replanned


def _optional_simulation_before_final_review() -> ReplanScenario:
    """Hypothesis, shrunk: one exam on 2.11, one evening window, a budget of 210.

    The core stage leaves 31.10 with free windows of 30 and 65 minutes: with the window
    reserve, no item of 30 goes in, so the custom T11 and the final review T16 are
    reported. The optional stage puts the optional simulation T14 (30) in the window of
    30, which leaves the count of windows with its reserve, and T11 then goes in the
    other one. Once T11's block stands, the window of 65 is too small to count, and the
    window of 30 holds T16 when T14 is released: the release a replan makes."""
    exam = Exam(id=_id(1), exam_date=dt.date(2026, 11, 2), difficulty=1)

    def task(number: int, kind: TaskKind, minutes: int, *, optional: bool = False) -> Task:
        return Task(
            id=_id(number),
            exam_id=exam.id,
            kind=kind,
            estimated_minutes=minutes,
            focus=1,
            optional=optional,
        )

    return ReplanScenario(
        profile=Profile(
            timezone=ZoneInfo("UTC"),
            wake_time=dt.time(14, 45),
            sleep_time=dt.time(7, 45),
            daily_study_minutes=210,
            study_windows=frozenset({StudyWindow.EVENING}),
            rest_days_before_exam=0,
            study_start_delay=dt.timedelta(minutes=90),
        ),
        exams=(exam,),
        tasks=(
            task(10, TaskKind.LEARN, 30),
            task(11, TaskKind.CUSTOM, 30),
            task(12, TaskKind.LEARN, 30),
            task(13, TaskKind.SIMULATION_REVIEW, 45),
            task(14, TaskKind.SIMULATION, 30, optional=True),
            task(15, TaskKind.LEARN, 60),
            task(16, TaskKind.FINAL_REVIEW, 30),
            task(17, TaskKind.SIMULATION, 120),
        ),
        existing_blocks=(
            ExistingBlock(
                id=_id(100),
                task_id=_id(10),
                interval=Interval(
                    dt.datetime(2026, 10, 31, 18, 35, tzinfo=dt.UTC),
                    dt.datetime(2026, 10, 31, 19, 5, tzinfo=dt.UTC),
                ),
                status=BlockStatus.DONE,
                pinned=False,
            ),
        ),
        now=dt.datetime(2026, 10, 31, 13, 16, tzinfo=dt.UTC),
    )


OPTIONAL_SIMULATION_BEFORE_FINAL_REVIEW = _optional_simulation_before_final_review()


def test_a_plan_that_an_optional_simulation_helped_settles() -> None:
    """N4 when an optional block lets core work in (the capacity rule is not monotonic:
    the simulation takes the small window, and its reserve goes with it): plan() ends with
    the release that a replan of its result would make, so that replan changes nothing."""
    scenario = OPTIONAL_SIMULATION_BEFORE_FINAL_REVIEW
    planned = plan(*scenario)
    _settles(scenario, planned, "planned")
    assert [block.interval.start for block in planned.blocks if block.task_id == _id(16)] == [
        dt.datetime(2026, 10, 31, 17, 55, tzinfo=dt.UTC)
    ]
    assert [item.task_id for item in planned.unscheduled] == [_id(14)]


@PROPERTY_SETTINGS
@given(replan_scenarios())
def test_valid_blocks_are_candidates(scenario: ReplanScenario) -> None:
    candidates = {block.id: block for block in _roles(scenario).candidates}
    valid = valid_blocks(*scenario)
    assert all(candidates.get(block.id) == block for block in valid)
    keys = [(block.interval.start, block.id) for block in valid]
    assert keys == sorted(keys)
    assert len({block.id for block in valid}) == len(valid)


@PROPERTY_SETTINGS
@given(replan_scenarios(), st.data())
def test_placing_one_task_touches_nothing_else(
    scenario: ReplanScenario, data: st.DataObject
) -> None:
    profile, exams, tasks, _, now = scenario
    todo = [task for task in tasks if task.status is TaskStatus.TODO]
    if not todo:
        return
    task = data.draw(st.sampled_from(todo))
    result = place_task(profile, exams, tasks, scenario.existing_blocks, task.id, now)
    roles = _roles(scenario)
    start = roles.start
    tasks_by_id = {t.id: t for t in tasks}

    if result.unscheduled:
        assert result.blocks == ()
        assert result.removed == ()
        assert [item.task_id for item in result.unscheduled] == [task.id]
        return

    # Every live block (fixed or candidate) stays; the task's own ones come back.
    live = [*roles.fixed, *roles.candidates]
    assert result.removed == ()
    assert all(block.task_id == task.id for block in result.blocks)
    placed = {block.block_id: block for block in result.blocks if block.block_id is not None}
    for existing in live:
        if existing.task_id == task.id:
            assert existing.id in placed
            assert placed[existing.id].interval == existing.interval
    assert placed.keys() <= {block.id for block in live if block.task_id == task.id}
    new = sorted(
        (block for block in result.blocks if block.block_id is None),
        key=lambda block: block.interval.start,
    )
    if not new:
        return

    def date_of(interval: Interval) -> dt.date:
        return study_date(profile, interval.start)

    def is_simulation(task_id: UUID) -> bool:
        other = tasks_by_id.get(task_id)
        return other is not None and other.kind is TaskKind.SIMULATION

    # 3. In one window of what every live block leaves, a break from each.
    state = fixed_state(profile, tasks, live, start)
    days = study_days(profile, exams, now, state.busy)
    standing = [block.interval for block in live if block.interval.end > start]
    for block in new:
        assert _window_date(block.interval, days) == date_of(block.interval)
        assert all(_apart(block.interval, other) for other in standing)
        assert _free(profile, block.interval), f"{block.interval} overlaps busy time"
    # 5. Within the budget of each day it uses, with every live block.
    day_minutes: Counter[dt.date] = Counter()
    for interval in [*(b.interval for b in live), *(b.interval for b in new)]:
        day_minutes[date_of(interval)] += interval.minutes
    for block in new:
        assert day_minutes[date_of(block.interval)] <= profile.daily_study_minutes
    # 6. A new simulation goes on a day that holds no other live simulation.
    if task.kind is TaskKind.SIMULATION:
        simulation_days = {date_of(b.interval) for b in live if is_simulation(b.task_id)}
        assert all(date_of(block.interval) not in simulation_days for block in new)
    # 9. A simulation is one block of its estimate; split parts are long enough.
    if task.kind is TaskKind.SIMULATION:
        assert len(new) == 1
        assert new[0].interval.minutes == task.estimated_minutes
    elif len(new) > 1:
        assert all(block.interval.minutes >= MIN_PART_MINUTES for block in new)
    # 11. Before the exam's cutoff, on a day the exam may use.
    exam = next(e for e in exams if e.id == task.exam_id)
    assert all(block.interval.end <= exam_cutoff(exam, profile) for block in new)
    assert all(date_of(block.interval) <= last_study_day(exam, profile) for block in new)
    # The prerequisite's live blocks all end before the first new block, and the new
    # blocks all end before the first live block of a task that waits for this one.
    # They also keep the task's wait after its prerequisite's last day (N1), and its
    # gap after a done prerequisite's fixed blocks (its candidates leave at the next
    # replan, as in rule 10 of _check_invariants).
    prerequisites = resolve_dependencies(tasks).prerequisite
    prerequisite = prerequisites.get(task.id)
    first = new[0].interval
    if prerequisite is not None:
        wait = _wait(task, tasks_by_id[prerequisite])
        for existing in live:
            if existing.task_id == prerequisite:
                assert existing.interval.end <= first.start
                assert (date_of(first) - date_of(existing.interval)).days >= wait
    done = tasks_by_id.get(task.depends_on) if task.depends_on is not None else None
    if done is not None and done.status is TaskStatus.DONE and task.gap_days:
        for existing in roles.fixed:
            if existing.task_id == done.id:
                assert (date_of(first) - date_of(existing.interval)).days >= task.gap_days
    last_end = max(block.interval.end for block in new)
    for existing in live:
        if prerequisites.get(existing.task_id) == task.id:
            assert last_end <= existing.interval.start


def _numbered(blocks: Iterable[ExistingBlock]) -> list[SnapshotBlock]:
    """The blocks as a snapshot holds them, each task's numbered 1..n in time order."""
    by_task: dict[UUID, list[ExistingBlock]] = defaultdict(list)
    for block in sorted(blocks, key=lambda b: (b.interval.start, b.interval.end, b.id)):
        by_task[block.task_id].append(block)
    return [
        SnapshotBlock(
            id=block.id,
            task_id=block.task_id,
            interval=block.interval,
            part_index=index,
            part_count=len(own),
            pinned=block.pinned,
            status=block.status,
        )
        for own in by_task.values()
        for index, block in enumerate(own, start=1)
    ]


def _open(blocks: Iterable[SnapshotBlock], start: dt.datetime) -> set[SnapshotBlock]:
    return {b for b in blocks if b.status is BlockStatus.PLANNED and b.interval.start >= start}


_TAKES_TIME = (BlockStatus.PLANNED, BlockStatus.DONE)


def _as_in_the_database(scenario: ReplanScenario) -> ReplanScenario:
    """The scenario's board as the database could hold it: its exclusion constraint
    forbids two planned or done blocks that overlap. The blocks are walked in the
    scenario's input order; a planned or done block that overlaps a planned or done
    block already kept is left out. Missed and skipped blocks always stay."""
    kept: list[ExistingBlock] = []
    for block in scenario.existing_blocks:
        if block.status in _TAKES_TIME and any(
            other.status in _TAKES_TIME and _overlaps(block.interval, other.interval)
            for other in kept
        ):
            continue
        kept.append(block)
    return scenario._replace(existing_blocks=tuple(kept))


@PROPERTY_SETTINGS
@given(replan_scenarios())
@example(FINDING_3)
def test_undo_returns_the_plan_before_the_change(scenario: ReplanScenario) -> None:
    board = _as_in_the_database(scenario)
    now = board.now
    start = start_minute(now)
    before = _numbered(board.existing_blocks)
    saved = parse_snapshot(json.loads(json.dumps(snapshot(before, now))))

    result = replan(*board)
    numbering = {block.block_id: block for block in result.blocks if block.block_id is not None}
    after: list[SnapshotBlock] = []
    for block in before:
        if block.id in result.removed:
            continue
        stored = numbering.get(block.id)
        if stored is not None:
            block = replace(block, part_index=stored.part_index, part_count=stored.part_count)
        after.append(block)
    after.extend(
        SnapshotBlock(
            id=_new_id(block, "replanned"),
            task_id=block.task_id,
            interval=block.interval,
            part_index=block.part_index,
            part_count=block.part_count,
            pinned=False,
            status=BlockStatus.PLANNED,
        )
        for block in result.blocks
        if block.block_id is None
    )

    undone = undo(saved, after, now)
    deleted = set(undone.delete)
    back = [block for block in after if block.id not in deleted] + list(undone.restore)

    assert _open(back, start) == _open(before, start)
    others = [block for block in after if block not in _open(after, start)]
    assert all(block in back for block in others)
    assert all(block.interval.start < start for block in undone.dropped)


@PROPERTY_SETTINGS
@given(replan_scenarios())
def test_same_scenario_same_output(scenario: ReplanScenario) -> None:
    assert replan(*scenario) == replan(*scenario)
