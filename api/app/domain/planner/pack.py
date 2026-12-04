"""Packing one study day's items into timed blocks.

The rules this packer keeps are the ones listed in `capacity.py`; they are what
makes every day that `assign_days` produced pack completely. A day that does not
pack is a contract bug, so it raises instead of dropping an item.
"""

from collections import deque
from collections.abc import Mapping, Sequence
from datetime import datetime, timedelta
from typing import Final
from uuid import UUID

from app.domain.planner.capacity import (
    BREAK_MINUTES,
    LONG_BREAK_MINUTES,
    MIN_PART_MINUTES,
    day_fits_at,
    simulation_window,
)
from app.domain.planner.intervals import Interval
from app.domain.planner.model import DayItem, StudyDay, Task, TaskKind

_MINUTE = timedelta(minutes=1)

# The focus from which an item is high focus: with a preferred study window (S48), the
# high-focus items go into it (_preferred_order).
HIGH_FOCUS_MIN: Final = 7


def _order(
    items: Sequence[DayItem],
    tasks: Mapping[UUID, Task],
    prerequisite: Mapping[UUID, UUID],
    day: StudyDay,
    rank: Mapping[UUID, int] | None = None,
) -> list[DayItem]:
    """Highest focus first, never before a prerequisite that is on the same day. With
    rank (task -> its place), the lowest rank first instead, with the same rule."""
    pending = list(items)
    ordered: list[DayItem] = []
    while pending:
        waiting = {item.task_id for item in pending}
        ready = [item for item in pending if prerequisite.get(item.task_id) not in waiting]
        if not ready:
            raise RuntimeError(f"day {day.date}: the dependencies of its items form a cycle")
        if rank is None:
            # max keeps the first of equal focus, which is the earlier one in items.
            chosen = max(ready, key=lambda item: tasks[item.task_id].focus)
        else:
            chosen = min(ready, key=lambda item: rank[item.task_id])
        pending.remove(chosen)
        ordered.append(chosen)
    return ordered


def _preferred_order(
    items: Sequence[DayItem],
    tasks: Mapping[UUID, Task],
    prerequisite: Mapping[UUID, UUID],
    day: StudyDay,
    preferred: Interval | None,
) -> list[DayItem]:
    """The order of the items with a preferred window (S48): the low-focus items (under
    HIGH_FOCUS_MIN) first, from the lowest focus, until their minutes reach the minutes
    of the windows before the preferred one; then the high-focus items from the highest;
    then the rest from the highest focus. A prerequisite on the same day still goes
    first (_order). With no preferred window, or one that is the day's first, _order."""
    if preferred is None or preferred not in day.windows:
        return _order(items, tasks, prerequisite, day)
    before = sum(window.minutes for window in day.windows[: day.windows.index(preferred)])
    if not before:
        return _order(items, tasks, prerequisite, day)
    # sorted() is stable, so equal focus keeps the order of items.
    low = sorted(
        (item for item in items if tasks[item.task_id].focus < HIGH_FOCUS_MIN),
        key=lambda item: tasks[item.task_id].focus,
    )
    first: list[DayItem] = []
    filled = 0
    for item in low:
        if filled >= before:
            break
        first.append(item)
        filled += item.minutes
    chosen = {item.task_id for item in first}
    high = sorted(
        (item for item in items if tasks[item.task_id].focus >= HIGH_FOCUS_MIN),
        key=lambda item: -tasks[item.task_id].focus,
    )
    rest = sorted(
        (
            item
            for item in items
            if item.task_id not in chosen and tasks[item.task_id].focus < HIGH_FOCUS_MIN
        ),
        key=lambda item: -tasks[item.task_id].focus,
    )
    rank = {item.task_id: place for place, item in enumerate((*first, *high, *rest))}
    return _order(items, tasks, prerequisite, day, rank)


class _Walk:
    """The blocks placed so far, in time order, and what decides the next break."""

    def __init__(self, total: int) -> None:
        self.total = total
        self.placed = 0
        self.blocks: list[tuple[UUID, Interval]] = []
        self.previous_long = False
        self.has_previous = False

    def break_before(self) -> int:
        if not self.has_previous:
            return 0
        return LONG_BREAK_MINUTES if self.previous_long else BREAK_MINUTES

    def start_window(self) -> None:
        self.has_previous = False
        self.previous_long = False

    def add(self, task_id: UUID, interval: Interval) -> None:
        before = self.placed
        after = before + interval.minutes
        self.blocks.append((task_id, interval))
        self.placed = after
        self.previous_long = before * 2 < self.total <= after * 2
        self.has_previous = True


def _fill_window(
    walk: _Walk, queue: deque[tuple[UUID, int]], window: Interval, cursor: datetime
) -> None:
    """Place items from the queue into the window; at most the last one splits."""
    while queue:
        task_id, minutes = queue[0]
        start = cursor + walk.break_before() * _MINUTE
        free = (window.end - start) // _MINUTE
        if minutes <= free:
            queue.popleft()
            part = minutes
        else:
            # The part leaves at least MIN_PART_MINUTES for the rest of the item.
            part = min(free, minutes - MIN_PART_MINUTES)
            if part < MIN_PART_MINUTES:
                return
            queue[0] = (task_id, minutes - part)
        cursor = start + part * _MINUTE
        walk.add(task_id, Interval(start, cursor))
        if part < minutes:
            return


def pack_day(
    day: StudyDay,
    items: Sequence[DayItem],
    tasks: Mapping[UUID, Task],
    prerequisite: Mapping[UUID, UUID],
    *,
    preferred: Interval | None = None,
    exam_window: Interval | None = None,
) -> tuple[tuple[UUID, Interval], ...]:
    """The day's blocks as (task_id, interval) in time order. preferred is the day's
    window that starts in the profile's preferred study window, if any: it changes only
    the order of the items (_preferred_order). exam_window is the day's window that
    starts in the study window of the simulation's exam hour, if any (S48): the
    simulation goes there when it holds it and the day still fits (`day_fits_at`),
    otherwise into the smallest window that holds it. The two are independent."""
    if not items:
        return ()
    simulations = [i for i in items if tasks[i.task_id].kind is TaskKind.SIMULATION]
    if len(simulations) > 1:
        raise RuntimeError(f"day {day.date}: more than one simulation")
    simulation = simulations[0] if simulations else None
    rest = [i for i in items if i is not simulation]
    sim_index: int | None = None
    if simulation is not None:
        lengths = [w.minutes for w in day.windows]
        if exam_window is not None and exam_window in day.windows:
            candidate = day.windows.index(exam_window)
            if day_fits_at(lengths, [i.minutes for i in rest], simulation.minutes, candidate):
                sim_index = candidate
        if sim_index is None:
            sim_index = simulation_window(lengths, simulation.minutes)
        if sim_index is None:
            raise RuntimeError(f"day {day.date}: no window holds simulation {simulation.task_id}")

    queue = deque(
        (i.task_id, i.minutes) for i in _preferred_order(rest, tasks, prerequisite, day, preferred)
    )
    walk = _Walk(sum(i.minutes for i in items))
    for index, window in enumerate(day.windows):
        walk.start_window()
        cursor = window.start
        if simulation is not None and index == sim_index:
            cursor += simulation.minutes * _MINUTE
            walk.add(simulation.task_id, Interval(window.start, cursor))
        _fill_window(walk, queue, window, cursor)
    if queue:
        raise RuntimeError(f"day {day.date}: task {queue[0][0]} does not pack into its windows")
    return tuple(walk.blocks)
