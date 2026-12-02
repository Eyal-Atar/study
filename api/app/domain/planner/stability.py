"""Which candidate blocks stay where they are when the plan is made again.

A future block that is still valid stays; only what must move moves. A block is
"live" when it is fixed or a candidate that stays. Three passes, each of which
only drops candidates:

1. Each candidate by itself: its task and exam are still there, it lies in one
   open window of a study day of its exam, and it does not overlap a fixed block.
2. In time order: it overlaps no candidate kept before it, and it keeps its
   task within its estimate, its day within the budget and its day to one
   simulation.
3. In dependency order: a dependent keeps its candidates only after a complete
   prerequisite, and its wait in calendar days after the prerequisite's last
   live block (wait_days), or its gap after a done prerequisite's last fixed
   block; and no task is left with a remainder too short to plan.

Validity is legal, not comfortable: the 10-minute break around a fixed block is
not required of a block that is already there.
"""

import datetime as dt
from bisect import bisect_left
from collections.abc import Callable, Mapping, Sequence
from uuid import UUID

from app.domain.planner.availability import (
    StudyCalendar,
    date_finder,
    last_study_day,
    open_windows,
    start_minute,
)
from app.domain.planner.capacity import MIN_PART_MINUTES
from app.domain.planner.dependencies import Dependencies, resolve_dependencies, wait_days
from app.domain.planner.fixed import (
    MIN_REMAINDER_MINUTES,
    BlockRole,
    FixedState,
    after_done,
    block_role,
    check_blocks,
    fixed_state,
)
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    Exam,
    ExistingBlock,
    Profile,
    Task,
    TaskKind,
    TaskStatus,
)


def is_complete(task: Task, live_minutes: int, *, has_live_block: bool) -> bool:
    """Whether a task's live blocks cover it: all its minutes, or any block of a simulation."""
    if task.kind is TaskKind.SIMULATION and has_live_block:
        return True
    return live_minutes >= task.estimated_minutes


def valid_blocks(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    *,
    calendar: StudyCalendar | None = None,
) -> tuple[ExistingBlock, ...]:
    """The candidate blocks that stay where they are, by (interval.start, id).

    Raises PlannerInputError for an item that is not an ExistingBlock or a duplicate id.
    calendar only saves work (see `StudyCalendar`).
    """
    if calendar is not None and not calendar.serves(profile, exams, now):
        calendar = None
    date_of = date_finder(profile, calendar)
    check_blocks(existing_blocks)
    start = start_minute(now)
    roles = [(block, block_role(block, start)) for block in existing_blocks]
    fixed = [block for block, role in roles if role is BlockRole.FIXED]
    candidates = sorted(
        (block for block, role in roles if role is BlockRole.CANDIDATE),
        key=lambda block: (block.interval.start, block.id),
    )
    state = fixed_state(profile, tasks, fixed, start, calendar=calendar)
    # Cycles are found among what the fixed blocks leave, as plan finds them: a
    # covered member no longer holds the other members of its cycle back.
    in_cycle = resolve_dependencies(state.tasks).in_cycle
    windows = open_windows(profile, exams, now) if calendar is None else calendar.open_windows()
    alone = _valid_alone(profile, exams, tasks, fixed, candidates, windows, in_cycle, date_of)
    in_time = _valid_in_time(profile, tasks, fixed, alone, state, date_of)
    return _valid_in_order(
        tasks,
        fixed,
        in_time,
        resolve_dependencies(tasks),
        after_done(tasks, state),
        date_of,
    )


def _overlap_test(intervals: Sequence[Interval]) -> Callable[[Interval], bool]:
    """Whether an interval overlaps any of these (a.start < b.end and b.start < a.end),
    by bisection (S47 Task 20).

    By start, with the latest end so far: the intervals that start before one ends are
    a prefix, and one of them overlaps it exactly when the latest end of that prefix is
    after its start."""
    ordered = sorted(intervals, key=lambda interval: interval.start)
    starts = [interval.start for interval in ordered]
    latest: list[dt.datetime] = []
    for interval in ordered:
        latest.append(interval.end if not latest else max(latest[-1], interval.end))

    def overlaps(interval: Interval) -> bool:
        count = bisect_left(starts, interval.end)
        return count > 0 and latest[count - 1] > interval.start

    return overlaps


def _valid_alone(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    fixed: Sequence[ExistingBlock],
    candidates: Sequence[ExistingBlock],
    windows: Mapping[dt.date, tuple[Interval, ...]],
    in_cycle: frozenset[UUID],
    date_of: Callable[[dt.datetime], dt.date],
) -> list[ExistingBlock]:
    """Pass 1: the candidates that are valid each by itself, in the given order (windows:
    `open_windows`)."""
    tasks_by_id = {task.id: task for task in tasks}
    exams_by_id = {exam.id: exam for exam in exams}
    with_fixed = {block.task_id for block in fixed}
    overlaps_fixed = _overlap_test([block.interval for block in fixed])
    kept: list[ExistingBlock] = []
    for block in candidates:
        task = tasks_by_id.get(block.task_id)
        if task is None or task.status is not TaskStatus.TODO:
            continue
        if task.id in in_cycle:
            continue
        exam = exams_by_id.get(task.exam_id)
        if exam is None:
            continue
        interval = block.interval
        day = date_of(interval.start)
        if day > last_study_day(exam, profile):
            continue
        if not any(
            window.start <= interval.start and interval.end <= window.end
            for window in windows.get(day, ())
        ):
            continue
        if overlaps_fixed(interval):
            continue
        if task.kind is TaskKind.SIMULATION and (
            task.id in with_fixed or interval.minutes != task.estimated_minutes
        ):
            continue
        kept.append(block)
    return kept


def _valid_in_time(
    profile: Profile,
    tasks: Sequence[Task],
    fixed: Sequence[ExistingBlock],
    candidates: Sequence[ExistingBlock],
    state: FixedState,
    date_of: Callable[[dt.datetime], dt.date],
) -> list[ExistingBlock]:
    """Pass 2: in (start, id) order, the candidates that still fit next to those kept
    (state: what the fixed blocks leave)."""
    tasks_by_id = {task.id: task for task in tasks}
    task_minutes: dict[UUID, int] = {}
    for block in fixed:
        task_minutes[block.task_id] = task_minutes.get(block.task_id, 0) + block.interval.minutes
    caps = {task.id: _cap(task, task_minutes.get(task.id, 0)) for task in tasks}
    day_minutes = dict(state.used)
    simulation_days = set(state.simulation_days)  # only tested for membership
    kept: list[ExistingBlock] = []
    # The latest end of the kept candidates. They come in start order, so each one kept
    # starts at or before this candidate, and it overlaps one of them exactly when it
    # starts before one ends: before the latest end (S47 Task 20: the same test as
    # overlapping any kept block, without the scan). That also needs every interval to be
    # longer than zero, which Interval guarantees: a kept block that ends where it starts
    # would not count as overlapping anything.
    kept_end: dt.datetime | None = None
    for block in candidates:
        task = tasks_by_id[block.task_id]
        interval = block.interval
        day = date_of(interval.start)
        minutes = interval.minutes
        simulation = task.kind is TaskKind.SIMULATION
        if (
            (kept_end is not None and interval.start < kept_end)
            or task_minutes.get(task.id, 0) + minutes > caps[task.id]
            or day_minutes.get(day, 0) + minutes > profile.daily_study_minutes
            or (simulation and day in simulation_days)
        ):
            continue
        kept.append(block)
        kept_end = interval.end if kept_end is None else max(kept_end, interval.end)
        task_minutes[task.id] = task_minutes.get(task.id, 0) + minutes
        day_minutes[day] = day_minutes.get(day, 0) + minutes
        if simulation:
            simulation_days.add(day)
    return kept


def _cap(task: Task, fixed_minutes: int) -> int:
    """The most minutes a task's live blocks may hold. A partly done task's remainder
    is planned as at least MIN_REMAINDER_MINUTES (fixed_state), so it may end over
    its estimate by less than that."""
    if fixed_minutes < task.estimated_minutes:
        return max(task.estimated_minutes, fixed_minutes + MIN_REMAINDER_MINUTES)
    return task.estimated_minutes


def _ranks(tasks: Sequence[Task], prerequisite: Mapping[UUID, UUID]) -> dict[UUID, int]:
    """Task -> the length of its chain of prerequisites; a cycle member is 0."""
    ranks: dict[UUID, int] = {}
    for task in tasks:
        chain: list[UUID] = []
        node: UUID | None = task.id
        while node is not None and node not in ranks and node not in chain:
            chain.append(node)
            node = prerequisite.get(node)
        # The walk stops at a known rank, at the chain's end, or where it loops.
        if node is not None and node in chain:
            loop = chain[chain.index(node) :]
            ranks.update(dict.fromkeys(loop, 0))
            chain = chain[: chain.index(node)]
            base = 0
        else:
            base = -1 if node is None else ranks[node]
        for offset, member in enumerate(reversed(chain), start=1):
            ranks[member] = base + offset
    return ranks


def _valid_in_order(
    tasks: Sequence[Task],
    fixed: Sequence[ExistingBlock],
    candidates: Sequence[ExistingBlock],
    dependencies: Dependencies,
    gap_after_done: Mapping[UUID, dt.date],
    date_of: Callable[[dt.datetime], dt.date],
) -> tuple[ExistingBlock, ...]:
    """Pass 3: prerequisites before their dependents, each task's candidates judged
    against its prerequisite's live blocks (or, after a done prerequisite, against
    gap_after_done), then trimmed of a short remainder."""
    live: dict[UUID, list[ExistingBlock]] = {}
    for block in fixed:
        live.setdefault(block.task_id, []).append(block)
    kept: dict[UUID, list[ExistingBlock]] = {}
    for block in candidates:
        kept.setdefault(block.task_id, []).append(block)  # stays in (start, id) order

    prerequisite = dependencies.prerequisite
    ranks = _ranks(tasks, prerequisite)
    todo = [task for task in tasks if task.status is TaskStatus.TODO]
    order = sorted(enumerate(todo), key=lambda pair: (ranks[pair[1].id], pair[0]))
    tasks_by_id = {task.id: task for task in tasks}

    def live_blocks(task_id: UUID) -> list[ExistingBlock]:
        return [*live.get(task_id, []), *kept.get(task_id, [])]

    for _, task in order:
        own = kept.get(task.id, [])
        before = prerequisite.get(task.id)
        if own and before is not None:
            required = tasks_by_id[before]
            required_live = live_blocks(before)
            minutes = sum(block.interval.minutes for block in required_live)
            if not is_complete(required, minutes, has_live_block=bool(required_live)):
                own = []
            else:
                wait = wait_days(task, required)
                own = [
                    block
                    for block in own
                    if not _too_early(date_of, block, required_live, wait=wait)
                ]
        elif own and task.id in gap_after_done:
            last = gap_after_done[task.id]
            own = [block for block in own if date_of(block.interval.start) > last]
        # A remainder shorter than a part cannot be planned: free the latest kept block.
        fixed_minutes = sum(block.interval.minutes for block in live.get(task.id, []))
        while own:
            left = task.estimated_minutes - fixed_minutes - sum(b.interval.minutes for b in own)
            if not 0 < left < MIN_PART_MINUTES:
                break
            own = own[:-1]
        kept[task.id] = own

    stays = [block for blocks in kept.values() for block in blocks]
    return tuple(sorted(stays, key=lambda block: (block.interval.start, block.id)))


def _too_early(
    date_of: Callable[[dt.datetime], dt.date],
    block: ExistingBlock,
    required_live: Sequence[ExistingBlock],
    *,
    wait: int,
) -> bool:
    """Whether a dependent's block starts before its prerequisite's live blocks allow:
    before one of them ends, or fewer than wait calendar days after one's day."""
    start = block.interval.start
    day = date_of(start)
    return any(
        other.interval.end > start
        or (wait > 0 and (day - date_of(other.interval.start)).days < wait)
        for other in required_live
    )
