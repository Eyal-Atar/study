"""Study tasks assigned to local study days (stage 3 of the planner).

Every todo task either has all of its minutes on days or is reported with a
reason: no task silently disappears. A day never holds more than the daily
budget, and only what `day_fits` accepts, so hour packing can fit all of it.

A simulation never splits. Before the first day, each one is given a day of
its own, spread over its exam's study days, and it goes first on that day. The
rest of a day goes by deadline: exam by exam in rank order, each exam's ready
simulation reviews first, then its started multi-day tasks, then its other
tasks. So on every day, a later exam takes time only after an earlier exam's
ready work had its turn.

A task with a prerequisite goes only on a day whose date is at least wait_days
calendar days after the prerequisite's last day (0: that day, after it). The
prerequisite's fixed blocks hold the task back through after.

A split task (Task.bite_minutes = B, S44) is multi-day once it holds at least
B + MIN_PART_MINUTES, so it gets one part a day like any multi-day task, and
that part aims at B. The bites so land on different days: a bite, not the same
block with a break in it. A remainder shorter than B + MIN_PART_MINUTES goes in
whole, since cutting a bite off it would leave a part under the minimum.

One bite a day also holds against the blocks a run does not place: held gives,
per split task, the days that already hold a live block of it (a fixed one, or a
candidate that stays), and the task skips them. Without that, a single bite
placed again (a deferred one, say) is packed like a whole task, on any day.
held may leave a task with no day; the callers then run again without it, so
the rule never makes a task unplaceable.

On the last day a split task may use (eligible, past its after day, not held,
with a budget), its part takes the rest of the task, not just a bite, when the
budget and room allow. Otherwise a task with fewer days than bites would never
finish, and a multi-day task that never finishes is placed whole or not at all.

Optional tasks (Task.optional, S47) are the student's buffer. The day loop runs
two passes, each over all the days from the first: the core pass, then the optional
pass (see `optional_layer` in dependencies: an optional task that a core task waits
for is core). In the core pass, the core work that lost its turn (with spread, see
_demote) comes right after its own exam's kept work, before any later exam. The
optional pass also offers what is left of the core work first. So an optional task
never takes room that core work could use, and one that finds no room is reported
as optional_no_time, not as a shortage.
"""

import datetime as dt
from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass, field
from enum import IntEnum
from types import MappingProxyType
from typing import Final
from uuid import UUID

from app.domain.planner.availability import day_windows, last_study_day, study_days
from app.domain.planner.capacity import (
    MIN_PART_MINUTES,
    day_fits,
    planning_capacity,
    room,
    simulation_window,
)
from app.domain.planner.dependencies import Dependencies, resolve_dependencies, wait_days
from app.domain.planner.dependencies import optional_layer as find_optional_layer
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    DayAssignment,
    DayItem,
    DayPlan,
    Exam,
    PlannerInputError,
    PlanWarning,
    Profile,
    StudyDay,
    Task,
    TaskKind,
    TaskStatus,
    Unscheduled,
    UnscheduledReason,
    WarningCode,
)

# Kinds outside an exam's list of other tasks: a simulation goes first in its day,
# and a simulation review first among its exam's tasks.
_OWN_STEPS: Final = (TaskKind.SIMULATION, TaskKind.SIMULATION_REVIEW)


# What falls when an exam's core work is more than its days hold, kind by kind (S47).
# review, learn, simulation, simulation_review and custom never fall.
_FALL_ORDER: Final = (TaskKind.RECALL, TaskKind.PRACTICE, TaskKind.FINAL_REVIEW)


# The kinds that never fall: the guard of assign_days (_prefer_base) compares the
# minutes of these that each fill reports.
_NEVER_FALL: Final = frozenset(
    (
        TaskKind.REVIEW,
        TaskKind.LEARN,
        TaskKind.SIMULATION,
        TaskKind.SIMULATION_REVIEW,
        TaskKind.CUSTOM,
    )
)


class _Tier(IntEnum):
    """The layers of the todo tasks, in the order a pass offers them."""

    KEPT = 0  # core work
    DEMOTED = 1  # core work that lost its turn (see _demote): after its exam's kept work
    OPTIONAL = 2


# The passes of the day loop, each over all the days from the first, each by the last
# tier it offers (a pass offers that tier and what is left of the tiers before it):
# the core pass (each exam's kept work, then right after it the exam's work that fell,
# then the next exam), and the optional pass (what is left of each exam's core work,
# then its optional work).
_PASSES: Final = (_Tier.DEMOTED, _Tier.OPTIONAL)


@dataclass(slots=True)
class _Day:
    """The state of one study day while it is being filled."""

    index: int
    date: dt.date
    windows: tuple[int, ...]  # the window lengths in minutes, in time order
    # The day's budget before any task: daily_study_minutes less the used minutes.
    limit: int
    # Whether the day may take a simulation: not when it holds a fixed one.
    takes_simulation: bool
    budget: int = field(init=False)  # what is left of limit
    items: list[DayItem] = field(default_factory=list)
    # The capacity rule takes the simulation apart from the other items.
    simulation: int | None = None  # the minutes of the day's simulation, if it has one
    regular: list[int] = field(default_factory=list)  # the minutes of the other items

    def __post_init__(self) -> None:
        self.budget = self.limit

    def add(self, item: DayItem, *, simulation: bool) -> None:
        self.items.append(item)
        self.budget -= item.minutes
        if simulation:
            self.simulation = item.minutes
        else:
            self.regular.append(item.minutes)

    def holds(self, task_id: UUID) -> bool:
        """Whether the task already has an item on this day."""
        return any(item.task_id == task_id for item in self.items)

    def fits(self, minutes: int) -> bool:
        """Whether a whole item of these minutes still goes in."""
        return minutes <= self.budget and day_fits(
            self.windows, [*self.regular, minutes], self.simulation
        )

    def fits_simulation(self, minutes: int) -> bool:
        """Whether a simulation of these minutes still goes in, whole and in one window."""
        return (
            self.takes_simulation
            and self.simulation is None
            and minutes <= self.budget
            and day_fits(self.windows, self.regular, minutes)
        )

    def part(self, remainder: int, bite: int | None = None, *, last: bool = False) -> int:
        """How much of a multi-day task's remainder goes in today; 0 for nothing.

        A split task's part aims at its bite, or at the whole remainder once less
        than a bite and a part is left, or on its last usable day (last), so it
        can still finish; the day's budget and room still bound it.
        """
        part = min(self.budget, room(self.windows, self.regular, self.simulation))
        if bite is not None and not last and remainder >= bite + MIN_PART_MINUTES:
            part = min(part, bite)
        if part >= remainder:
            return remainder
        if remainder - part < MIN_PART_MINUTES:
            part = remainder - MIN_PART_MINUTES  # so the last part is long enough
        return part if part >= MIN_PART_MINUTES else 0


@dataclass(frozen=True, slots=True)
class _ExamTasks:
    """The todo tasks of one exam that the day loop places after the simulation."""

    exam_id: UUID
    # Per tier, indexed by _Tier:
    # its simulation reviews, in input order;
    reviews: tuple[tuple[Task, ...], ...]
    # the rest but simulations: kept by (phase, input position), demoted in the reverse
    # of the order they fell (the last to fall goes first), optional from the heaviest
    # topic (topic_weight, none counting as 0) and then by input position.
    others: tuple[tuple[Task, ...], ...]
    # What the pass of each tier offers, indexed by _Tier: the reviews and the others of
    # that tier and of every tier before it, what is left of the earlier tiers first.
    offered_reviews: tuple[tuple[Task, ...], ...]
    offered_others: tuple[tuple[Task, ...], ...]


@dataclass(frozen=True, slots=True)
class _Context:
    """What the day loop needs, fixed before the first day."""

    todo: tuple[Task, ...]  # in input order
    # The simulations that were kept a day, as (day index, simulation), by day. No
    # two share a day, so the day alone orders them.
    simulations: tuple[tuple[int, Task], ...]
    exams: tuple[_ExamTasks, ...]  # by exam rank
    tier: Mapping[UUID, _Tier]  # todo task -> its layer
    demoted: tuple[UUID, ...]  # the core tasks that lost their turn, in the order they fell
    rank: Mapping[UUID, int]  # exam -> its position in the rank order
    last_day: Mapping[UUID, dt.date]  # exam -> its last study day
    eligible: Mapping[UUID, tuple[int, ...]]  # exam -> indices of the days it may use
    dependencies: Dependencies
    multi_day: frozenset[UUID]
    # Split task -> the days that already hold a live block of it: it skips them.
    held: Mapping[UUID, frozenset[dt.date]]
    # Split task -> the index of the last day it may use, where its part is not
    # bounded by its bite (see the module docstring).
    last_usable: Mapping[UUID, int]
    # Task -> the calendar days it waits after its prerequisite's last day (wait_days);
    # a task that waits none is not in it.
    wait: Mapping[UUID, int]
    dates: tuple[dt.date, ...]  # day index -> its date
    # Simulations that no eligible day can hold: within the budget and in one window.
    no_window: frozenset[UUID]
    # Simulations longer than the daily budget: no day can ever hold them.
    over_budget: frozenset[UUID]
    # Task -> the day it must come after (the last day of its prerequisite's fixed blocks).
    after: Mapping[UUID, dt.date]
    # Tasks in after whose exam has no eligible day after that day.
    no_day_after: frozenset[UUID]


@dataclass(slots=True)
class _Progress:
    """The state of one run of the day loop (all its passes)."""

    # Multi-day tasks that did not finish in an earlier run; this run never places them.
    excluded: frozenset[UUID] = frozenset()
    placed: dict[UUID, int] = field(default_factory=dict)  # task -> minutes on days so far
    # Task -> the latest day that holds a part of it, once all of it is placed. A later
    # pass may place a part on a day before an earlier part, so this is not always the
    # day of the last part placed.
    finished: dict[UUID, int] = field(default_factory=dict)
    started: dict[UUID, Task] = field(default_factory=dict)  # unfinished, in start order
    last: dict[UUID, int] = field(default_factory=dict)  # task -> its latest day so far


def assign_days(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    now: dt.datetime,
    busy: Sequence[Interval] = (),
    *,
    used: Mapping[dt.date, int] | None = None,
    simulation_days: Collection[dt.date] = (),
    after: Mapping[UUID, dt.date] | None = None,
    held: Mapping[UUID, Collection[dt.date]] | None = None,
    optional_layer: Collection[UUID] | None = None,
    spread: bool = False,
) -> DayAssignment:
    """Assign every todo task to study days, or report why it does not fit.

    The keywords come from the fixed blocks: used takes minutes out of a day's
    budget, a day in simulation_days takes no simulation, a task in after goes
    only on a day after the given one, and a split task in held goes on none of
    the given days (a task without a bite, and a simulation, ignore held).
    optional_layer is the optional layer (see `optional_layer` in dependencies);
    plan() passes the one of its input tasks, and without it the layer of these
    tasks is used.

    spread is for a whole plan (plan() passes it): when an exam's core work is more
    than its days hold, the less important core tasks lose their turn before the fill
    (see _demote). When that leaves core work in the report, the fill without spread
    is returned instead if it reports none, or less of the kinds that never fall
    (_prefer_base). Without spread, as for a single task (place_task), the work goes
    in the next free place, in its order.
    """
    _check_input(exams, tasks)
    # study_days rejects a naive now, even when there is nothing to plan.
    study = study_days(profile, exams, now, busy)
    limits = _Limits(
        daily=profile.daily_study_minutes,
        used=MappingProxyType(dict(used or {})),
        simulation_days=frozenset(simulation_days),
    )
    context = _prepare(
        profile,
        exams,
        tasks,
        _new_days(study, limits),
        dict(after or {}),
        held or {},
        optional_layer,
        spread,
    )
    # A multi-day task that never finishes is placed whole or not at all. Its parts
    # took time that other tasks could have used, so the loop runs again without
    # it. Each run drops one: the unfinished task of the earliest exam, and of that
    # exam the one that started first. Its failure is real, and not caused by the
    # other unfinished tasks: after the day's simulation, every day tries it, to
    # start or to go on, before any task of a later exam, and goes on with it
    # before the tasks of its own exam that started after it. (One gap: its exam's
    # reviews go first, so the first part of a review long enough to span days
    # goes before it.) The others may have failed only because of it. Every rerun
    # excludes one more task, so this ends. A simulation is never multi-day, and
    # keeps the day it was given in every run.
    result = _fill(context, profile, study, limits)
    if not spread:
        return result
    # The guard (step 15a of S47): spreading changes which task is reported when one
    # must be, never makes a report. Greedy filling is not monotonic, so when the
    # spread fill reports core work, the fill without spread runs too, and wins when
    # it reports no core work or less of the kinds that never fall.
    spread_core, spread_fixed = _reported(context, result)
    if not spread_core:
        return result
    base_context = _prepare(
        profile,
        exams,
        tasks,
        _new_days(study, limits),
        dict(after or {}),
        held or {},
        optional_layer,
    )
    base = _fill(base_context, profile, study, limits)
    if _prefer_base(spread_core, spread_fixed, *_reported(base_context, base)):
        return base
    return result


def _fill(
    context: _Context, profile: Profile, study: Sequence[StudyDay], limits: _Limits
) -> DayAssignment:
    """The day loop with its reruns: see the comment in assign_days."""
    excluded: frozenset[UUID] = frozenset()
    while True:
        days, progress = _run_days(context, study, limits, excluded)
        if not progress.started:
            break
        # min() keeps the first of equal keys, so of one exam the earliest started.
        dropped = min(progress.started.values(), key=lambda task: context.rank[task.exam_id])
        excluded = excluded.union((dropped.id,))
    return DayAssignment(
        days=_day_plans(study, days),
        unscheduled=tuple(
            _unscheduled(context, progress, task)
            for task in context.todo
            if task.id not in progress.finished
        ),
        warnings=_warnings(profile, study),
    )


def _reported(context: _Context, assignment: DayAssignment) -> tuple[int, int]:
    """The core minutes in the report (every tier but the optional layer), and of
    those the minutes of the kinds that never fall."""
    kinds = {task.id: task.kind for task in context.todo}
    core = [
        entry
        for entry in assignment.unscheduled
        if context.tier[entry.task_id] is not _Tier.OPTIONAL
    ]
    return (
        sum(entry.minutes for entry in core),
        sum(entry.minutes for entry in core if kinds[entry.task_id] in _NEVER_FALL),
    )


def _prefer_base(spread_core: int, spread_fixed: int, base_core: int, base_fixed: int) -> bool:
    """Whether the fill without spread replaces the spread one, which reports core work:
    when it reports none, or fewer minutes of the kinds that never fall (fixed). One
    task that may fall reported for another is the trade spreading makes, and stays."""
    return base_core == 0 or base_fixed < spread_fixed


@dataclass(frozen=True, slots=True)
class _Limits:
    """What bounds each day before any task: the budget and the simulation rule."""

    daily: int  # daily_study_minutes
    used: Mapping[dt.date, int]  # day -> minutes the fixed blocks already take
    simulation_days: frozenset[dt.date]  # days that hold a fixed simulation


def _new_days(study: Sequence[StudyDay], limits: _Limits) -> list[_Day]:
    return [
        _Day(
            index=index,
            date=day.date,
            windows=tuple(window.minutes for window in day.windows),
            limit=max(0, limits.daily - limits.used.get(day.date, 0)),
            takes_simulation=day.date not in limits.simulation_days,
        )
        for index, day in enumerate(study)
    ]


def _run_days(
    context: _Context, study: Sequence[StudyDay], limits: _Limits, excluded: frozenset[UUID]
) -> tuple[list[_Day], _Progress]:
    """One run of the day loop, never placing the excluded tasks: each pass of _PASSES
    over all the days, from the first."""
    days = _new_days(study, limits)
    progress = _Progress(excluded=excluded)
    active = [day for day in days if day.windows]
    for tier in _PASSES:
        for day in active:
            _fill_day(context, progress, day, tier)
    return days, progress


def _check_input(exams: Sequence[Exam], tasks: Sequence[Task]) -> None:
    _check_unique("exam", [exam.id for exam in exams])
    _check_unique("task", [task.id for task in tasks])
    known = {exam.id for exam in exams}
    for task in tasks:
        if task.exam_id not in known:
            raise PlannerInputError(f"task {task.id} belongs to an exam that is not in the input")


def _check_unique(kind: str, ids: Sequence[UUID]) -> None:
    seen: set[UUID] = set()
    for id_ in ids:
        if id_ in seen:
            raise PlannerInputError(f"duplicate {kind} id {id_}")
        seen.add(id_)


def _prepare(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    days: Sequence[_Day],
    after: Mapping[UUID, dt.date],
    held: Mapping[UUID, Collection[dt.date]],
    layer: Collection[UUID] | None = None,
    spread: bool = False,
) -> _Context:
    # sorted() is stable, so the input order breaks the remaining ties.
    ranked = sorted(exams, key=lambda e: (e.exam_date, -e.difficulty))
    rank = {exam.id: position for position, exam in enumerate(ranked)}
    last_day = {exam.id: last_study_day(exam, profile) for exam in exams}
    eligible = {
        exam_id: tuple(day.index for day in days if _is_eligible(day, last))
        for exam_id, last in last_day.items()
    }
    todo = tuple(task for task in tasks if task.status is TaskStatus.TODO)
    dependencies = resolve_dependencies(tasks)
    optional = find_optional_layer(tasks) if layer is None else frozenset(layer)
    demoted = _demote(ranked, todo, optional, dependencies, days, last_day) if spread else ()
    fallen = frozenset(demoted)
    tier = {
        task.id: (
            _Tier.OPTIONAL
            if task.id in optional
            else _Tier.DEMOTED
            if task.id in fallen
            else _Tier.KEPT
        )
        for task in todo
    }
    held_days = {
        task.id: frozenset(held[task.id]) for task in todo if _splits(task) and task.id in held
    }

    def usable(task: Task) -> tuple[int, ...]:
        """The indices of the eligible days the task may use: after its after day,
        and not held."""
        waits_past = after.get(task.id)
        skipped = held_days.get(task.id, frozenset())
        return tuple(
            index
            for index in eligible[task.exam_id]
            if (waits_past is None or days[index].date > waits_past)
            and days[index].date not in skipped
        )

    last_usable: dict[UUID, int] = {}
    for task in todo:
        if _splits(task):
            with_budget = [index for index in usable(task) if days[index].limit > 0]
            if with_budget:
                last_usable[task.id] = with_budget[-1]

    multi_day = frozenset(
        task.id for task in todo if _is_multi_day(task, [days[index] for index in usable(task)])
    )
    simulations = [task for task in todo if task.kind is TaskKind.SIMULATION]
    reserved = _reserve_simulations(ranked, todo, days, eligible, dependencies, usable, tier)
    return _Context(
        todo=todo,
        simulations=tuple(
            sorted(
                ((reserved[task.id], task) for task in simulations if task.id in reserved),
                key=lambda kept: kept[0],
            )
        ),
        exams=tuple(_exam_tasks(exam.id, todo, tier, demoted) for exam in ranked),
        tier=MappingProxyType(tier),
        demoted=demoted,
        rank=rank,
        last_day=last_day,
        eligible=eligible,
        dependencies=dependencies,
        multi_day=multi_day,
        held=MappingProxyType(held_days),
        last_usable=MappingProxyType(last_usable),
        wait=MappingProxyType(_waits(todo, dependencies)),
        dates=tuple(day.date for day in days),
        no_window=frozenset(
            task.id
            for task in simulations
            if not any(_holds_simulation(days[index], task) for index in usable(task))
        ),
        over_budget=frozenset(
            task.id for task in simulations if task.estimated_minutes > profile.daily_study_minutes
        ),
        after=MappingProxyType(after),
        no_day_after=frozenset(
            task.id
            for task in todo
            if task.id in after
            and not any(days[index].date > after[task.id] for index in eligible[task.exam_id])
        ),
    )


def _exam_tasks(
    exam_id: UUID, todo: Sequence[Task], tier: Mapping[UUID, _Tier], demoted: Sequence[UUID]
) -> _ExamTasks:
    tasks = [task for task in todo if task.exam_id == exam_id]
    fell = {task_id: position for position, task_id in enumerate(demoted)}

    def others(level: _Tier) -> tuple[Task, ...]:
        own = [task for task in tasks if task.kind not in _OWN_STEPS and tier[task.id] is level]
        # sorted() is stable, so the input order breaks the ties.
        if level is _Tier.OPTIONAL:
            return tuple(sorted(own, key=lambda task: -(task.topic_weight or 0)))
        if level is _Tier.DEMOTED:
            return tuple(sorted(own, key=lambda task: -fell[task.id]))
        return tuple(sorted(own, key=_phase))

    reviews = tuple(
        tuple(
            task
            for task in tasks
            if task.kind is TaskKind.SIMULATION_REVIEW and tier[task.id] is level
        )
        for level in _Tier
    )
    rest = tuple(others(level) for level in _Tier)
    return _ExamTasks(
        exam_id=exam_id,
        reviews=reviews,
        others=rest,
        offered_reviews=_up_to(reviews),
        offered_others=_up_to(rest),
    )


def _up_to(by_tier: Sequence[tuple[Task, ...]]) -> tuple[tuple[Task, ...], ...]:
    """Per tier, its tasks after those of every tier before it."""
    return tuple(tuple(task for tasks in by_tier[: level + 1] for task in tasks) for level in _Tier)


def _demote(
    ranked: Sequence[Exam],
    todo: Sequence[Task],
    optional: Collection[UUID],
    dependencies: Dependencies,
    days: Sequence[_Day],
    last_day: Mapping[UUID, dt.date],
) -> tuple[UUID, ...]:
    """The core tasks that lose their turn, in the order they fall (step 5 of S47).

    Exam by exam in rank order, demand is the core minutes of the exam and of every
    exam before it, and supply the planning capacity of the days up to the exam's last
    study day. While demand is more than supply, the exam's next task in the drop order
    falls: recall, then practice, then final review, each from the lowest topic weight
    (none counting as 0), the later in the input first on a tie. A task falls only once
    every task that waits for it fell or is optional, so kept work never waits for work
    that lost its turn. When nothing of the exam is left to fall, the next exam goes on.

    A task that falls is not dropped: it goes right after its exam's kept work, and is
    reported only if no room is left for it. The capacity is an estimate, so it may
    still go in.
    """
    capacity = {day.index: planning_capacity(day.windows, day.limit) for day in days}
    position = {task.id: index for index, task in enumerate(todo)}
    waiting: dict[UUID, list[UUID]] = {}
    for task_id, prerequisite in dependencies.prerequisite.items():
        waiting.setdefault(prerequisite, []).append(task_id)
    fallen: list[UUID] = []
    gone: set[UUID] = set()
    demand = 0
    for exam in ranked:
        own = [task for task in todo if task.exam_id == exam.id and task.id not in optional]
        demand += sum(task.estimated_minutes for task in own)
        supply = sum(capacity[day.index] for day in days if _is_eligible(day, last_day[exam.id]))
        order = sorted(
            (task for task in own if task.kind in _FALL_ORDER),
            key=lambda task: (
                _FALL_ORDER.index(task.kind),
                task.topic_weight or 0,
                -position[task.id],
            ),
        )
        while demand > supply:
            pick = next(
                (
                    task
                    for task in order
                    if task.id not in gone
                    and all(
                        dependent in gone or dependent in optional
                        for dependent in waiting.get(task.id, ())
                    )
                ),
                None,
            )
            if pick is None:
                break
            gone.add(pick.id)
            fallen.append(pick.id)
            demand -= pick.estimated_minutes
    return tuple(fallen)


def _waits(todo: Sequence[Task], dependencies: Dependencies) -> dict[UUID, int]:
    """Task -> the calendar days it waits after its prerequisite's last day, for each
    task that waits at least one (wait_days)."""
    by_id = {task.id: task for task in todo}
    waits: dict[UUID, int] = {}
    for task in todo:
        prerequisite = dependencies.prerequisite.get(task.id)
        if prerequisite is not None:
            days = wait_days(task, by_id[prerequisite])
            if days:
                waits[task.id] = days
    return waits


def _reserve_simulations(
    ranked: Sequence[Exam],
    todo: Sequence[Task],
    days: Sequence[_Day],
    eligible: Mapping[UUID, tuple[int, ...]],
    dependencies: Dependencies,
    usable: Callable[[Task], tuple[int, ...]],
    tier: Mapping[UUID, _Tier],
) -> dict[UUID, int]:
    """A day of its own for each simulation that can have one: simulation -> day index.

    The simulations of an exam spread evenly over its eligible days, in input order.
    The last one aims at the last of them, or at the one before when a task of its
    layer waits for it (its review, say), so that task gets a later day too. When the
    aimed day is already kept or cannot hold the simulation, the search goes forward,
    then back, then to the last day. The search skips the days a simulation may not
    use (usable: those up to its after day). Earlier exams choose first, and the core
    simulations of every exam before the optional ones, so an optional simulation
    never moves a core one. A simulation never falls, and a core task that fell is
    still core here: it may yet go in.
    """

    def layer(task_id: UUID) -> _Tier:
        return _Tier.OPTIONAL if tier[task_id] is _Tier.OPTIONAL else _Tier.KEPT

    reserved: dict[UUID, int] = {}
    kept: set[int] = set()  # only tested for membership
    for level in (_Tier.KEPT, _Tier.OPTIONAL):
        awaiting = {
            prerequisite
            for task_id, prerequisite in dependencies.prerequisite.items()
            if layer(task_id) is level
        }
        for exam in ranked:
            _reserve_exam(
                [
                    task
                    for task in todo
                    if task.exam_id == exam.id
                    and task.kind is TaskKind.SIMULATION
                    and task.id not in dependencies.in_cycle
                    and layer(task.id) is level
                ],
                eligible[exam.id],
                days,
                usable,
                awaiting,
                reserved,
                kept,
            )
    return reserved


def _reserve_exam(
    simulations: Sequence[Task],
    candidates: Sequence[int],
    days: Sequence[_Day],
    usable: Callable[[Task], tuple[int, ...]],
    awaiting: Collection[UUID],
    reserved: dict[UUID, int],
    kept: set[int],
) -> None:
    """Reserve days for one exam's simulations of one tier (see _reserve_simulations):
    candidates are the exam's eligible days, awaiting the tasks a task of the tier
    waits for; reserved and kept take the days chosen."""
    if not simulations or not candidates:
        return
    awaited = simulations[-1].id in awaiting
    end = len(candidates) - (2 if awaited and len(candidates) >= 2 else 1)
    count = len(simulations)
    for number, simulation in enumerate(simulations, start=1):
        target = (number * (end + 1) + count - 1) // count - 1  # ceil(n * (end + 1) / k) - 1
        allowed = usable(simulation)
        for position in _search_order(target, end, len(candidates)):
            index = candidates[position]
            if (
                index not in kept
                and index in allowed
                and _holds_simulation(days[index], simulation)
            ):
                reserved[simulation.id] = index
                kept.add(index)
                break


def _search_order(target: int, end: int, count: int) -> list[int]:
    """Positions to try: from target forward to end, from target back to the first,
    and the last position if it was not tried yet."""
    order = [*range(target, end + 1), *range(target - 1, -1, -1)]
    if end < count - 1:
        order.append(count - 1)
    return order


def _holds_simulation(day: _Day, simulation: Task) -> bool:
    """Whether an empty day can hold the whole simulation: it takes simulations, and
    the simulation is within the day's budget and in one window."""
    minutes = simulation.estimated_minutes
    return (
        day.takes_simulation
        and minutes <= day.limit
        and simulation_window(day.windows, minutes) is not None
    )


def _is_eligible(day: _Day, last_day: dt.date) -> bool:
    """Whether an exam whose last study day is last_day may use this day."""
    return bool(day.windows) and day.date <= last_day


def _phase(task: Task) -> int:
    """Review and learning come before practice and the rest."""
    return 0 if task.kind in (TaskKind.REVIEW, TaskKind.LEARN) else 1


def _splits(task: Task) -> bool:
    """Whether the task has a bite the planner follows: a simulation never splits."""
    return task.bite_minutes is not None and task.kind is not TaskKind.SIMULATION


def _is_multi_day(task: Task, eligible: Sequence[_Day]) -> bool:
    """Only a task that no empty day of its exam holds whole is split over days, and
    a split task that holds at least a bite and a part: it gets one bite a day."""
    if task.kind is TaskKind.SIMULATION:
        return False
    bite = task.bite_minutes
    if bite is not None and task.estimated_minutes >= bite + MIN_PART_MINUTES:
        return True
    return not any(
        min(day.limit, room(day.windows, [])) >= task.estimated_minutes for day in eligible
    )


def _fill_day(context: _Context, progress: _Progress, day: _Day, tier: _Tier) -> None:
    """The day's simulation of the tier first, then the rest by deadline. After each
    task it places, the search starts over: that task may make others ready."""
    _place_simulation(context, progress, day, tier)
    while (choice := _next_task(context, progress, day, tier)) is not None:
        task, minutes = choice
        _place(progress, day, task, minutes)


def _place_simulation(context: _Context, progress: _Progress, day: _Day, tier: _Tier) -> None:
    """At most one simulation a day, before anything else of the pass: tier by tier up
    to the pass's own (what is left of the earlier tiers first), the tier's one kept
    for today, or else its first whose day passed before it was ready."""
    for level in _Tier:
        if level > tier:
            return
        own = [
            (index, task) for index, task in context.simulations if context.tier[task.id] is level
        ]
        today = [task for index, task in own if index == day.index]
        waiting = [task for index, task in own if index < day.index]
        for task in (*today, *waiting):
            if _is_candidate(context, progress, day, task) and day.fits_simulation(
                task.estimated_minutes
            ):
                _place(progress, day, task, task.estimated_minutes)
                return


def _next_task(
    context: _Context, progress: _Progress, day: _Day, tier: _Tier
) -> tuple[Task, int] | None:
    """The first task that has minutes to place today, exam by exam in rank order:
    the exam's ready reviews, then its started multi-day tasks (of any tier), then its
    other tasks.

    A pass offers its own tier and what is left of the tiers before it, those first:
    a task whose prerequisite finishes only in a later pass is offered there too, so
    it is not reported while a day has room for it."""
    for exam in context.exams:
        choice = (
            _first_fitting(context, progress, day, exam.offered_reviews[tier])
            or _next_part(context, progress, day, exam.exam_id)
            or _first_fitting(context, progress, day, exam.offered_others[tier])
        )
        if choice is not None:
            return choice
    return None


def _next_part(
    context: _Context, progress: _Progress, day: _Day, exam_id: UUID
) -> tuple[Task, int] | None:
    """The exam's first started multi-day task, in start order, that has a part to
    place today. A task gets at most one part a day.

    A later pass meets the days before a task started again, so a part still waits
    for the task's after day and for its prerequisite, as the first part did."""
    if not _is_eligible(day, context.last_day[exam_id]):
        return None
    for task in progress.started.values():
        if (
            task.exam_id == exam_id
            and not day.holds(task.id)
            and not _is_held(context, task, day)
            and _is_after(context, task, day)
            and _is_ready(context, progress, task, day.index)
        ):
            remainder = task.estimated_minutes - progress.placed[task.id]
            minutes = day.part(remainder, task.bite_minutes, last=_is_last(context, task, day))
            if minutes:
                return task, minutes
    return None


def _first_fitting(
    context: _Context, progress: _Progress, day: _Day, tasks: Sequence[Task]
) -> tuple[Task, int] | None:
    """The first of these tasks that is ready and goes in today, with its minutes."""
    for task in tasks:
        if _is_candidate(context, progress, day, task):
            minutes = _fitting_minutes(context, day, task)
            if minutes:
                return task, minutes
    return None


def _is_candidate(context: _Context, progress: _Progress, day: _Day, task: Task) -> bool:
    return (
        task.id not in progress.placed
        and task.id not in progress.excluded
        and task.id not in context.dependencies.in_cycle
        and _is_eligible(day, context.last_day[task.exam_id])
        and _is_after(context, task, day)
        and not _is_held(context, task, day)
        and _is_ready(context, progress, task, day.index)
    )


def _is_after(context: _Context, task: Task, day: _Day) -> bool:
    """Whether the day comes after the day the task must wait past, if it has one."""
    waits_past = context.after.get(task.id)
    return waits_past is None or day.date > waits_past


def _is_held(context: _Context, task: Task, day: _Day) -> bool:
    """Whether the day already holds a live block of the split task (see held)."""
    return day.date in context.held.get(task.id, ())


def _is_last(context: _Context, task: Task, day: _Day) -> bool:
    """Whether the day is the last one the split task may use."""
    return context.last_usable.get(task.id) == day.index


def _fitting_minutes(context: _Context, day: _Day, task: Task) -> int:
    """All of a task that fits whole, the first part of a multi-day task, or 0."""
    if task.id in context.multi_day:
        return day.part(
            task.estimated_minutes, task.bite_minutes, last=_is_last(context, task, day)
        )
    return task.estimated_minutes if day.fits(task.estimated_minutes) else 0


def _is_ready(context: _Context, progress: _Progress, task: Task, index: int) -> bool:
    """Whether the task's prerequisite, if it has one, was completed at least as many
    calendar days before day index as the task waits: by that day for a task that
    waits none, on an earlier day for one that waits one."""
    prerequisite = context.dependencies.prerequisite.get(task.id)
    if prerequisite is None:
        return True
    finished = progress.finished.get(prerequisite)
    if finished is None:
        return False
    waited = (context.dates[index] - context.dates[finished]).days
    return waited >= context.wait.get(task.id, 0)


def _place(progress: _Progress, day: _Day, task: Task, minutes: int) -> None:
    day.add(
        DayItem(task_id=task.id, minutes=minutes),
        simulation=task.kind is TaskKind.SIMULATION,
    )
    placed = progress.placed.get(task.id, 0) + minutes
    progress.placed[task.id] = placed
    last = max(progress.last.get(task.id, day.index), day.index)
    progress.last[task.id] = last
    if placed == task.estimated_minutes:
        progress.finished[task.id] = last
        progress.started.pop(task.id, None)
    else:
        progress.started.setdefault(task.id, task)


def _day_plans(study: Sequence[StudyDay], days: Sequence[_Day]) -> tuple[DayPlan, ...]:
    """A plan for every day, empty ones included."""
    return tuple(
        DayPlan(day=study_day, items=tuple(day.items))
        for study_day, day in zip(study, days, strict=True)
    )


def _unscheduled(context: _Context, progress: _Progress, task: Task) -> Unscheduled:
    reason, blocked_by = _reason(context, progress, task)
    return Unscheduled(
        task_id=task.id,
        minutes=task.estimated_minutes,
        reason=reason,
        blocked_by=blocked_by,
    )


def _reason(
    context: _Context, progress: _Progress, task: Task
) -> tuple[UnscheduledReason, UUID | None]:
    """The first reason that applies, and the prerequisite that blocked the task."""
    if task.id in context.dependencies.in_cycle:
        return UnscheduledReason.DEPENDENCY_CYCLE, None
    eligible = context.eligible[task.exam_id]
    if not eligible:
        return UnscheduledReason.NO_STUDY_DAYS, None
    prerequisite = context.dependencies.prerequisite.get(task.id)
    if prerequisite is not None:
        if prerequisite not in progress.finished:
            return UnscheduledReason.DEPENDENCY_NOT_SCHEDULED, prerequisite
        if not any(_is_ready(context, progress, task, index) for index in eligible):
            return UnscheduledReason.DEPENDENCY_TOO_LATE, prerequisite
    if task.id in context.no_day_after:
        return UnscheduledReason.DEPENDENCY_TOO_LATE, task.depends_on
    if task.id in context.over_budget:
        return UnscheduledReason.LONGER_THAN_DAILY_MINUTES, None
    if task.id in context.no_window:
        return UnscheduledReason.NO_CONTIGUOUS_WINDOW, None
    if context.tier[task.id] is _Tier.OPTIONAL:
        # Optional work that finds no room is the buffer running out, not a shortage.
        return UnscheduledReason.OPTIONAL_NO_TIME, None
    return UnscheduledReason.NOT_ENOUGH_TIME, None


def _warnings(profile: Profile, study: Sequence[StudyDay]) -> tuple[PlanWarning, ...]:
    """NO_STUDY_TIME when the chosen windows miss the waking hours on every day,
    before now, busy time and the exam cutoffs are taken out."""
    if study and not any(day_windows(profile, day.date) for day in study):
        return (PlanWarning(code=WarningCode.NO_STUDY_TIME),)
    return ()
