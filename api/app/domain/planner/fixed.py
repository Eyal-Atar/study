"""Existing blocks that never move, and what they leave for the planner.

A block that is done, pinned or already running is fixed: it stays where it is.
It takes its time (with a break on each side), its minutes out of its task and
out of its study day's budget, and a fixed simulation keeps its day from taking
another. The planner then plans only what is left.
"""

import datetime as dt
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from enum import Enum
from types import MappingProxyType
from typing import Final
from uuid import UUID

from app.domain.planner.availability import StudyCalendar, date_finder
from app.domain.planner.capacity import BREAK_MINUTES
from app.domain.planner.dependencies import wait_days
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    BlockStatus,
    ExistingBlock,
    PlannerInputError,
    Profile,
    Task,
    TaskKind,
    TaskStatus,
)

_BREAK: Final = dt.timedelta(minutes=BREAK_MINUTES)
# The shortest remainder a partly done task keeps: the smallest task the model accepts.
# A task can so end up to MIN_REMAINDER_MINUTES - 1 minutes over its estimate.
MIN_REMAINDER_MINUTES: Final = 5


class BlockRole(Enum):
    FIXED = "fixed"  # never moves: done, pinned, or running at the start
    CANDIDATE = "candidate"  # planned for later and free to move
    HISTORY = "history"  # in the past or missed or skipped: it plays no part


def check_blocks(existing_blocks: Sequence[ExistingBlock]) -> None:
    """Raises PlannerInputError unless every item is an ExistingBlock with its own id."""
    seen: set[UUID] = set()  # only tested for membership
    for block in existing_blocks:
        if not isinstance(block, ExistingBlock):
            raise PlannerInputError("existing_blocks must hold ExistingBlock items")
        if block.id in seen:
            raise PlannerInputError(f"duplicate block id {block.id}")
        seen.add(block.id)


def block_role(block: ExistingBlock, start: dt.datetime) -> BlockRole:
    """The block's role when planning starts at start, a whole UTC minute."""
    if block.status is BlockStatus.DONE:
        return BlockRole.FIXED
    if block.status is BlockStatus.PLANNED:
        interval = block.interval
        if interval.end > start and (block.pinned or interval.start < start):
            return BlockRole.FIXED
        if interval.start >= start and not block.pinned:
            return BlockRole.CANDIDATE
    return BlockRole.HISTORY


def missed_tasks(existing_blocks: Sequence[ExistingBlock], start: dt.datetime) -> frozenset[UUID]:
    """The tasks with a history block that was not done: a missed one, or a planned one
    that ended before the start (S47 Task 10: their new blocks are a catch_up). A
    skipped block is the user's choice, not a miss."""
    return frozenset(
        block.task_id
        for block in existing_blocks
        if block.status is BlockStatus.MISSED
        or (block.status is BlockStatus.PLANNED and block_role(block, start) is BlockRole.HISTORY)
    )


@dataclass(frozen=True, slots=True, kw_only=True)
class FixedState:
    """What the fixed blocks leave for the planner."""

    # The todo tasks with what is left of them, in input order; covered ones are gone.
    tasks: tuple[Task, ...]
    # The fixed blocks that end after the start, each with a break on both sides.
    busy: tuple[Interval, ...]
    # Study day -> the minutes its fixed blocks take out of the daily budget.
    used: Mapping[dt.date, int]
    # The study days that hold a fixed simulation, so they take no other.
    simulation_days: frozenset[dt.date]
    # Task -> the last day it may not use: it goes on a later day. For a todo
    # prerequisite that is the last study day of its fixed blocks plus the task's wait
    # (wait_days) less one. With no wait only blocks that end after the start count;
    # with one, every fixed block of the prerequisite counts, also a past one. A done
    # prerequisite counts only for a task with gap_days: its last fixed block's day
    # plus gap_days less one. A skipped one never counts.
    after: Mapping[UUID, dt.date]


def fixed_state(
    profile: Profile,
    tasks: Sequence[Task],
    fixed: Sequence[ExistingBlock],
    start: dt.datetime,
    *,
    calendar: StudyCalendar | None = None,
) -> FixedState:
    """The state the fixed blocks leave, given in input order, when planning starts at start.
    calendar only saves work (see `StudyCalendar`)."""
    date_of = date_finder(profile, calendar)
    tasks_by_id = {task.id: task for task in tasks}
    busy: list[Interval] = []
    used: dict[dt.date, int] = {}
    simulation_days: set[dt.date] = set()  # only tested for membership
    minutes: dict[UUID, int] = {}  # task -> the minutes of its fixed blocks
    last_day: dict[UUID, dt.date] = {}  # task -> its latest fixed block ending after start
    last_day_ever: dict[UUID, dt.date] = {}  # task -> its latest fixed block, past ones too
    for block in fixed:
        interval = block.interval
        day = date_of(interval.start)
        used[day] = used.get(day, 0) + interval.minutes
        minutes[block.task_id] = minutes.get(block.task_id, 0) + interval.minutes
        task = tasks_by_id.get(block.task_id)
        if task is not None and task.kind is TaskKind.SIMULATION:
            simulation_days.add(day)
        last_day_ever[block.task_id] = max(day, last_day_ever.get(block.task_id, day))
        if interval.end > start:
            busy.append(Interval(interval.start - _BREAK, interval.end + _BREAK))
            last_day[block.task_id] = max(day, last_day.get(block.task_id, day))

    left = [_remainder(task, minutes.get(task.id)) for task in tasks]
    remaining = tuple(task for task in left if task is not None)
    after: dict[UUID, dt.date] = {}
    for task in remaining:
        if task.status is not TaskStatus.TODO or task.depends_on is None:
            continue
        prerequisite = tasks_by_id.get(task.depends_on)
        if prerequisite is None:
            continue
        if prerequisite.status is TaskStatus.TODO:
            # A task that waits a day or more (wait_days) waits for every fixed block
            # of the prerequisite, also one that ended before the start; after is
            # the last day it may not use.
            wait = wait_days(task, prerequisite)
            days = last_day_ever if wait > 0 else last_day
            if prerequisite.id in days:
                after[task.id] = days[prerequisite.id] + dt.timedelta(days=max(0, wait - 1))
        elif (
            prerequisite.status is TaskStatus.DONE
            and task.gap_days > 0
            and prerequisite.id in last_day_ever
        ):
            # A done prerequisite holds the task back only by its gap, counted from
            # its last fixed block (S47 decision 4).
            after[task.id] = last_day_ever[prerequisite.id] + dt.timedelta(days=task.gap_days - 1)
    return FixedState(
        tasks=remaining,
        busy=tuple(busy),
        used=MappingProxyType(used),
        simulation_days=frozenset(simulation_days),
        after=MappingProxyType(after),
    )


def after_done(tasks: Sequence[Task], state: FixedState) -> dict[UUID, dt.date]:
    """The part of state.after that a done prerequisite gives: task -> the last day it
    may not use, for a task with gap_days whose prerequisite is done. Validity and
    free time check a todo prerequisite against its live blocks, and this one here."""
    done = {task.id for task in tasks if task.status is TaskStatus.DONE}
    return {
        task.id: state.after[task.id]
        for task in tasks
        if task.depends_on in done and task.id in state.after
    }


def _remainder(task: Task, fixed_minutes: int | None) -> Task | None:
    """What is left of a task once its fixed minutes are done; None when nothing is."""
    if task.status is not TaskStatus.TODO or fixed_minutes is None:
        return task
    if task.kind is TaskKind.SIMULATION:
        return None  # a simulation never splits, so any fixed block covers it
    left = task.estimated_minutes - fixed_minutes
    if left <= 0:
        return None
    return replace(task, estimated_minutes=max(MIN_REMAINDER_MINUTES, left))
