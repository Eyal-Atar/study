"""The planner's entry point: assign days, pack them into blocks, report shortfalls."""

import datetime as dt
from collections import defaultdict
from collections.abc import Collection, Mapping, Sequence
from dataclasses import replace
from typing import Final
from uuid import UUID, uuid5

from app.domain.planner.assign import assign_days
from app.domain.planner.availability import start_minute, study_date
from app.domain.planner.dependencies import optional_layer, resolve_dependencies
from app.domain.planner.fixed import BlockRole, FixedState, block_role, check_blocks, fixed_state
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    BlockStatus,
    DayAssignment,
    Exam,
    ExamShortfall,
    ExistingBlock,
    PlannedBlock,
    PlanResult,
    Profile,
    Task,
    TaskStatus,
    UnscheduledReason,
)
from app.domain.planner.pack import pack_day
from app.domain.planner.stability import valid_blocks

# Suggested daily budgets go up in steps of half an hour.
_BUDGET_STEP: Final = 30
# The largest daily budget: the limit of Profile and of the database.
_MAX_DAILY_MINUTES: Final = 960
# When replan takes the fresh plan over the plan it has (decision 1 of S47): only when
# the fresh plan saves at least this many core minutes of that plan's report, and at
# least this percent of them. (0, 1) is the rule before S47: any saving wins.
FRESH_MIN_GAIN_PERCENT: Final = 50
FRESH_MIN_GAIN_MINUTES: Final = 60
# The namespace of the ids _board_with derives for new blocks.
_BOARD_NAMESPACE: Final = UUID("5ab1e4a7-0f4e-4c47-9d3b-2c1a7e6b0d47")


def plan(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    *,
    keep_valid: bool = False,
    keep_optional: bool = True,
) -> PlanResult:
    """Plan timed blocks for every todo task, and report what did not fit.

    Fixed blocks (done, pinned or running) stay where they are and come back in
    the blocks; only what they leave of each task is planned anew. Candidate
    blocks (planned for later, not pinned) are all removed and planned again;
    with keep_valid, the valid ones (see `valid_blocks`) stay as if they were
    fixed, and only the others are removed; without keep_optional, the valid
    ones of the optional layer (see `optional_layer`) are removed too, so core
    work may take their place. Blocks in the past do nothing.

    A split task skips the days that hold one of the blocks that stay (one bite
    a day, see `assign_days`), unless that leaves more minutes unscheduled.
    """
    check_blocks(existing_blocks)
    start = start_minute(now)
    roles = [(block, block_role(block, start)) for block in existing_blocks]
    # The layer of the input tasks, once for every assignment: what the fixed blocks
    # leave of the tasks could make an optional prerequisite of a covered task look
    # optional.
    layer = optional_layer(tasks)
    stays: set[UUID] = set()  # only tested for membership
    if keep_valid:
        released = frozenset() if keep_optional else layer
        stays = {
            block.id
            for block in valid_blocks(profile, exams, tasks, existing_blocks, now)
            if block.task_id not in released
        }
    fixed = [block for block, role in roles if role is BlockRole.FIXED or block.id in stays]
    state = fixed_state(profile, tasks, fixed, start)
    held = _held(profile, tasks, fixed)
    assignment = _assign(profile, exams, state, now, held, layer)
    placed = pack_assignment(state.tasks, assignment)
    return PlanResult(
        blocks=number_parts(tasks, fixed, placed),
        removed=tuple(
            block.id
            for block, role in roles
            if role is BlockRole.CANDIDATE and block.id not in stays
        ),
        unscheduled=assignment.unscheduled,
        warnings=assignment.warnings,
        shortfalls=_shortfalls(profile, exams, state, now, assignment, held, layer),
        fallback=assignment.fallback,
    )


def replan(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
) -> PlanResult:
    """The plan that keeps valid blocks in place (step 17 of S47).

    1. The stable plan: plan with keep_valid.
    2. While core work is in the report and the board with the plan has a candidate
       block of the optional layer, those blocks make room: the plan of that board
       with keep_valid and without keep_optional is taken when it reports strictly
       fewer core minutes. No threshold: an optional block goes before a core task
       is reported (see `_release_optional`).
    3. If core work is still in the report, the fresh plan replaces the plan only
       when it saves enough (see `_fresh_wins`), and then step 2 runs on it.

    The release works on the board with the plan so far, so its last check is the
    one a replan of the result makes again; the fresh plan does not depend on the
    candidate blocks, so it is the same in that replan too.
    """
    layer = optional_layer(tasks)
    chosen = _release_optional(
        profile,
        exams,
        tasks,
        existing_blocks,
        now,
        plan(profile, exams, tasks, existing_blocks, now, keep_valid=True),
        layer,
    )
    chosen_core = _core_minutes(chosen, layer)
    if chosen_core:
        fresh = plan(profile, exams, tasks, existing_blocks, now)
        if _fresh_wins(chosen_core, _core_minutes(fresh, layer)):
            chosen = _release_optional(profile, exams, tasks, existing_blocks, now, fresh, layer)
    return chosen


def _release_optional(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    chosen: PlanResult,
    layer: Collection[UUID],
) -> PlanResult:
    """Step 17.2: the optional layer's candidate blocks make room for the core work
    that chosen reports, as long as that reports strictly fewer core minutes.

    Each round plans the board with chosen (`_board_with`) with keep_valid and
    without keep_optional, and the result is told in terms of existing_blocks: the
    removed blocks add up, and a block that is not in existing_blocks is new. Core
    minutes go down in every round, so this ends.
    """
    original = {block.id for block in existing_blocks}
    start = start_minute(now)
    while (core := _core_minutes(chosen, layer)) > 0:
        board = _board_with(existing_blocks, chosen)
        if not any(
            block.task_id in layer and block_role(block, start) is BlockRole.CANDIDATE
            for block in board
        ):
            break
        again = plan(profile, exams, tasks, board, now, keep_valid=True, keep_optional=False)
        if _core_minutes(again, layer) >= core:
            break
        removed = {*chosen.removed, *again.removed}
        chosen = replace(
            again,
            blocks=tuple(
                block
                if block.block_id is None or block.block_id in original
                else replace(block, block_id=None)
                for block in again.blocks
            ),
            removed=tuple(block.id for block in existing_blocks if block.id in removed),
        )
    return chosen


def _board_with(
    existing_blocks: Sequence[ExistingBlock], result: PlanResult
) -> list[ExistingBlock]:
    """The board with the result: the existing blocks less the removed ones, and the
    result's new blocks as candidates (planned, not pinned). A new block gets an id
    derived from its task and start, so the same result gives the same board; one
    that is already taken (a history block of the task at the same start, say) is
    derived again with a counter."""
    removed = set(result.removed)
    board = [block for block in existing_blocks if block.id not in removed]
    taken = {block.id for block in existing_blocks}
    for block in result.blocks:
        if block.block_id is not None:
            continue
        key = f"{block.task_id}:{block.interval.start.isoformat()}"
        block_id = uuid5(_BOARD_NAMESPACE, key)
        count = 0
        while block_id in taken:
            count += 1
            block_id = uuid5(_BOARD_NAMESPACE, f"{key}:{count}")
        taken.add(block_id)
        board.append(
            ExistingBlock(
                id=block_id,
                task_id=block.task_id,
                interval=block.interval,
                status=BlockStatus.PLANNED,
                pinned=False,
            )
        )
    return board


def _fresh_wins(chosen_core: int, fresh_core: int) -> bool:
    """Whether the fresh plan saves enough core minutes to replace the chosen plan: at
    least FRESH_MIN_GAIN_MINUTES and FRESH_MIN_GAIN_PERCENT of the chosen plan's. A
    repack that saves a few tens of minutes would move the whole board."""
    gain = chosen_core - fresh_core
    return gain >= FRESH_MIN_GAIN_MINUTES and 100 * gain >= FRESH_MIN_GAIN_PERCENT * chosen_core


def _core_minutes(result: PlanResult, layer: Collection[UUID]) -> int:
    """The minutes in the report of the core layer: every task but the optional layer."""
    return sum(item.minutes for item in result.unscheduled if item.task_id not in layer)


def _held(
    profile: Profile, tasks: Sequence[Task], fixed: Sequence[ExistingBlock]
) -> dict[UUID, frozenset[dt.date]]:
    """Split task -> the study days of its blocks that stay, which it then skips."""
    split = {task.id for task in tasks if task.bite_minutes is not None}
    days: dict[UUID, set[dt.date]] = defaultdict(set)
    for block in fixed:
        if block.task_id in split:
            days[block.task_id].add(study_date(profile, block.interval.start))
    return {task_id: frozenset(dates) for task_id, dates in days.items()}


def _assign(
    profile: Profile,
    exams: Sequence[Exam],
    state: FixedState,
    now: dt.datetime,
    held: Mapping[UUID, frozenset[dt.date]],
    layer: Collection[UUID],
) -> DayAssignment:
    """Assign what the fixed blocks leave, around them, with the optional layer of
    the input tasks, and with spread: a whole plan spreads the work over the exam's
    days, and when time is short the least important core work is what falls.

    The split tasks skip their held days. When that leaves anything unscheduled
    (the held days may have pushed another task out), the whole assignment runs
    again without held. When a split task is still unscheduled, it runs once more
    with those tasks' bites ignored. Each rerun wins only with fewer unscheduled
    minutes (the earlier run on a tie): a split may cost a bite its own day or its
    size, never a task its place (review of S44). A board without a split task
    runs once, as before.
    """

    def run(
        held_days: Mapping[UUID, frozenset[dt.date]] | None,
        tasks: Sequence[Task] = state.tasks,
    ) -> DayAssignment:
        return assign_days(
            profile,
            exams,
            tasks,
            now,
            state.busy,
            used=state.used,
            simulation_days=state.simulation_days,
            after=state.after,
            held=held_days,
            optional_layer=layer,
            spread=True,
        )

    best = run(held)
    if held and best.unscheduled:
        free = run(None)
        if _minutes(free) < _minutes(best):
            best = free
    bitten = {task.id for task in state.tasks if task.bite_minutes is not None}
    stuck = {item.task_id for item in best.unscheduled if item.task_id in bitten}
    if stuck:
        whole = run(
            None,
            tuple(replace(t, bite_minutes=None) if t.id in stuck else t for t in state.tasks),
        )
        if _minutes(whole) < _minutes(best):
            best = whole
    return best


def _minutes(assignment: DayAssignment) -> int:
    return sum(item.minutes for item in assignment.unscheduled)


def pack_assignment(
    tasks: Sequence[Task], assignment: DayAssignment
) -> list[tuple[UUID, Interval]]:
    """The assigned days packed into timed intervals, as (task_id, interval) in day order.

    tasks are the tasks that were assigned (what the fixed blocks leave of them).
    """
    tasks_by_id = {task.id: task for task in tasks}
    prerequisite = resolve_dependencies(tasks).prerequisite
    return [
        (task_id, interval)
        for day_plan in assignment.days
        if day_plan.items
        for task_id, interval in pack_day(day_plan.day, day_plan.items, tasks_by_id, prerequisite)
    ]


def number_parts(
    tasks: Sequence[Task],
    fixed: Sequence[ExistingBlock],
    placed: Sequence[tuple[UUID, Interval]],
) -> tuple[PlannedBlock, ...]:
    """The fixed blocks of the todo tasks and the new blocks, by (start, end); each
    task's blocks are numbered 1..n in that order. A fixed block keeps its id and its
    pinned flag; a new block is not pinned."""
    todo = {task.id for task in tasks if task.status is TaskStatus.TODO}
    entries: list[tuple[UUID, Interval, UUID | None, bool]] = [
        (block.task_id, block.interval, block.id, block.pinned)
        for block in fixed
        if block.task_id in todo
    ]
    entries.extend((task_id, interval, None, False) for task_id, interval in placed)
    # sorted() is stable, so equal intervals keep the order above.
    ordered = sorted(entries, key=lambda entry: (entry[1].start, entry[1].end))
    counts: dict[UUID, int] = defaultdict(int)
    for task_id, _, _, _ in ordered:
        counts[task_id] += 1
    seen: dict[UUID, int] = defaultdict(int)
    blocks: list[PlannedBlock] = []
    for task_id, interval, block_id, pinned in ordered:
        seen[task_id] += 1
        blocks.append(
            PlannedBlock(
                task_id=task_id,
                interval=interval,
                part_index=seen[task_id],
                part_count=counts[task_id],
                block_id=block_id,
                pinned=pinned,
            )
        )
    return tuple(blocks)


def _stuck_on_cycle(tasks: Sequence[Task]) -> frozenset[UUID]:
    """Tasks on a dependency cycle, or waiting (through any chain) on one: time cannot fix them."""
    dependencies = resolve_dependencies(tasks)
    stuck: set[UUID] = set()
    for task in tasks:
        node: UUID | None = task.id
        seen: set[UUID] = set()
        while node is not None and node not in seen:
            if node in dependencies.in_cycle:
                stuck.add(task.id)
                break
            seen.add(node)
            node = dependencies.prerequisite.get(node)
    return frozenset(stuck)


def _missing_minutes(
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    assignment: DayAssignment,
    stuck: frozenset[UUID],
    layer: Collection[UUID],
) -> dict[UUID, int]:
    """Exam -> minutes left unscheduled, tasks stuck on a cycle and the optional layer
    excepted: optional work that does not fit is no shortfall, but an optional task
    that a core task waits for is."""
    exam_of = {task.id: task.exam_id for task in tasks}
    missing = dict.fromkeys((exam.id for exam in exams), 0)
    for item in assignment.unscheduled:
        if item.task_id not in stuck and item.task_id not in layer:
            missing[exam_of[item.task_id]] += item.minutes
    return missing


def _shortfalls(
    profile: Profile,
    exams: Sequence[Exam],
    state: FixedState,
    now: dt.datetime,
    assignment: DayAssignment,
    held: Mapping[UUID, frozenset[dt.date]],
    layer: Collection[UUID],
) -> tuple[ExamShortfall, ...]:
    """Per exam with missing minutes: the smallest larger daily budget that fits them.

    The trial runs plan the same remaining tasks around the same fixed blocks.
    """
    tasks = state.tasks
    stuck = _stuck_on_cycle(tasks)
    missing = _missing_minutes(exams, tasks, assignment, stuck, layer)
    short = [exam.id for exam in exams if missing[exam.id] > 0]
    # Study days do not depend on the budget, so no budget fixes an exam that has none.
    hopeless = {
        item.task_id
        for item in assignment.unscheduled
        if item.reason is UnscheduledReason.NO_STUDY_DAYS and item.task_id not in stuck
    }
    exam_of = {task.id: task.exam_id for task in tasks}
    hopeless_exams = {exam_of[task_id] for task_id in hopeless}
    sweep = [id_ for id_ in short if id_ not in hopeless_exams]
    fixed: dict[UUID, int] = {}
    first = _BUDGET_STEP * (profile.daily_study_minutes // _BUDGET_STEP + 1)
    for budget in range(first, _MAX_DAILY_MINUTES + 1, _BUDGET_STEP):
        if len(fixed) == len(sweep):
            break
        trial = _assign(
            replace(profile, daily_study_minutes=budget), exams, state, now, held, layer
        )
        still = _missing_minutes(exams, tasks, trial, stuck, layer)
        fixed.update({id_: budget for id_ in sweep if id_ not in fixed and still[id_] == 0})
    return tuple(
        ExamShortfall(exam_id=id_, minutes=missing[id_], daily_minutes=fixed.get(id_))
        for id_ in short
    )
