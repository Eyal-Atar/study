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
its passes (_Pass) each over all the days from the first: the rescue pass over the
core work, then the optional pass (see `optional_layer` in dependencies: an optional
task that a core task waits for is core). In the rescue pass, the core work that lost
its turn (with spread, see _demote) comes right after its own exam's kept work, before
any later exam. The optional pass also offers what is left of the core work first. So
an optional task never takes room that core work could use, and one that finds no
room is reported as optional_no_time, not as a shortage.

A whole plan (spread, S47) spreads each exam's work over its study days: those of
its eligible days with a planning capacity of MIN_PART_MINUTES or more. They are cut
into three phases (phase_bounds): learning, then practice and the simulations, then
the final review. Before the rescue pass, the paced pass goes day by day over the
kept work, and each class of work goes in only when its pace line reaches it
(_due); then the final reviews the paced pass left go on the latest day that holds
them (_rescue_finals). The rescue pass is the fill without spread: it places what
the paced passes left on any day with room, so nothing is reported that it could
place.

With rounds_yield (S47 Task 19, only with spread), the round work (ROUND_KINDS: the core
recalls and final reviews) gives way to the list: it loses its turn before any list task
does, so the lines, the paced pass and the empty-day rule see the list alone and it
spreads as it would without rounds. The rescue pass then offers the round recalls after
each exam's list, and holds back the round final reviews that the finals-back pass
takes, now after the rescue (_YIELD_PASSES), each on the latest day that still holds it.

The personal pace (Profile.pace_percent, S48): a day's core budget is the daily budget
times the pace, less what its fixed blocks take (_Day.core_limit). The core passes
(_CORE_PASSES) place nothing over it, and the pace lines and study days follow the
capacity it leaves. With a pace under 100 the over-pace pass (OVER_PACE) comes right
before the optional pass: it offers every exam's core work that is left up to the whole
budget, so core work over the pace takes the optional work's room and is never reported
while a day has room for it. At pace 100 the two budgets are one, and nothing changes.
"""

import datetime as dt
from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import InitVar, dataclass, field, replace
from enum import Enum, IntEnum, StrEnum
from types import MappingProxyType
from typing import Final
from uuid import UUID

from app.domain.planner.availability import (
    StudyCalendar,
    day_windows,
    last_study_day,
    study_days,
)
from app.domain.planner.budget import share_day
from app.domain.planner.capacity import (
    MIN_PART_MINUTES,
    day_fits,
    planning_capacity,
    room,
    simulation_window,
)
from app.domain.planner.dependencies import (
    Dependencies,
    recall_rounds,
    resolve_dependencies,
    wait_days,
)
from app.domain.planner.dependencies import optional_layer as find_optional_layer
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    BlockWhy,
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
    WhyCode,
)

# Kinds outside an exam's list of other tasks: a simulation goes first in its day,
# and a simulation review first among its exam's tasks.
_OWN_STEPS: Final = (TaskKind.SIMULATION, TaskKind.SIMULATION_REVIEW)


# What falls when an exam's core work is more than its days hold, kind by kind (S47).
# review, learn, simulation, simulation_review and custom never fall.
_FALL_ORDER: Final = (TaskKind.RECALL, TaskKind.PRACTICE, TaskKind.FINAL_REVIEW)


# The phases of a whole plan (S47): learning ends at this percent of an exam's study
# days, practice at this one; the final review takes the rest.
PHASE_LEARN_END_PERCENT: Final = 50
PHASE_PRACTICE_END_PERCENT: Final = 80

# In the paced pass, the learning a pace line places takes at most this percent of a
# day's planning capacity, so a day with other work is not a wall of one topic (S47).
NEW_MATERIAL_DAY_PERCENT: Final = 60
# The cap is off: on the realistic boards it still reports core work that the fill
# without it places (S47 Task 7, fix round 1). The bank decides whether it ships (Task 18).
NEW_MATERIAL_CAP_ENABLED: Final = False


class _Tier(IntEnum):
    """The layers of the todo tasks, in the order a pass offers them."""

    KEPT = 0  # core work
    DEMOTED = 1  # core work that lost its turn (see _demote): after its exam's kept work
    OPTIONAL = 2


class _Pass(Enum):
    """The passes of the day loop. Each but FINALS_BACK goes over all the days from the
    first; a pass is not a tier: kept work has two passes with spread."""

    PACED = "paced"  # with spread: kept work whose pace line reached it (_fill_day_paced)
    FINALS_BACK = "finals_back"  # with spread: kept final reviews, latest day first
    RESCUE = "rescue"  # each exam's kept work, right after it its work that fell
    # With a pace under 100 (S48): the core work the passes above left within the pace,
    # now up to the whole budget, before any optional work (_with_pace).
    OVER_PACE = "over_pace"
    OPTIONAL = "optional"  # what is left of each exam's core work, then its optional work


_SPREAD_PASSES: Final = (_Pass.PACED, _Pass.FINALS_BACK, _Pass.RESCUE, _Pass.OPTIONAL)
_PLAIN_PASSES: Final = (_Pass.RESCUE, _Pass.OPTIONAL)
# With rounds_yield (Task 19): the round final reviews go back only after the rescue.
_YIELD_PASSES: Final = (_Pass.PACED, _Pass.RESCUE, _Pass.FINALS_BACK, _Pass.OPTIONAL)
# The core passes (S48): what they place stays within the day's core budget, the daily
# budget times the pace (_Day.core_budget). The other passes go up to the whole budget.
_CORE_PASSES: Final = frozenset((_Pass.PACED, _Pass.FINALS_BACK, _Pass.RESCUE))


def _with_pace(passes: tuple[_Pass, ...]) -> tuple[_Pass, ...]:
    """The passes with OVER_PACE right before OPTIONAL: with a pace under 100, the core
    work over the pace takes the optional work's room (decision of 3.12.2026), every
    exam's before any optional task, and is reported only when no day has room for it."""
    end = passes.index(_Pass.OPTIONAL)
    return (*passes[:end], _Pass.OVER_PACE, *passes[end:])


# The round work (S47 Task 19): only the code makes tasks of these kinds (the API refuses
# them), and the Moed B general review is a final review that lands at the end too, so the
# kind is enough to tell a round from the list's work.
ROUND_KINDS: Final = frozenset((TaskKind.RECALL, TaskKind.FINAL_REVIEW))

# The tiers each pass that fills day by day offers, in that order.
_OFFERED: Final[Mapping[_Pass, tuple[_Tier, ...]]] = MappingProxyType(
    {
        _Pass.PACED: (_Tier.KEPT,),
        _Pass.RESCUE: (_Tier.KEPT, _Tier.DEMOTED),
        _Pass.OVER_PACE: (_Tier.KEPT, _Tier.DEMOTED),
        _Pass.OPTIONAL: (_Tier.KEPT, _Tier.DEMOTED, _Tier.OPTIONAL),
    }
)


class _Class(StrEnum):
    """The classes of work that pace lines follow, and recall, which waits for its gap."""

    LEARN = "L"  # new material: review, learn
    PRACTICE = "P"  # practice, custom
    FINAL = "F"  # final review
    RECALL = "R"


_CLASS: Final[Mapping[TaskKind, _Class]] = MappingProxyType(
    {
        TaskKind.REVIEW: _Class.LEARN,
        TaskKind.LEARN: _Class.LEARN,
        TaskKind.PRACTICE: _Class.PRACTICE,
        TaskKind.CUSTOM: _Class.PRACTICE,
        TaskKind.FINAL_REVIEW: _Class.FINAL,
        TaskKind.RECALL: _Class.RECALL,
    }
)

# The order of an exam's kept work in the rescue pass, with spread (step 13 of S47).
_RESCUE_ORDER: Final = (_Class.LEARN, _Class.FINAL, _Class.PRACTICE, _Class.RECALL)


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
    # The day's budget for core work (S48): daily_study_minutes times the pace, less
    # the used minutes (never under 0); None is limit (pace 100). It sets core_limit.
    core: InitVar[int | None] = None
    budget: int = field(init=False)  # what is left of limit
    core_limit: int = field(init=False)
    # What is left of core_limit: every item takes its minutes from both budgets.
    core_budget: int = field(init=False)
    # Whether the pass that runs now is a core pass (_CORE_PASSES): then an item must
    # fit within the core budget too (_left). _run_days sets it.
    capped: bool = False
    items: list[DayItem] = field(default_factory=list)
    # The capacity rule takes the simulation apart from the other items.
    simulation: int | None = None  # the minutes of the day's simulation, if it has one
    regular: list[int] = field(default_factory=list)  # the minutes of the other items
    new: int = 0  # the minutes of new material (learn) on the day, parts included

    def __post_init__(self, core: int | None) -> None:
        self.budget = self.limit
        self.core_limit = self.limit if core is None else core
        self.core_budget = self.core_limit

    @property
    def left(self) -> int:
        """The minutes an item may still take in the pass that runs now: the budget, and
        in a core pass no more than the core budget."""
        return min(self.budget, self.core_budget) if self.capped else self.budget

    def add(self, item: DayItem, *, simulation: bool) -> None:
        self.items.append(item)
        self.budget -= item.minutes
        self.core_budget -= item.minutes
        if simulation:
            self.simulation = item.minutes
        else:
            self.regular.append(item.minutes)

    def holds(self, task_id: UUID) -> bool:
        """Whether the task already has an item on this day."""
        return any(item.task_id == task_id for item in self.items)

    def fits(self, minutes: int) -> bool:
        """Whether a whole item of these minutes still goes in."""
        return minutes <= self.left and day_fits(
            self.windows, [*self.regular, minutes], self.simulation
        )

    def fits_simulation(self, minutes: int) -> bool:
        """Whether a simulation of these minutes still goes in, whole and in one window."""
        return (
            self.takes_simulation
            and self.simulation is None
            and minutes <= self.left
            and day_fits(self.windows, self.regular, minutes)
        )

    def part(self, remainder: int, bite: int | None = None, *, last: bool = False) -> int:
        """How much of a multi-day task's remainder goes in today; 0 for nothing.

        A split task's part aims at its bite, or at the whole remainder once less
        than a bite and a part is left, or on its last usable day (last), so it
        can still finish; the day's budget and room still bound it.
        """
        part = min(self.left, room(self.windows, self.regular, self.simulation))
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
    # the rest but simulations: kept by (phase, input position), or with spread by
    # (_RESCUE_ORDER, input position); demoted in the reverse of the order they fell (the
    # last to fall goes first); optional from the heaviest topic (topic_weight, none
    # counting as 0) and then by input position.
    others: tuple[tuple[Task, ...], ...]
    # What each pass that fills day by day offers, but the paced one: the reviews and
    # the others of each tier in _OFFERED, in that order.
    offered_reviews: Mapping[_Pass, tuple[Task, ...]]
    offered_others: Mapping[_Pass, tuple[Task, ...]]
    # The kept tasks of each class, for the paced pass: in input order, the final
    # reviews from the lightest topic, so the heaviest goes closest to the exam.
    by_class: Mapping[_Class, tuple[Task, ...]]
    # The final reviews the finals-back pass offers, from the lightest topic: the kept
    # ones, or with rounds_yield the round final reviews the rescue pass held back.
    back_finals: tuple[Task, ...]


@dataclass(frozen=True, slots=True)
class _Context:
    """What the day loop needs, fixed before the first day."""

    todo: tuple[Task, ...]  # in input order
    by_id: Mapping[UUID, Task]  # todo task id -> the task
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
    spread: bool  # a whole plan: the passes are _SPREAD_PASSES
    # With spread, the round work yields (Task 19): the passes are _YIELD_PASSES.
    rounds_yield: bool
    # With rounds_yield, the core todo tasks of ROUND_KINDS; else empty.
    round_work: frozenset[UUID]
    # With rounds_yield, the round final reviews with no prerequisite that are not
    # multi-day: the rescue pass does not offer them, the finals-back pass does.
    held_finals: frozenset[UUID]
    # (exam, class) -> the minutes of the class due by the end of each day index
    # (_lines); an exam's class with no kept minutes has none.
    lines: Mapping[tuple[UUID, str], tuple[int, ...]]
    # Exam -> the day index its final review's zone starts on (_lines); an exam with no
    # kept final review has none.
    final_from: Mapping[UUID, int]
    daily: int  # daily_study_minutes: a day whose limit is less holds a fixed block
    # Whether the pace is under 100 (S48): the passes take OVER_PACE (_with_pace).
    paced: bool
    # Day index -> the most new material (learn) a pace line puts on it once it holds an
    # item: NEW_MATERIAL_DAY_PERCENT of its planning capacity (_over_new_cap).
    new_cap: tuple[int, ...]
    # Exams with no eligible day that have one once the busy time is put back (blocks
    # fill their days): their tasks are not reported no_study_days (see assign_days).
    days_without_busy: frozenset[UUID] = frozenset()
    # Only for the why of each item (_why), never for where it goes: the tasks with a
    # history block that was not done, and recall task -> its round (recall_rounds).
    missed: frozenset[UUID] = frozenset()
    rounds: Mapping[UUID, int] = field(default_factory=dict)
    # Todo task -> the indices of the days it may start on, readiness aside: its exam's
    # eligible days after its after day and not held, none on a dependency cycle
    # (S47 Task 20: what _is_candidate tested day by day, worked out once).
    allowed: Mapping[UUID, frozenset[int]] = field(default_factory=dict)
    # dependencies.prerequisite as a plain dict, for the day loop's lookups.
    prerequisite: Mapping[UUID, UUID] = field(default_factory=dict)
    # The fewest minutes any item can take: a whole todo task, a part (MIN_PART_MINUTES
    # or more) or the rest of a started one (as much, see _Day.part). A day whose budget
    # is less takes nothing more, so its fill is skipped (S47 Task 20).
    smallest_item: int = 0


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
    # (exam, class) -> the minutes of the class placed so far, parts included.
    class_minutes: dict[tuple[UUID, str], int] = field(default_factory=dict)
    # Day index -> the pass that placed each of the day's items, in the order of its items.
    passes: dict[int, list[_Pass]] = field(default_factory=dict)
    current: _Pass = _Pass.RESCUE  # the pass that runs now (_run_days sets it)
    # (day index, task) of each item a pace line placed (_due), not a pull or a part.
    lined: set[tuple[int, UUID]] = field(default_factory=set)
    # id of a task list of the context -> (the list, how many of its first tasks are
    # placed): placing is for good within a run, so _first_fitting starts after them
    # (S47 Task 20). Keyed by id() because the lists are plain sequences of the context,
    # with no key of their own; the list is kept beside its count, and _first_fitting
    # uses the entry only when it is that very list (`is`), so a reused id is never
    # taken for another list. An explicit key would mean a key on every list of the
    # context for no gain.
    skip: dict[int, tuple[Sequence[Task], int]] = field(default_factory=dict)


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
    busy_is_blocks: bool = False,
    missed: Collection[UUID] = (),
    rounds: Mapping[UUID, int] | None = None,
    rounds_yield: bool = False,
    calendar: StudyCalendar | None = None,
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
    (see _demote), and the kept work spreads over the exam's phases along its pace
    lines before the rescue pass (see the module docstring). Without spread, as for a
    single task (place_task), the work goes in the next free place, in its order. The
    result is always the fill asked for, and its fallback is None: the guard that
    compares the two fills is plan()'s (step 15a of S47, from Task 8).

    rounds_yield, only with spread (ignored without it), is the fill in which the round
    work gives way to the list (Task 19, see the module docstring): plan() asks for it
    before its guard would take the fill without spread.

    busy_is_blocks says that busy is only the time of blocks (plan() passes it): an exam
    has no study days (no_study_days) only when it has none without that time either;
    when blocks fill its days, its tasks get the next reason that applies, usually
    not_enough_time. So plan() and a replan of its blocks give the same reason (N4).

    missed and rounds only label the items (DayItem.why, see _why), and never change
    where anything goes: missed are the tasks with a history block that was not done
    (`missed_tasks`), and rounds maps each recall to its round (`recall_rounds`);
    plan() and place_task() pass those of their input, and without rounds the rounds of
    these tasks are used.

    calendar, when it serves this profile's hours, these exams and now, gives the study
    days that study_days would (S47 Task 20: one per call of plan or replan).
    """
    _check_input(exams, tasks)
    if calendar is not None and not calendar.serves(profile, exams, now):
        calendar = None
    # study_days rejects a naive now, even when there is nothing to plan.
    study = study_days(profile, exams, now, busy) if calendar is None else calendar.study_days(busy)
    limits = _Limits(
        daily=profile.daily_study_minutes,
        used=MappingProxyType(dict(used or {})),
        simulation_days=frozenset(simulation_days),
        pace_percent=profile.pace_percent,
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
        rounds_yield=spread and rounds_yield,
    )
    context = replace(
        context,
        missed=frozenset(missed),
        rounds=MappingProxyType(dict(recall_rounds(tasks) if rounds is None else rounds)),
    )
    if busy_is_blocks and busy:
        context = _with_days_without_busy(context, profile, exams, now, calendar)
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
    return _fill(context, profile, study, limits)


def _with_days_without_busy(
    context: _Context,
    profile: Profile,
    exams: Sequence[Exam],
    now: dt.datetime,
    calendar: StudyCalendar | None = None,
) -> _Context:
    """The context with days_without_busy: of the exams with no eligible day, those that
    have one in the study days without the busy time (commitments and busy events still
    count). Only computed when some exam has no eligible day."""
    empty = [exam_id for exam_id, own in context.eligible.items() if not own]
    if not empty:
        return context
    free = study_days(profile, exams, now) if calendar is None else calendar.study_days()
    found = frozenset(
        exam_id
        for exam_id in empty
        if any(day.windows and day.date <= context.last_day[exam_id] for day in free)
    )
    return replace(context, days_without_busy=found)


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


@dataclass(frozen=True, slots=True)
class _Limits:
    """What bounds each day before any task: the budget and the simulation rule."""

    daily: int  # daily_study_minutes
    used: Mapping[dt.date, int]  # day -> minutes the fixed blocks already take
    simulation_days: frozenset[dt.date]  # days that hold a fixed simulation
    pace_percent: int = 100  # Profile.pace_percent: the core budget's share of daily


def _new_days(study: Sequence[StudyDay], limits: _Limits) -> list[_Day]:
    return [
        _Day(
            index=index,
            date=day.date,
            windows=tuple(window.minutes for window in day.windows),
            limit=max(0, limits.daily - limits.used.get(day.date, 0)),
            takes_simulation=day.date not in limits.simulation_days,
            core=max(0, limits.daily * limits.pace_percent // 100 - limits.used.get(day.date, 0)),
        )
        for index, day in enumerate(study)
    ]


def _run_days(
    context: _Context, study: Sequence[StudyDay], limits: _Limits, excluded: frozenset[UUID]
) -> tuple[list[_Day], _Progress]:
    """One run of the day loop, never placing the excluded tasks: its passes in order,
    each but FINALS_BACK over all the days from the first."""
    days = _new_days(study, limits)
    progress = _Progress(excluded=excluded)
    active = [day for day in days if day.windows]
    passes: tuple[_Pass, ...] = (
        _YIELD_PASSES
        if context.rounds_yield
        else _SPREAD_PASSES
        if context.spread
        else _PLAIN_PASSES
    )
    if context.paced:
        passes = _with_pace(passes)
    for pass_ in passes:
        progress.current = pass_
        capped = pass_ in _CORE_PASSES
        for day in active:
            day.capped = capped
        if pass_ is _Pass.FINALS_BACK:
            _rescue_finals(context, progress, active)
            continue
        for day in active:
            if pass_ is _Pass.PACED:
                _fill_day_paced(context, progress, day)
            else:
                _fill_day(context, progress, day, pass_)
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
    *,
    rounds_yield: bool = False,
) -> _Context:
    # sorted() is stable, so the input order breaks the remaining ties.
    ranked = sorted(exams, key=lambda e: (e.exam_date, -e.difficulty))
    rank = {exam.id: position for position, exam in enumerate(ranked)}
    last_day = {exam.id: last_study_day(exam, profile) for exam in exams}
    eligible = _eligible_days(days, last_day)
    todo = tuple(task for task in tasks if task.status is TaskStatus.TODO)
    dependencies = resolve_dependencies(tasks)
    optional = find_optional_layer(tasks) if layer is None else frozenset(layer)
    capacity = [planning_capacity(day.windows, day.limit) for day in days]
    # The pace lines and the study days follow the core budget (S48): the core work
    # spreads over the capacity the pace leaves it. What falls (_demote) follows the
    # whole budget, since the core work over the pace still goes in (OVER_PACE).
    core_capacity = [planning_capacity(day.windows, day.core_limit) for day in days]
    # With rounds_yield, the round work falls first, in the fall order, and the list falls
    # by the capacity it has alone (round work counts as optional there: no other core
    # task waits for round work, see find_round_work).
    position = {task.id: index for index, task in enumerate(todo)}
    rounds_found = find_round_work(tasks, optional) if rounds_yield else frozenset()
    round_work = (
        tuple(
            task.id
            for task in sorted(
                (t for t in todo if t.id in rounds_found),
                key=lambda t: (_FALL_ORDER.index(t.kind), t.topic_weight or 0, -position[t.id]),
            )
        )
        if rounds_yield
        else ()
    )
    demoted = (
        (
            *round_work,
            *_demote(
                ranked,
                todo,
                optional | frozenset(round_work),
                dependencies,
                days,
                last_day,
                capacity,
            ),
        )
        if spread
        else ()
    )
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
    kind = {task.id: task.kind for task in todo}
    held_finals = frozenset(
        task_id
        for task_id in round_work
        if kind[task_id] is TaskKind.FINAL_REVIEW
        and task_id not in dependencies.prerequisite
        and task_id not in multi_day
    )
    simulations = [task for task in todo if task.kind is TaskKind.SIMULATION]
    # An exam's study days, and its phases on them (spread only).
    positions = _study_positions(eligible, core_capacity)
    bounds = {exam_id: phase_bounds(len(own)) for exam_id, own in positions.items()}
    # With spread, an exam's simulations spread from its second phase: from the position
    # among its eligible days of its study day b1.
    first = {
        exam_id: eligible[exam_id].index(own[bounds[exam_id][0]])
        for exam_id, own in positions.items()
        if spread and bounds[exam_id][0] < len(own)
    }
    reserved = _reserve_simulations(
        ranked,
        todo,
        days,
        eligible,
        dependencies,
        usable,
        tier,
        first,
        positions if spread else None,
    )
    lines, final_from = (
        _lines(ranked, todo, tier, dependencies, core_capacity, positions, bounds, reserved)
        if spread
        else ({}, {})
    )
    return _Context(
        todo=todo,
        # Plain dicts here and below: the day loop reads them millions of times, and a
        # MappingProxyType lookup costs more (S47 Task 20). Nothing writes to them.
        by_id={task.id: task for task in todo},
        simulations=tuple(
            sorted(
                ((reserved[task.id], task) for task in simulations if task.id in reserved),
                key=lambda kept: kept[0],
            )
        ),
        exams=tuple(
            _exam_tasks(exam.id, todo, tier, demoted, spread, held_finals) for exam in ranked
        ),
        tier=tier,
        demoted=demoted,
        rank=rank,
        last_day=last_day,
        eligible=eligible,
        dependencies=dependencies,
        multi_day=multi_day,
        held=held_days,
        last_usable=last_usable,
        wait=_waits(todo, dependencies),
        dates=tuple(day.date for day in days),
        no_window=frozenset(
            task.id
            for task in simulations
            if not any(_holds_simulation(days[index], task) for index in usable(task))
        ),
        over_budget=frozenset(
            task.id for task in simulations if task.estimated_minutes > profile.daily_study_minutes
        ),
        after=after,
        no_day_after=frozenset(
            task.id
            for task in todo
            if task.id in after
            and not any(days[index].date > after[task.id] for index in eligible[task.exam_id])
        ),
        spread=spread,
        rounds_yield=rounds_yield,
        round_work=frozenset(round_work),
        held_finals=held_finals,
        lines=lines,
        final_from=final_from,
        daily=profile.daily_study_minutes,
        paced=profile.pace_percent < 100,
        new_cap=tuple(minutes * NEW_MATERIAL_DAY_PERCENT // 100 for minutes in core_capacity),
        allowed={
            task.id: frozenset() if task.id in dependencies.in_cycle else frozenset(usable(task))
            for task in todo
        },
        prerequisite=dict(dependencies.prerequisite),
        smallest_item=min((task.estimated_minutes for task in todo), default=MIN_PART_MINUTES),
    )


def find_round_work(tasks: Sequence[Task], optional: Collection[UUID]) -> frozenset[UUID]:
    """The round work of the yield (S47 Task 19): the core todo tasks of ROUND_KINDS, not
    on a dependency cycle, that no other core todo task waits for, directly or through
    other tasks. In the product no list task waits for a round (only the code makes
    rounds, and a round waits only for a learn or another round); the rule keeps the
    yield sound on any input: holding round work back never holds back core work that
    waits for it, and settling the list without it (`_settled`) never places a task
    before its prerequisite."""
    dependencies = resolve_dependencies(tasks)
    todo = [task for task in tasks if task.status is TaskStatus.TODO]
    work = {
        task.id
        for task in todo
        if task.kind in ROUND_KINDS
        and task.id not in optional
        and task.id not in dependencies.in_cycle
    }
    changed = True
    while changed:
        changed = False
        for task in todo:
            if task.id in work or task.id in optional:
                continue
            prerequisite = dependencies.prerequisite.get(task.id)
            if prerequisite in work:
                work.discard(prerequisite)
                changed = True
    return frozenset(work)


def _eligible_days(
    days: Sequence[_Day], last_day: Mapping[UUID, dt.date]
) -> dict[UUID, tuple[int, ...]]:
    """Exam -> the indices of the days it may use (_is_eligible), in order."""
    return {
        exam_id: tuple(day.index for day in days if _is_eligible(day, last))
        for exam_id, last in last_day.items()
    }


def _study_positions(
    eligible: Mapping[UUID, tuple[int, ...]], capacity: Sequence[int]
) -> dict[UUID, tuple[int, ...]]:
    """Exam -> the indices of its study days: its eligible days with a planning capacity
    (by day index) of MIN_PART_MINUTES or more."""
    return {
        exam_id: tuple(index for index in own if capacity[index] >= MIN_PART_MINUTES)
        for exam_id, own in eligible.items()
    }


def exam_study_dates(
    profile: Profile, exams: Sequence[Exam], now: dt.datetime
) -> dict[UUID, tuple[dt.date, ...]]:
    """Exam -> the dates of its study days, as a whole plan counts them on a board with no
    blocks (S47 Task 19): days with windows up to its last study day whose planning
    capacity is MIN_PART_MINUTES or more. The same code as the spread's positions, so the
    window of the study rounds (`study_rounds`) is the window the planner fills."""
    _check_unique("exam", [exam.id for exam in exams])
    limits = _Limits(
        daily=profile.daily_study_minutes,
        used=MappingProxyType({}),
        simulation_days=frozenset(),
        pace_percent=profile.pace_percent,
    )
    days = _new_days(study_days(profile, exams, now), limits)
    last_day = {exam.id: last_study_day(exam, profile) for exam in exams}
    capacity = [planning_capacity(day.windows, day.core_limit) for day in days]
    positions = _study_positions(_eligible_days(days, last_day), capacity)
    return {exam_id: tuple(days[index].date for index in own) for exam_id, own in positions.items()}


def _exam_tasks(
    exam_id: UUID,
    todo: Sequence[Task],
    tier: Mapping[UUID, _Tier],
    demoted: Sequence[UUID],
    spread: bool,
    held_finals: Collection[UUID] = frozenset(),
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
        if spread:
            return tuple(sorted(own, key=lambda task: _RESCUE_ORDER.index(_CLASS[task.kind])))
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
    kept = [task for task in tasks if tier[task.id] is _Tier.KEPT]
    by_class = {cls: tuple(task for task in kept if _CLASS.get(task.kind) is cls) for cls in _Class}
    by_class[_Class.FINAL] = tuple(
        sorted(by_class[_Class.FINAL], key=lambda task: task.topic_weight or 0)
    )
    return _ExamTasks(
        exam_id=exam_id,
        reviews=reviews,
        others=rest,
        offered_reviews={
            pass_: tuple(task for level in _OFFERED[pass_] for task in reviews[level])
            for pass_ in (_Pass.RESCUE, _Pass.OVER_PACE, _Pass.OPTIONAL)
        },
        offered_others={
            pass_: tuple(
                task
                for level in _OFFERED[pass_]
                for task in rest[level]
                if pass_ is not _Pass.RESCUE or task.id not in held_finals
            )
            for pass_ in (_Pass.RESCUE, _Pass.OVER_PACE, _Pass.OPTIONAL)
        },
        by_class=by_class,
        back_finals=(
            tuple(
                sorted(
                    (task for task in tasks if task.id in held_finals),
                    key=lambda task: task.topic_weight or 0,
                )
            )
            if held_finals
            else by_class[_Class.FINAL]
        ),
    )


def _demote(
    ranked: Sequence[Exam],
    todo: Sequence[Task],
    optional: Collection[UUID],
    dependencies: Dependencies,
    days: Sequence[_Day],
    last_day: Mapping[UUID, dt.date],
    capacity: Sequence[int],
) -> tuple[UUID, ...]:
    """The core tasks that lose their turn, in the order they fall (step 5 of S47).

    Exam by exam in rank order, demand is the core minutes of the exam and of every
    exam before it, and supply the planning capacity (capacity, by day index) of the
    days up to the exam's last study day. While demand is more than supply, the exam's
    next task in the drop order falls: recall, then practice, then final review, each
    from the lowest topic weight (none counting as 0), the later in the input first on
    a tie. A task falls only once
    every task that waits for it fell or is optional, so kept work never waits for work
    that lost its turn. When nothing of the exam is left to fall, the next exam goes on.

    A task that falls is not dropped: it goes right after its exam's kept work, and is
    reported only if no room is left for it. The capacity is an estimate, so it may
    still go in.
    """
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


def phase_bounds(count: int) -> tuple[int, int]:
    """(b1, b2) for an exam with count study days: learning is the positions [0, b1),
    practice [b1, b2), the final review [b2, count). From three days on, each phase
    keeps at least one day."""
    b1 = -(-count * PHASE_LEARN_END_PERCENT // 100)
    b2 = -(-count * PHASE_PRACTICE_END_PERCENT // 100)
    if count >= 3:
        b2 = min(b2, count - 1)
        b1 = max(1, min(b1, b2 - 1))
    return b1, b2


def _line(count: int, zone: Sequence[int], shares: Sequence[int], total: int) -> tuple[int, ...]:
    """A pace line over count days: the minutes due by the end of each day. 0 before
    the zone (its day indices, in order), total after it, and inside it total times
    the share of the zone's days so far (shares, by day index), rounded up; total from
    the zone's start when its days have no share."""
    weight = sum(shares[index] for index in zone)
    members = frozenset(zone)
    line: list[int] = []
    so_far = 0
    for index in range(count):
        if not zone or index > zone[-1]:
            line.append(total)
        elif index < zone[0]:
            line.append(0)
        else:
            if index in members:
                so_far += shares[index]
            line.append(total if weight == 0 else -(-total * so_far // weight))
    return tuple(line)


def _lines(
    ranked: Sequence[Exam],
    todo: Sequence[Task],
    tier: Mapping[UUID, _Tier],
    dependencies: Dependencies,
    capacity: Sequence[int],
    positions: Mapping[UUID, tuple[int, ...]],
    bounds: Mapping[UUID, tuple[int, int]],
    reserved: Mapping[UUID, int],
) -> tuple[dict[tuple[UUID, str], tuple[int, ...]], dict[UUID, int]]:
    """The pace lines of each exam's kept learning, practice and final review (step 8
    of S47), on its study days (positions) and phases (bounds); and the day index each
    final review zone starts on.

    Each day's capacity is shared by difficulty (share_day, as exam_budgets does) among
    the exams it is a study day of that have core work. Learning follows its share over
    the first phase, practice over the first two. The final review's zone starts at b2
    (or on the last study day when there is no third phase) and grows back day by day
    while the free room of its days is less than its minutes: free room is the exam's
    share less the kept simulation kept for that day and less that simulation's review
    on the study day after it. Its line follows that free room."""
    count = len(capacity)
    totals: dict[tuple[UUID, _Class], int] = {}
    working: set[UUID] = set()
    for task in todo:
        if task.id in dependencies.in_cycle or tier[task.id] is _Tier.OPTIONAL:
            continue
        working.add(task.exam_id)
        cls = _CLASS.get(task.kind)
        if tier[task.id] is _Tier.KEPT and cls is not None and cls is not _Class.RECALL:
            totals[(task.exam_id, cls)] = totals.get((task.exam_id, cls), 0) + (
                task.estimated_minutes
            )
    shares = {exam.id: [0] * count for exam in ranked}
    members = {exam_id: frozenset(own) for exam_id, own in positions.items()}
    for index in range(count):
        sharing = [exam for exam in ranked if exam.id in working and index in members[exam.id]]
        if sharing:
            split = share_day(capacity[index], [exam.difficulty for exam in sharing])
            for exam, minutes in zip(sharing, split, strict=True):
                shares[exam.id][index] = minutes
    lines: dict[tuple[UUID, str], tuple[int, ...]] = {}
    final_from: dict[UUID, int] = {}
    for exam in ranked:
        own, (b1, b2), share = positions[exam.id], bounds[exam.id], shares[exam.id]
        if not own:
            continue
        for cls, zone in ((_Class.LEARN, own[:b1]), (_Class.PRACTICE, own[:b2])):
            total = totals.get((exam.id, cls), 0)
            if total:
                lines[(exam.id, cls)] = _line(count, zone, share, total)
        total = totals.get((exam.id, _Class.FINAL), 0)
        if total:
            free = _free_room(exam.id, todo, tier, dependencies, own, share, reserved)
            start = min(b2, len(own) - 1)
            while start > 0 and sum(free[index] for index in own[start:]) < total:
                start -= 1
            lines[(exam.id, _Class.FINAL)] = _line(count, own[start:], free, total)
            final_from[exam.id] = own[start]
    return lines, final_from


def _free_room(
    exam_id: UUID,
    todo: Sequence[Task],
    tier: Mapping[UUID, _Tier],
    dependencies: Dependencies,
    own: Sequence[int],
    share: Sequence[int],
    reserved: Mapping[UUID, int],
) -> list[int]:
    """By day index, the exam's share less its kept simulation kept for that day and
    less that simulation's review on the exam's next study day after it."""
    taken = [0] * len(share)
    for task in todo:
        if task.exam_id != exam_id or tier[task.id] is not _Tier.KEPT:
            continue
        if task.kind is TaskKind.SIMULATION and task.id in reserved:
            taken[reserved[task.id]] += task.estimated_minutes
        elif task.kind is TaskKind.SIMULATION_REVIEW:
            # reserved holds only simulations.
            simulation = dependencies.prerequisite.get(task.id)
            if simulation is not None and simulation in reserved:
                later = [index for index in own if index > reserved[simulation]]
                if later:
                    taken[later[0]] += task.estimated_minutes
    return [max(0, minutes - taken[index]) for index, minutes in enumerate(share)]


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
    first: Mapping[UUID, int],
    positions: Mapping[UUID, tuple[int, ...]] | None = None,
) -> dict[UUID, int]:
    """A day of its own for each simulation that can have one: simulation -> day index.

    The simulations of an exam spread evenly over its eligible days, in input order,
    from the position among them that first gives (with spread, the exam's second
    phase; without it, the first day). The last one aims at the last of them, or at
    the one before when a task of its layer waits for it (its review, say), so that
    task gets a later day too. When the aimed day is already kept or cannot hold the
    simulation, the search goes forward, then back, then to the last day. The search
    skips the days a simulation may not use (usable: those up to its after day).
    Earlier exams choose first, and the core simulations of every exam before the
    optional ones, so an optional simulation never moves a core one. A simulation never
    falls, and a core task that fell is still core here: it may yet go in.

    With spread (positions: each exam's study days, step 6 of S47), two more rules. When
    a task waits for the last simulation, the spread starts early enough that each
    simulation and each task waiting for it has a day. And when a task waits for a
    simulation, the exam's study day after the simulation's day is marked as its exam's
    (the review day, one map for this call): another exam's simulation looks first for
    a day that is not marked, and takes a marked one only when none is left.
    """

    def layer(task_id: UUID) -> _Tier:
        return _Tier.OPTIONAL if tier[task_id] is _Tier.OPTIONAL else _Tier.KEPT

    reserved: dict[UUID, int] = {}
    kept: set[int] = set()  # only tested for membership
    review_days: dict[int, UUID] = {}  # with spread: review day -> the exam it is kept for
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
                first.get(exam.id, 0),
                days,
                usable,
                awaiting,
                reserved,
                kept,
                None if positions is None else _ReviewDays(review_days, positions[exam.id]),
            )
    return reserved


@dataclass(frozen=True, slots=True)
class _ReviewDays:
    """With spread, for one exam's simulations: the review days marked so far (day index
    -> exam), shared by the whole reservation, and the exam's study days."""

    owner: dict[int, UUID]
    study: tuple[int, ...]


def _reserve_exam(
    simulations: Sequence[Task],
    candidates: Sequence[int],
    first: int,
    days: Sequence[_Day],
    usable: Callable[[Task], tuple[int, ...]],
    awaiting: Collection[UUID],
    reserved: dict[UUID, int],
    kept: set[int],
    review_days: _ReviewDays | None = None,
) -> None:
    """Reserve days for one exam's simulations of one tier (see _reserve_simulations):
    candidates are the exam's eligible days, the spread starts at their position first,
    awaiting are the tasks a task of the tier waits for; reserved and kept take the
    days chosen. review_days, with spread only, holds the review days."""
    if not simulations or not candidates:
        return
    awaited = simulations[-1].id in awaiting
    end = len(candidates) - (2 if awaited and len(candidates) >= 2 else 1)
    count = len(simulations)
    start = min(first, end)
    if review_days is not None and awaited:
        # Each simulation and each task waiting for it needs a day of its own.
        start = min(start, max(0, end - (2 * count - 1)))
    for number, simulation in enumerate(simulations, start=1):
        # start + ceil(n * (end - start + 1) / k) - 1
        target = start + (number * (end - start + 1) + count - 1) // count - 1
        allowed = usable(simulation)
        order = _search_order(target, end, len(candidates))
        # With spread, first a day that is no other exam's review day, then any day.
        rounds: list[frozenset[int]] = [frozenset()]
        if review_days is not None:
            others = frozenset(
                index for index, owner in review_days.owner.items() if owner != simulation.exam_id
            )
            rounds.insert(0, others)
        index = _first_day(order, candidates, rounds, kept, allowed, days, simulation)
        if index is None:
            continue
        reserved[simulation.id] = index
        kept.add(index)
        if review_days is not None and simulation.id in awaiting:
            after = next((day for day in review_days.study if day > index), None)
            if after is not None:
                review_days.owner.setdefault(after, simulation.exam_id)


def _first_day(
    order: Sequence[int],
    candidates: Sequence[int],
    rounds: Sequence[frozenset[int]],
    kept: Collection[int],
    allowed: Collection[int],
    days: Sequence[_Day],
    simulation: Task,
) -> int | None:
    """The first day, in the search order, that is free and can hold the simulation,
    round by round: each round skips its own days."""
    for avoided in rounds:
        for position in order:
            index = candidates[position]
            if (
                index not in kept
                and index not in avoided
                and index in allowed
                and _holds_simulation(days[index], simulation)
            ):
                return index
    return None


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


def _fill_day(context: _Context, progress: _Progress, day: _Day, pass_: _Pass) -> None:
    """The day's simulation the pass offers first, then the rest by deadline. After each
    task it places, the search starts over: that task may make others ready. A day
    whose budget is under the smallest item takes nothing (context.smallest_item)."""
    if day.left < min(context.smallest_item, MIN_PART_MINUTES):
        return
    _place_simulation(context, progress, day, pass_)
    while (choice := _next_task(context, progress, day, pass_)) is not None:
        task, minutes = choice
        _place(context, progress, day, task, minutes)


def _fill_day_paced(context: _Context, progress: _Progress, day: _Day) -> None:
    """The paced pass on one day (step 10 of S47): the day's kept simulation first, then
    what is due, exam by exam (_next_due), until nothing is; and then, on a day still
    empty, one task that is ready (_fill_empty_day). A day whose budget is under the
    smallest item takes nothing (context.smallest_item)."""
    if day.left < min(context.smallest_item, MIN_PART_MINUTES):
        return
    _place_simulation(context, progress, day, _Pass.PACED)
    # The loop ends: every choice is a task with no item on this day yet (_is_candidate
    # wants a task not placed at all, _next_part one the day does not hold) and at least
    # a minute, and placing it gives the task an item here; so a day takes at most one
    # choice per todo task.
    while (choice := _next_due(context, progress, day)) is not None:
        task, minutes, by_line = choice
        _place(context, progress, day, task, minutes)
        if by_line:
            progress.lined.add((day.index, task.id))
    _fill_empty_day(context, progress, day)


def _fill_empty_day(context: _Context, progress: _Progress, day: _Day) -> None:
    """No empty day (step 12 of S47): a day the paced pass left empty, where no fixed
    block took minutes (its limit is the daily budget), takes the first kept task that
    is ready and goes in, exam by exam in rank order: learning, then practice (on a day
    after its prerequisite's last day), then a final review on a day of its zone. One
    task only, whose line has not reached it yet: the lines catch up on the next days."""
    if day.items or day.limit != context.daily:
        return
    for exam in context.exams:
        for cls in (_Class.LEARN, _Class.PRACTICE, _Class.FINAL):
            if cls is _Class.FINAL and day.index < context.final_from.get(
                exam.exam_id, len(context.dates)
            ):
                continue  # a final review never comes before its zone
            choice = _first_fitting(
                context, progress, day, exam.by_class[cls], strict=cls is _Class.PRACTICE
            )
            if choice is not None:
                task, minutes = choice
                _place(context, progress, day, task, minutes)
                return


def _next_due(context: _Context, progress: _Progress, day: _Day) -> tuple[Task, int, bool] | None:
    """The first kept task that has minutes to place today in the paced pass, exam by
    exam in rank order: the exam's ready reviews, its started multi-day tasks, what its
    kept simulations wait for (_pull_for_simulations), a ready recall, and then the
    learning, final review and practice that their lines reached. Practice goes only on
    a day after its prerequisite's last day, so a topic's learning and practice meet on
    two days. The flag says whether a pace line placed the task (_due), not a pull."""
    for exam in context.exams:
        choice = (
            _first_fitting(context, progress, day, exam.reviews[_Tier.KEPT])
            or _next_part(context, progress, day, exam.exam_id)
            or _pull_for_simulations(context, progress, day, exam)
            or _first_fitting(context, progress, day, exam.by_class[_Class.RECALL])
        )
        if choice is not None:
            return (*choice, False)
        for cls in (_Class.LEARN, _Class.FINAL, _Class.PRACTICE):
            due = _due(context, progress, day, exam, cls)
            if due is not None:
                return due
    return None


def _due(
    context: _Context, progress: _Progress, day: _Day, exam: _ExamTasks, cls: _Class
) -> tuple[Task, int, bool] | None:
    """The exam's next task of the class, with its minutes today, if the class's line
    reached it; the flag is False for a task it pulled.

    The next task is the first in order that is ready and goes in today. With done the
    minutes of the class placed so far, and m what it would place today, it is due when
    done is 0 and the line is above 0, or when 2 * done + m <= 2 * line: the line
    reached its middle. Otherwise the class waits for a later day; it does not try a
    smaller task. (A rule of "while behind the line" pulls each task to the start of
    its stretch, and the last one ends well before the zone does.)

    A task the line reached (its whole minutes pass the same test) that waits only for
    a prerequisite not finished yet pulls the head of its chain (_pull): what a task
    whose turn came waits for comes first. The practice line does not pull learning,
    which keeps its own, faster line. When nothing is pulled, the next task of the
    class is tried, as for any task that is not ready.

    A learn the line places stays within the day's cap on new material (_over_new_cap)
    while the line is not behind it: only when done + m > line, so learning on pace or
    ahead of it. When it would go over the cap, the next learn that fits is tried, as for
    a task that does not go in. A learn the line is already past (done + m <= line) is
    not held back, and what a line pulls is not capped: something waits for both."""
    line = context.lines.get((exam.exam_id, cls))
    if line is None:
        return None
    reached = line[day.index]
    done = progress.class_minutes.get((exam.exam_id, cls), 0)
    if done >= reached:
        return None
    strict = cls is _Class.PRACTICE
    for task in exam.by_class[cls]:
        if _is_blocked(context, progress, day, task) and (
            done == 0 or 2 * done + task.estimated_minutes <= 2 * reached
        ):
            pulled = _pull(context, progress, day, task)
            if pulled is not None and not (
                cls is _Class.PRACTICE and _CLASS.get(pulled[0].kind) is _Class.LEARN
            ):
                return (*pulled, False)
        if not _is_candidate(context, progress, day, task, strict=strict):
            continue
        minutes = _fitting_minutes(context, day, task)
        if not minutes:
            continue
        if done > 0 and 2 * done + minutes > 2 * reached:
            return None
        if done + minutes > reached and _over_new_cap(context, day, task, minutes):
            continue  # the cap is room: a later, shorter learn may still go in
        return task, minutes, True
    return None


def _over_new_cap(context: _Context, day: _Day, task: Task, minutes: int) -> bool:
    """Whether a learn of these minutes would take the day's new material over its cap
    (NEW_MATERIAL_DAY_PERCENT of its capacity), when NEW_MATERIAL_CAP_ENABLED.

    Only a pace line follows it (_due), and only for a learn the line is not behind
    (done + m > line): never for the first item of a day, a pull, a part of a started
    task, or a later pass. The rescue pass ignores it, but that does not make it free:
    a learn it holds back sits later, and its dependents (practice, simulation chains,
    recalls with gaps) can run out of days. Measured on the 200 realistic boards, it
    still reports core work the fill without it places, hence off by default."""
    return (
        NEW_MATERIAL_CAP_ENABLED
        and task.kind is TaskKind.LEARN
        and bool(day.items)
        and day.new + minutes > context.new_cap[day.index]
    )


def _is_blocked(context: _Context, progress: _Progress, day: _Day, task: Task) -> bool:
    """Whether the task would be a candidate today but for its prerequisite, which is
    not finished yet.

    The conditions of a candidate are written three times: here (minus the prerequisite),
    in _is_candidate, and inlined in _first_fitting. A change to one of them must be made
    in all three."""
    task_id = task.id
    prerequisite = context.prerequisite.get(task_id)
    return (
        prerequisite is not None
        and prerequisite not in progress.finished
        and task_id not in progress.placed
        and (not progress.excluded or task_id not in progress.excluded)
        and day.index in context.allowed[task_id]
    )


def _pending(context: _Context, progress: _Progress, task: Task) -> list[Task]:
    """The unfinished tasks up the chain the task waits for, nearest first."""
    chain: list[Task] = []
    seen: set[UUID] = set()
    node = context.dependencies.prerequisite.get(task.id)
    while node is not None and node not in seen and node not in progress.finished:
        seen.add(node)
        chain.append(context.by_id[node])
        node = context.dependencies.prerequisite.get(node)
    return chain


def _pull(context: _Context, progress: _Progress, day: _Day, task: Task) -> tuple[Task, int] | None:
    """The head of the chain the task waits for (the first unfinished task up it), with
    its minutes today, if it is kept, not a simulation, not a started multi-day task, a
    candidate today and goes in. It goes in apart from its own class's line, and
    without the day's wait of the paced practice and the day's cap on new material:
    something waits for it, and capping it would stall the chain."""
    chain = _pending(context, progress, task)
    if not chain:
        return None
    head = chain[-1]
    if (
        head.kind is TaskKind.SIMULATION
        or context.tier[head.id] is not _Tier.KEPT
        or head.id in progress.started
        or not _is_candidate(context, progress, day, head)
    ):
        return None
    minutes = _fitting_minutes(context, day, head)
    return (head, minutes) if minutes else None


def _pull_for_simulations(
    context: _Context, progress: _Progress, day: _Day, exam: _ExamTasks
) -> tuple[Task, int] | None:
    """What a kept simulation of the exam waits for, in time for its day: each kept
    simulation not placed yet that waits for a prerequisite pulls the head of its
    chain (_pull) from r - k on, r its reserved day and k the unfinished tasks of its
    chain (step 10 of S47)."""
    for reserved, simulation in context.simulations:
        if (
            simulation.exam_id != exam.exam_id
            or context.tier[simulation.id] is not _Tier.KEPT
            or simulation.id in progress.placed
        ):
            continue
        prerequisite = context.dependencies.prerequisite.get(simulation.id)
        if prerequisite is None or prerequisite in progress.finished:
            continue
        if day.index >= reserved - len(_pending(context, progress, simulation)):
            pulled = _pull(context, progress, day, simulation)
            if pulled is not None:
                return pulled
    return None


def _rescue_finals(context: _Context, progress: _Progress, active: Sequence[_Day]) -> None:
    """The kept final reviews the paced pass left, with no prerequisite and not
    multi-day, each on the latest day that holds it, from the heaviest topic (step 11
    of S47): they overflow back from the last phase, not to the start of the window.
    With rounds_yield, the round final reviews the rescue pass held back (Task 19)."""
    for exam in context.exams:
        for day in reversed(active):
            for task in reversed(exam.back_finals):
                if (
                    task.id not in context.dependencies.prerequisite
                    and task.id not in context.multi_day
                    and _is_candidate(context, progress, day, task)
                    and day.fits(task.estimated_minutes)
                ):
                    _place(context, progress, day, task, task.estimated_minutes)


def _place_simulation(context: _Context, progress: _Progress, day: _Day, pass_: _Pass) -> None:
    """At most one simulation a day, before anything else of the pass: tier by tier of
    those the pass offers (what is left of the earlier tiers first), the tier's one
    kept for today, or else its first whose day passed before it was ready."""
    for level in _OFFERED[pass_]:
        own = [
            (index, task) for index, task in context.simulations if context.tier[task.id] is level
        ]
        today = [task for index, task in own if index == day.index]
        waiting = [task for index, task in own if index < day.index]
        for task in (*today, *waiting):
            if _is_candidate(context, progress, day, task) and day.fits_simulation(
                task.estimated_minutes
            ):
                _place(context, progress, day, task, task.estimated_minutes)
                return


def _next_task(
    context: _Context, progress: _Progress, day: _Day, pass_: _Pass
) -> tuple[Task, int] | None:
    """The first task that has minutes to place today, exam by exam in rank order:
    the exam's ready reviews, then its started multi-day tasks (of any tier), then its
    other tasks.

    A pass offers its own tier and what is left of the tiers before it, those first:
    a task that an earlier pass left, or whose prerequisite finishes only in a later
    pass, is offered there too, so it is not reported while a day has room for it."""
    for exam in context.exams:
        choice = (
            _first_fitting(context, progress, day, exam.offered_reviews[pass_])
            or _next_part(context, progress, day, exam.exam_id)
            or _first_fitting(context, progress, day, exam.offered_others[pass_])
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
    if not progress.started or not _is_eligible(day, context.last_day[exam_id]):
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
    context: _Context,
    progress: _Progress,
    day: _Day,
    tasks: Sequence[Task],
    *,
    strict: bool = False,
) -> tuple[Task, int] | None:
    """The first of these tasks that is ready and goes in today, with its minutes
    (strict: see _is_ready).

    The same test as _is_candidate on each task, inlined, and from the first task of the
    list that is not placed (progress.skip): a placed task is never a candidate, and
    stays placed for the rest of the run (S47 Task 20)."""
    placed = progress.placed
    excluded = progress.excluded
    allowed = context.allowed
    index = day.index
    entry = progress.skip.get(id(tasks))
    first = entry[1] if entry is not None and entry[0] is tasks else 0
    count = len(tasks)
    while first < count and tasks[first].id in placed:
        first += 1
    progress.skip[id(tasks)] = (tasks, first)
    for position in range(first, count):
        task = tasks[position]
        task_id = task.id
        if (
            task_id in placed
            or (excluded and task_id in excluded)
            or index not in allowed[task_id]
            or not _is_ready(context, progress, task, index, strict=strict)
        ):
            continue
        minutes = _fitting_minutes(context, day, task)
        if minutes:
            return task, minutes
    return None


def _is_candidate(
    context: _Context, progress: _Progress, day: _Day, task: Task, *, strict: bool = False
) -> bool:
    """Whether the task may start today (strict: see _is_ready): not placed, not
    excluded, the day one it may start on (allowed: its exam's eligible days, after its
    after day, not held, none on a cycle), and ready."""
    task_id = task.id
    return (
        task_id not in progress.placed
        and (not progress.excluded or task_id not in progress.excluded)
        and day.index in context.allowed[task_id]
        and _is_ready(context, progress, task, day.index, strict=strict)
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


def _is_ready(
    context: _Context, progress: _Progress, task: Task, index: int, *, strict: bool = False
) -> bool:
    """Whether the task's prerequisite, if it has one, was completed at least as many
    calendar days before day index as the task waits: by that day for a task that
    waits none, on an earlier day for one that waits one. strict waits at least one."""
    prerequisite = context.prerequisite.get(task.id)
    if prerequisite is None:
        return True
    finished = progress.finished.get(prerequisite)
    if finished is None:
        return False
    wait = context.wait.get(task.id, 0)
    if strict:
        wait = max(wait, 1)
    return (context.dates[index] - context.dates[finished]).days >= wait


def _place(context: _Context, progress: _Progress, day: _Day, task: Task, minutes: int) -> None:
    day.add(
        DayItem(task_id=task.id, minutes=minutes, why=_why(context, progress, day, task)),
        simulation=task.kind is TaskKind.SIMULATION,
    )
    progress.passes.setdefault(day.index, []).append(progress.current)
    cls = _CLASS.get(task.kind)
    if cls is not None:
        key = (task.exam_id, cls)
        progress.class_minutes[key] = progress.class_minutes.get(key, 0) + minutes
    if task.kind is TaskKind.LEARN:
        day.new += minutes
    placed = progress.placed.get(task.id, 0) + minutes
    progress.placed[task.id] = placed
    last = max(progress.last.get(task.id, day.index), day.index)
    progress.last[task.id] = last
    if placed == task.estimated_minutes:
        progress.finished[task.id] = last
        progress.started.pop(task.id, None)
    else:
        progress.started.setdefault(task.id, task)


# The why of each kind that rules 1-4 of _why leave, custom aside (S47 Task 10).
_PHASE_WHY: Final[Mapping[TaskKind, WhyCode]] = MappingProxyType(
    {
        TaskKind.REVIEW: WhyCode.PHASE_LEARN,
        TaskKind.LEARN: WhyCode.PHASE_LEARN,
        TaskKind.PRACTICE: WhyCode.PHASE_PRACTICE,
        TaskKind.FINAL_REVIEW: WhyCode.PHASE_FINAL,
        TaskKind.SIMULATION: WhyCode.SIMULATION_SPREAD,
        TaskKind.SIMULATION_REVIEW: WhyCode.AFTER_SIMULATION,
    }
)


def _why(context: _Context, progress: _Progress, day: _Day, task: Task) -> BlockWhy | None:
    """Why the task's item is on the day (S47 Task 10), the first rule that applies:
    1. a task with a history block that was not done catches up (catch_up);
    2. the optional layer: layer 3 for a recall, else 2 (4 is kept for S51);
    3. a recall is a round (recall_round): its round, and the days since its direct
       prerequisite's last day, when that was placed in this run or holds it back
       (after); else None;
    4. the phase of the task's kind (simulation_spread and after_simulation for a
       simulation and its review); None for custom.
    A label only: it is read from the state, and never changes it."""
    if task.id in context.missed:
        return BlockWhy(code=WhyCode.CATCH_UP)
    if context.tier[task.id] is _Tier.OPTIONAL:
        return BlockWhy(code=WhyCode.OPTIONAL_LAYER, layer=3 if task.kind is TaskKind.RECALL else 2)
    if task.kind is TaskKind.RECALL:
        last = _prerequisite_last_day(context, progress, task)
        return BlockWhy(
            code=WhyCode.RECALL_ROUND,
            round=context.rounds.get(task.id, 1),
            days=None if last is None else (day.date - last).days,
        )
    code = _PHASE_WHY.get(task.kind)
    return None if code is None else BlockWhy(code=code)


def _prerequisite_last_day(context: _Context, progress: _Progress, task: Task) -> dt.date | None:
    """The last day of the task's direct prerequisite: the latest of the day its parts in
    this run finished on and the day of its blocks that hold the task back (after is
    that day plus the task's wait less one; see FixedState.after); None with neither."""
    days: list[dt.date] = []
    prerequisite = context.dependencies.prerequisite.get(task.id)
    if prerequisite is not None and prerequisite in progress.finished:
        days.append(context.dates[progress.finished[prerequisite]])
    waits_past = context.after.get(task.id)
    if waits_past is not None:
        days.append(waits_past - dt.timedelta(days=max(0, task.gap_days - 1)))
    return max(days, default=None)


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
    if not eligible and task.exam_id not in context.days_without_busy:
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
