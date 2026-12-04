"""The planner's entry point: assign days, pack them into blocks, report shortfalls.

A plan settles (S47 Task 8): plan() plans again around its own blocks, as a replan of
them would, until nothing more goes in. A single assignment places a task whole or not
at all, while the blocks that stay make a task multi-day (it goes in parts into what is
left of each day); without settling, a replan right after a plan would place minutes
that the plan reported. The core work settles before the optional layer is offered, so
optional work never takes the leftovers that split core work needs.
"""

import datetime as dt
from collections import defaultdict
from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import replace
from functools import partial
from typing import Final
from uuid import UUID, uuid5

from app.domain.planner.assign import assign_days, find_round_work
from app.domain.planner.availability import (
    StudyCalendar,
    date_finder,
    hour_window,
    start_minute,
    window_of,
)
from app.domain.planner.dependencies import optional_layer, recall_rounds, resolve_dependencies
from app.domain.planner.fixed import (
    BlockRole,
    FixedState,
    block_role,
    check_blocks,
    fixed_state,
    missed_tasks,
)
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    BlockStatus,
    BlockWhy,
    DayAssignment,
    DayPlan,
    Exam,
    ExamShortfall,
    ExistingBlock,
    FillFallback,
    PlannedBlock,
    PlanResult,
    Profile,
    StudyDay,
    Task,
    TaskKind,
    TaskStatus,
    Unscheduled,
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
# And only when the minutes it saves pay for the blocks of that plan it moves (removes
# to place again or not at all): this many core minutes for each (S48 Task 5). 0 is the
# rule of S47: the blocks moved do not count. A value other than 0 must update the
# property test_replan_is_never_worse_than_a_fresh_plan (tests/planner/test_replan_properties.py).
FRESH_MIN_GAIN_PER_MOVE: Final = 0
# The namespace of the ids _board_with derives for new blocks.
_BOARD_NAMESPACE: Final = UUID("5ab1e4a7-0f4e-4c47-9d3b-2c1a7e6b0d47")
# The kinds that never fall: the guard of plan() (_prefer_base) compares the minutes of
# these that each settled fill reports.
_NEVER_FALL: Final = frozenset(
    (
        TaskKind.REVIEW,
        TaskKind.LEARN,
        TaskKind.SIMULATION,
        TaskKind.SIMULATION_REVIEW,
        TaskKind.CUSTOM,
    )
)


def plan(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    *,
    keep_valid: bool = False,
    keep_optional: bool = True,
    _spread: bool = True,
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

    The plan settles (step 16 of S47, see `_settled`): what a replan of its blocks
    would add, it adds, and its report is the one that replan would give. The work
    spreads over each exam's phases; when the settled spread plan reports core work,
    the settled plan without spread is taken instead if it reports none, or fewer
    minutes of the kinds that never fall (the guard of step 15a, `_prefer_base`), and
    fallback says which. Before the guard takes it, when round work is left to plan
    (S47 Task 19), the settled spread in which the rounds yield (rounds_yield, see
    `assign_days`) is tried, and taken (fallback ROUNDS_YIELD) when it reports no core
    work or the guard would not prefer the plain plan to it either; so N5 still holds.
    Without keep_valid, the plan ends with the release of step 17.2 (see `_fresh`): its
    new optional blocks make room for the core work it reports, as a replan would.
    _spread=False plans without spread and without that release (for tests and
    measures). The shortfalls are worked out once, from the settled report.
    """
    # The blocks are checked before the calendar is built, so that input that is invalid
    # in two ways reports the blocks first.
    check_blocks(existing_blocks)
    layer = optional_layer(tasks)
    calendar = StudyCalendar(profile, exams, now)

    def run(paced: Profile) -> _Planned:
        args = (paced, exams, tasks, existing_blocks, now)
        if not keep_valid and _spread:
            return _fresh(*args, layer, calendar)
        return _plan(
            *args,
            keep_valid=keep_valid,
            keep_optional=keep_optional,
            spread=_spread,
            calendar=calendar,
        )

    result, shortfalls = _pace_guard(profile, layer, run)
    return replace(result, shortfalls=shortfalls())


# A plan without its shortfalls, and what works them out (see `_plan`).
_Planned = tuple[PlanResult, Callable[[], tuple[ExamShortfall, ...]]]


def _pace_guard(
    profile: Profile, layer: Collection[UUID], run: Callable[[Profile], _Planned]
) -> _Planned:
    """The guard of the pace (S48), at the top of plan() and replan() only: run is the
    whole call at a given profile.

    The promise is that the pace never costs core study minutes. Core work over the
    pace takes the optional work's room (OVER_PACE in assign_days), but greedy filling
    is not monotonic, and a smaller core budget can leave more core minutes out. When
    the plan at the profile's pace reports more core minutes than the plan at pace 100,
    the plan at pace 100 is taken (fallback FULL_PACE). Another core task reported for
    the same minutes is not a loss, and the paced plan stays. The plan at pace 100 is
    made only when the paced plan reports core work."""
    planned = run(profile)
    if profile.pace_percent >= 100:
        return planned
    core = _core_minutes(planned[0], layer)
    if not core:
        return planned
    full = run(replace(profile, pace_percent=100))
    if core > _core_minutes(full[0], layer):
        return replace(full[0], fallback=FillFallback.FULL_PACE), full[1]
    return planned


def _fresh(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    layer: Collection[UUID],
    calendar: StudyCalendar,
) -> tuple[PlanResult, Callable[[], tuple[ExamShortfall, ...]]]:
    """The fresh plan, without its shortfalls (see `_plan`): every candidate block
    removed, and then the optional layer's new blocks make room for the core work it
    reports (`_release_optional`), as a replan of it would.

    The release is part of settling: the capacity rule is not monotonic, so an optional
    block can let core work in (a simulation that takes a small window takes its window
    reserve with it), and then itself stand where core work the plan reports would go.
    Without the release, a replan right after the plan would make it (N4). plan() returns
    this plan, and replan() compares its own with it (step 17.3)."""
    return _release_optional(
        profile,
        exams,
        tasks,
        existing_blocks,
        now,
        _plan(
            profile,
            exams,
            tasks,
            existing_blocks,
            now,
            keep_valid=False,
            keep_optional=True,
            spread=True,
            calendar=calendar,
        ),
        layer,
        calendar,
    )


def _plan(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    *,
    keep_valid: bool,
    keep_optional: bool,
    spread: bool,
    calendar: StudyCalendar,
) -> tuple[PlanResult, Callable[[], tuple[ExamShortfall, ...]]]:
    """plan() without its shortfalls, and what works them out (S47 Task 20).

    The shortfalls are the costly part of a plan (a sweep of up to 31 assignments), and
    replan() compares several plans but returns one: it works out the shortfalls only of
    the plan it returns, from the same input that plan was made with, so they are those
    plan() would give. The result's shortfalls field is empty.

    calendar (of profile, exams and now) gives every assignment and validity check of the
    call the study days and dates once (see `StudyCalendar`); it changes nothing else.

    The blocks are not checked here (nor in `_round`): they are those of an entry point
    that checked them (plan, replan), or a board the planner built (`_board_with`).
    """
    # The layer of the input tasks, once for every assignment: what the fixed blocks
    # leave of the tasks could make an optional prerequisite of a covered task look
    # optional.
    layer = optional_layer(tasks)
    args = (profile, exams, tasks, existing_blocks, now)
    result, state, held = _settled(
        *args, keep_valid, keep_optional, layer, spread=spread, calendar=calendar
    )
    if spread:
        kinds = {task.id: task.kind for task in tasks}
        spread_core, spread_fixed = _reported(result, layer, kinds)
        if spread_core:
            # Greedy filling is not monotonic: spreading changes which task is reported
            # when one must be, and only a comparison makes sure it never makes a report.
            base, _, _ = _settled(
                *args, keep_valid, keep_optional, layer, spread=False, calendar=calendar
            )
            base_core, base_fixed = _reported(base, layer, kinds)
            if _prefer_base(spread_core, spread_fixed, base_core, base_fixed):
                # Never silent: the result says which condition chose the plain fill.
                result = replace(
                    base,
                    fallback=(
                        FillFallback.BASE_REPORTS_NONE
                        if base_core == 0
                        else FillFallback.BASE_REPORTS_LESS_FIXED
                    ),
                )
                if _has_round_work(state.tasks, layer):
                    yielded, _, _ = _settled(
                        *args,
                        keep_valid,
                        keep_optional,
                        layer,
                        spread=True,
                        rounds_yield=True,
                        calendar=calendar,
                    )
                    yielded_core, yielded_fixed = _reported(yielded, layer, kinds)
                    if yielded_core == 0 or not _prefer_base(
                        yielded_core, yielded_fixed, base_core, base_fixed
                    ):
                        result = replace(yielded, fallback=FillFallback.ROUNDS_YIELD)
    return result, partial(
        _shortfalls,
        profile,
        exams,
        state,
        now,
        result.unscheduled,
        held,
        layer,
        spread=spread,
        calendar=calendar,
    )


def _round(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    *,
    keep_valid: bool,
    keep_optional: bool,
    layer: Collection[UUID],
    with_optional: bool,
    spread: bool,
    rounds_yield: bool = False,
    with_rounds: bool = True,
    calendar: StudyCalendar | None = None,
) -> tuple[PlanResult, FixedState, dict[UUID, frozenset[dt.date]]]:
    """One assignment of what the blocks that stay leave, packed: a round of plan() before
    it settles, with no guard and no shortfalls. Without with_optional the optional layer
    is not offered, and its tasks are not in the report. With the state and the held days
    of the blocks that stay, which the shortfalls are worked out from. rounds_yield goes
    to the assignment (see `assign_days`); without with_rounds the core round work is not
    offered, and its tasks are not in the report (stage 1a of `_settled`). calendar only
    saves work (see `_plan`)."""
    start = start_minute(now)
    roles = [(block, block_role(block, start)) for block in existing_blocks]
    stays: set[UUID] = set()  # only tested for membership
    if keep_valid:
        released = frozenset() if keep_optional else layer
        stays = {
            block.id
            for block in valid_blocks(
                profile, exams, tasks, existing_blocks, now, calendar=calendar
            )
            if block.task_id not in released
        }
    fixed = [block for block, role in roles if role is BlockRole.FIXED or block.id in stays]
    state = fixed_state(profile, tasks, fixed, start, calendar=calendar)
    held = _held(profile, tasks, fixed, calendar)
    offered = (
        state
        if with_optional
        else replace(state, tasks=tuple(task for task in state.tasks if task.id not in layer))
    )
    if not with_rounds:
        held_back = find_round_work(state.tasks, layer)
        offered = replace(
            offered, tasks=tuple(task for task in offered.tasks if task.id not in held_back)
        )
    assignment = _assign(
        profile,
        exams,
        offered,
        now,
        held,
        layer,
        spread=spread,
        missed=missed_tasks(existing_blocks, start),
        rounds=recall_rounds(tasks),
        rounds_yield=rounds_yield,
        calendar=calendar,
    )
    placed = pack_assignment(state.tasks, assignment, profile, exams)
    result = PlanResult(
        blocks=number_parts(tasks, fixed, placed),
        removed=tuple(
            block.id
            for block, role in roles
            if role is BlockRole.CANDIDATE and block.id not in stays
        ),
        unscheduled=assignment.unscheduled,
        warnings=assignment.warnings,
        shortfalls=(),
    )
    return result, state, held


def _settled(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    keep_valid: bool,
    keep_optional: bool,
    layer: Collection[UUID],
    *,
    spread: bool,
    rounds_yield: bool = False,
    calendar: StudyCalendar | None = None,
) -> tuple[PlanResult, FixedState, dict[UUID, frozenset[dt.date]]]:
    """Step 16 of S47: the plan that settles, the core work first. With the state and
    held days of its first round (what the input's blocks that stay leave). Every round
    assigns with the same spread and rounds_yield.

    Stage 1 assigns without the optional layer, and plans again around its own blocks
    (`_settle`) until no core block goes in. Stage 2, only when some optional work is
    left to plan, offers the optional layer around everything already placed, and
    again until no block goes in. The candidate blocks that stay in the first round
    stay in every round, since a later round keeps every valid block.

    With rounds_yield (fix round 1 of S47 Task 19), stage 1 is two: 1a assigns and
    settles without the round work (`_has_round_work`), so the list settles as the
    list alone does when every final review is round work (its whole tasks go in parts
    into the leftovers); 1b offers the
    round work around everything placed, and again until no block goes in. Otherwise
    the round work placed in the first round would take the leftovers the list claims
    only when it settles.
    """

    def again(
        with_optional: bool, with_rounds: bool = True
    ) -> Callable[[Sequence[ExistingBlock]], PlanResult]:
        def round_on(board: Sequence[ExistingBlock]) -> PlanResult:
            return _round(
                profile,
                exams,
                tasks,
                board,
                now,
                keep_valid=True,
                keep_optional=True,
                layer=layer,
                with_optional=with_optional,
                spread=spread,
                rounds_yield=rounds_yield,
                with_rounds=with_rounds,
                calendar=calendar,
            )[0]

        return round_on

    result, state, held = _round(
        profile,
        exams,
        tasks,
        existing_blocks,
        now,
        keep_valid=keep_valid,
        keep_optional=keep_optional,
        layer=layer,
        with_optional=False,
        spread=spread,
        rounds_yield=rounds_yield,
        with_rounds=not rounds_yield,
        calendar=calendar,
    )
    if result.unscheduled:
        result = _settle(existing_blocks, result, again(False, not rounds_yield))
    if rounds_yield and _has_round_work(state.tasks, layer):
        result = _settle(existing_blocks, result, again(False), offer=True)
    if any(task.id in layer for task in state.tasks):
        result = _settle(existing_blocks, result, again(True), offer=True)
    return result, state, held


def _settle(
    existing_blocks: Sequence[ExistingBlock],
    result: PlanResult,
    again: Callable[[Sequence[ExistingBlock]], PlanResult],
    *,
    offer: bool = False,
) -> PlanResult:
    """Plan again on the board with the result (`_board_with`), keeping every valid
    block, while the result reports work (once more with offer, whatever it reports).

    A round that adds no block ends it, and its report replaces the result's: that is
    the report a replan of the result would give. A round that removes a block ends it
    too, and the result keeps its blocks (it should not happen: every block the planner
    places is valid); what the round reported or placed is added to the report, so the
    work of that round does not vanish from it. Otherwise the result takes the round's
    blocks and report: the ids derived for the board's new blocks go back to None (their
    why stays), and removed and warnings stay those of the first round.

    It ends: a round that goes on keeps every block before it and places at least one
    more task, whole (a task is placed whole or reported, never in part), so that task
    leaves the report for good; and the report is finite.
    """
    original = {block.id for block in existing_blocks}
    while offer or result.unscheduled:
        offer = False
        board = _board_with(existing_blocks, result)
        round_ = again(board)
        if round_.removed:
            return replace(result, unscheduled=_with_dropped(result, round_))
        if all(block.block_id is not None for block in round_.blocks):
            return replace(result, unscheduled=round_.unscheduled)
        whys = _new_whys(result)
        result = replace(
            result,
            blocks=tuple(
                block
                if block.block_id is None or block.block_id in original
                else replace(block, block_id=None, why=whys.get((block.task_id, block.interval)))
                for block in round_.blocks
            ),
            unscheduled=round_.unscheduled,
        )
    return result


def _with_dropped(result: PlanResult, round_: PlanResult) -> tuple[Unscheduled, ...]:
    """The report of the result when a round that removed a block is not taken: what the
    round reports, and what it placed, are reported too (a task of the round that the
    result neither places nor reports would be lost)."""
    reported = {item.task_id for item in result.unscheduled}
    extra = [item for item in round_.unscheduled if item.task_id not in reported]
    reported.update(item.task_id for item in extra)
    dropped: dict[UUID, int] = defaultdict(int)
    for block in round_.blocks:
        if block.block_id is None and block.task_id not in reported:
            dropped[block.task_id] += block.interval.minutes
    extra.extend(
        Unscheduled(task_id=task_id, minutes=minutes, reason=UnscheduledReason.NOT_ENOUGH_TIME)
        for task_id, minutes in dropped.items()
    )
    return (*result.unscheduled, *extra)


def _reported(
    result: PlanResult, layer: Collection[UUID], kinds: Mapping[UUID, TaskKind]
) -> tuple[int, int]:
    """The core minutes in the report (every task but the optional layer), and of those
    the minutes of the kinds that never fall."""
    core = [item for item in result.unscheduled if item.task_id not in layer]
    return (
        sum(item.minutes for item in core),
        sum(item.minutes for item in core if kinds[item.task_id] in _NEVER_FALL),
    )


def _has_round_work(tasks: Sequence[Task], layer: Collection[UUID]) -> bool:
    """Whether the tasks have round work (`find_round_work`, S47 Task 19): only then can
    the rounds yield."""
    return bool(find_round_work(tasks, layer))


def _prefer_base(spread_core: int, spread_fixed: int, base_core: int, base_fixed: int) -> bool:
    """Whether the settled plan without spread replaces the settled spread one, which
    reports core work: when it reports none, or fewer minutes of the kinds that never
    fall (fixed). One task that may fall reported for another is the trade spreading
    makes, and stays."""
    return base_core == 0 or base_fixed < spread_fixed


def replan(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
) -> PlanResult:
    """The plan that keeps valid blocks in place (step 17 of S47).

    Every plan it compares is settled (plan()), so a replan of its result at the same
    now, with nothing changed, adds nothing, moves nothing and gives the same report
    (N4; chapter 5, section 8 of the S47 plan).

    1. The stable plan: plan with keep_valid.
    2. While core work is in the report and the board with the plan has a candidate
       block of the optional layer, those blocks make room: the plan of that board
       with keep_valid and without keep_optional is taken when it reports strictly
       fewer core minutes. No threshold: an optional block goes before a core task
       is reported (see `_release_optional`).
    3. If core work is still in the report, the fresh plan (plan() of the input, step
       2 included, see `_fresh`) replaces the plan only when it saves enough (see
       `_fresh_wins`).

    The release works on the board with the plan so far, so its last check is the
    one a replan of the result makes again; the fresh plan does not depend on the
    candidate blocks, so it is the same in that replan too.
    """
    check_blocks(existing_blocks)
    layer = optional_layer(tasks)
    # One calendar for every plan of the call: they share the hours, exams and now.
    calendar = StudyCalendar(profile, exams, now)

    def run(paced: Profile) -> _Planned:
        args = (paced, exams, tasks, existing_blocks, now)
        chosen, shortfalls = _release_optional(
            *args,
            _plan(*args, keep_valid=True, keep_optional=True, spread=True, calendar=calendar),
            layer,
            calendar,
        )
        chosen_core = _core_minutes(chosen, layer)
        # When not even a fresh plan that reports nothing would win, it is not made (it
        # costs a settled plan and its release, and could not change the result).
        if chosen_core and _fresh_wins(chosen_core, 0, 0):
            fresh = _fresh(*args, layer, calendar)
            moved = len(set(fresh[0].removed) - set(chosen.removed))
            if _fresh_wins(chosen_core, _core_minutes(fresh[0], layer), moved):
                chosen, shortfalls = fresh
        return chosen, shortfalls

    chosen, shortfalls = _pace_guard(profile, layer, run)
    # Only the plan returned has its shortfalls worked out (S47 Task 20, see _plan).
    return replace(chosen, shortfalls=shortfalls())


def _release_optional(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing_blocks: Sequence[ExistingBlock],
    now: dt.datetime,
    planned: tuple[PlanResult, Callable[[], tuple[ExamShortfall, ...]]],
    layer: Collection[UUID],
    calendar: StudyCalendar,
) -> tuple[PlanResult, Callable[[], tuple[ExamShortfall, ...]]]:
    """Step 17.2: the optional layer's candidate blocks make room for the core work
    that chosen reports, as long as that reports strictly fewer core minutes.

    Each round plans the board with chosen (`_board_with`) with keep_valid and
    without keep_optional, and the result is told in terms of existing_blocks: the
    removed blocks add up, and a block that is not in existing_blocks is new, with the
    why it had in chosen. Core minutes go down in every round, so this ends.

    planned and the return are a plan without its shortfalls and what works them out
    (`_plan`): the shortfalls of the round taken last.
    """
    chosen, shortfalls = planned
    original = {block.id for block in existing_blocks}
    start = start_minute(now)
    while (core := _core_minutes(chosen, layer)) > 0:
        board = _board_with(existing_blocks, chosen)
        if not any(
            block.task_id in layer and block_role(block, start) is BlockRole.CANDIDATE
            for block in board
        ):
            break
        again, again_shortfalls = _plan(
            profile,
            exams,
            tasks,
            board,
            now,
            keep_valid=True,
            keep_optional=False,
            spread=True,
            calendar=calendar,
        )
        if _core_minutes(again, layer) >= core:
            break
        shortfalls = again_shortfalls
        removed = {*chosen.removed, *again.removed}
        whys = _new_whys(chosen)
        chosen = replace(
            again,
            blocks=tuple(
                block
                if block.block_id is None or block.block_id in original
                else replace(block, block_id=None, why=whys.get((block.task_id, block.interval)))
                for block in again.blocks
            ),
            removed=tuple(block.id for block in existing_blocks if block.id in removed),
        )
    return chosen, shortfalls


def _new_whys(result: PlanResult) -> dict[tuple[UUID, Interval], BlockWhy | None]:
    """(task, interval) -> the why of each of the result's new blocks. A round on the
    board with the result (`_board_with`) sees them as blocks that stay, with None; this
    gives them back the why they were placed with."""
    return {
        (block.task_id, block.interval): block.why
        for block in result.blocks
        if block.block_id is None
    }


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


def _fresh_wins(chosen_core: int, fresh_core: int, moved: int) -> bool:
    """Whether the fresh plan saves enough core minutes to replace the chosen plan: at
    least FRESH_MIN_GAIN_MINUTES and FRESH_MIN_GAIN_PERCENT of the chosen plan's, and
    FRESH_MIN_GAIN_PER_MOVE for each block of the chosen plan that it moves: moved
    counts the existing blocks the chosen plan keeps and the fresh plan removes (the
    chosen plan's new blocks are on no calendar yet). A repack that saves a few tens of
    minutes would move the whole board."""
    gain = chosen_core - fresh_core
    return (
        gain >= FRESH_MIN_GAIN_MINUTES
        and 100 * gain >= FRESH_MIN_GAIN_PERCENT * chosen_core
        and gain >= FRESH_MIN_GAIN_PER_MOVE * moved
    )


def _core_minutes(result: PlanResult, layer: Collection[UUID]) -> int:
    """The minutes in the report of the core layer: every task but the optional layer."""
    return sum(item.minutes for item in result.unscheduled if item.task_id not in layer)


def _held(
    profile: Profile,
    tasks: Sequence[Task],
    fixed: Sequence[ExistingBlock],
    calendar: StudyCalendar | None = None,
) -> dict[UUID, frozenset[dt.date]]:
    """Split task -> the study days of its blocks that stay, which it then skips."""
    date_of = date_finder(profile, calendar)
    split = {task.id for task in tasks if task.bite_minutes is not None}
    days: dict[UUID, set[dt.date]] = defaultdict(set)
    for block in fixed:
        if block.task_id in split:
            days[block.task_id].add(date_of(block.interval.start))
    return {task_id: frozenset(dates) for task_id, dates in days.items()}


def _assign(
    profile: Profile,
    exams: Sequence[Exam],
    state: FixedState,
    now: dt.datetime,
    held: Mapping[UUID, frozenset[dt.date]],
    layer: Collection[UUID],
    *,
    spread: bool = True,
    missed: Collection[UUID] = (),
    rounds: Mapping[UUID, int] | None = None,
    rounds_yield: bool = False,
    calendar: StudyCalendar | None = None,
) -> DayAssignment:
    """Assign what the fixed blocks leave, around them, with the optional layer of
    the input tasks, and with spread: a whole plan spreads the work over the exam's
    days, and when time is short the least important core work is what falls. The
    busy time is that of the blocks, so an exam whose days they fill is not reported
    as having no study days.

    The split tasks skip their held days. When that leaves anything unscheduled
    (the held days may have pushed another task out), the whole assignment runs
    again without held. When a split task is still unscheduled, it runs once more
    with those tasks' bites ignored. Each rerun wins only with fewer unscheduled
    minutes (the earlier run on a tie): a split may cost a bite its own day or its
    size, never a task its place (review of S44). A board without a split task
    runs once, as before.

    missed and rounds only label the items, and rounds_yield is the fill in which the
    round work yields (see assign_days).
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
            spread=spread,
            busy_is_blocks=True,
            missed=missed,
            rounds=rounds,
            rounds_yield=rounds_yield,
            calendar=calendar,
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
    tasks: Sequence[Task],
    assignment: DayAssignment,
    profile: Profile | None = None,
    exams: Sequence[Exam] = (),
) -> list[tuple[UUID, Interval, BlockWhy | None]]:
    """The assigned days packed into timed intervals, as (task_id, interval, why) in day
    order: each part has the why of its day's item (a task has one item a day).

    tasks are the tasks that were assigned (what the fixed blocks leave of them). With
    a profile that has a preferred window (S48), each day packs its high-focus items
    into its first window that starts in it (`pack_day`). With the profile and exams
    that have a start time (S48), a day's simulation goes into the window of its exam's
    hour when the day fits that way (`_exam_window`).
    """
    tasks_by_id = {task.id: task for task in tasks}
    start_times = {exam.id: exam.start_time for exam in exams}
    prerequisite = resolve_dependencies(tasks).prerequisite
    placed: list[tuple[UUID, Interval, BlockWhy | None]] = []
    for day_plan in assignment.days:
        if not day_plan.items:
            continue
        whys = {item.task_id: item.why for item in day_plan.items}
        placed.extend(
            (task_id, interval, whys[task_id])
            for task_id, interval in pack_day(
                day_plan.day,
                day_plan.items,
                tasks_by_id,
                prerequisite,
                preferred=_preferred(profile, day_plan.day),
                exam_window=_exam_window(profile, day_plan, tasks_by_id, start_times),
            )
        )
    return placed


def _exam_window(
    profile: Profile | None,
    day_plan: DayPlan,
    tasks: Mapping[UUID, Task],
    start_times: Mapping[UUID, dt.time | None],
) -> Interval | None:
    """The day's first window that starts in the study window of the hour its
    simulation's exam starts at, if the day has a simulation and the exam a start time."""
    if profile is None:
        return None
    simulation = next(
        (
            tasks[item.task_id]
            for item in day_plan.items
            if tasks[item.task_id].kind is TaskKind.SIMULATION
        ),
        None,
    )
    if simulation is None:
        return None
    start_time = start_times.get(simulation.exam_id)
    if start_time is None:
        return None
    hour = hour_window(start_time)
    if hour is None:
        return None
    return next((w for w in day_plan.day.windows if window_of(profile, w.start) is hour), None)


def _preferred(profile: Profile | None, day: StudyDay) -> Interval | None:
    """The day's first window that starts in the profile's preferred window, if any."""
    if profile is None or profile.preferred_window is None:
        return None
    return next(
        (w for w in day.windows if window_of(profile, w.start) is profile.preferred_window),
        None,
    )


def number_parts(
    tasks: Sequence[Task],
    fixed: Sequence[ExistingBlock],
    placed: Sequence[tuple[UUID, Interval, BlockWhy | None]],
) -> tuple[PlannedBlock, ...]:
    """The fixed blocks of the todo tasks and the new blocks, by (start, end); each
    task's blocks are numbered 1..n in that order. A fixed block keeps its id and its
    pinned flag, and has no why (it stays where it is); a new block is not pinned and
    has the why it was placed with."""
    todo = {task.id for task in tasks if task.status is TaskStatus.TODO}
    entries: list[tuple[UUID, Interval, UUID | None, bool, BlockWhy | None]] = [
        (block.task_id, block.interval, block.id, block.pinned, None)
        for block in fixed
        if block.task_id in todo
    ]
    entries.extend((task_id, interval, None, False, why) for task_id, interval, why in placed)
    # sorted() is stable, so equal intervals keep the order above.
    ordered = sorted(entries, key=lambda entry: (entry[1].start, entry[1].end))
    counts: dict[UUID, int] = defaultdict(int)
    for task_id, *_ in ordered:
        counts[task_id] += 1
    seen: dict[UUID, int] = defaultdict(int)
    blocks: list[PlannedBlock] = []
    for task_id, interval, block_id, pinned, why in ordered:
        seen[task_id] += 1
        blocks.append(
            PlannedBlock(
                task_id=task_id,
                interval=interval,
                part_index=seen[task_id],
                part_count=counts[task_id],
                block_id=block_id,
                pinned=pinned,
                why=why,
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
    unscheduled: Sequence[Unscheduled],
    stuck: frozenset[UUID],
    layer: Collection[UUID],
) -> dict[UUID, int]:
    """Exam -> minutes left unscheduled, tasks stuck on a cycle and the optional layer
    excepted: optional work that does not fit is no shortfall, but an optional task
    that a core task waits for is."""
    exam_of = {task.id: task.exam_id for task in tasks}
    missing = dict.fromkeys((exam.id for exam in exams), 0)
    for item in unscheduled:
        if item.task_id not in stuck and item.task_id not in layer:
            missing[exam_of[item.task_id]] += item.minutes
    return missing


def _shortfalls(
    profile: Profile,
    exams: Sequence[Exam],
    state: FixedState,
    now: dt.datetime,
    unscheduled: Sequence[Unscheduled],
    held: Mapping[UUID, frozenset[dt.date]],
    layer: Collection[UUID],
    *,
    spread: bool = True,
    calendar: StudyCalendar | None = None,
) -> tuple[ExamShortfall, ...]:
    """Per exam with missing minutes in the report: the smallest larger daily budget
    that fits them.

    The trial runs plan the same remaining tasks around the same fixed blocks, each a
    single assignment (`_assign`), neither settled nor guarded: the sweep is the costly
    part of a plan (up to 31 assignments), and settling every trial would multiply it.
    """
    tasks = state.tasks
    stuck = _stuck_on_cycle(tasks)
    missing = _missing_minutes(exams, tasks, unscheduled, stuck, layer)
    short = [exam.id for exam in exams if missing[exam.id] > 0]
    # Study days do not depend on the budget, so no budget fixes an exam that has none.
    hopeless = {
        item.task_id
        for item in unscheduled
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
            replace(profile, daily_study_minutes=budget),
            exams,
            state,
            now,
            held,
            layer,
            spread=spread,
            calendar=calendar,
        )
        still = _missing_minutes(exams, tasks, trial.unscheduled, stuck, layer)
        fixed.update({id_: budget for id_ in sweep if id_ not in fixed and still[id_] == 0})
    return tuple(
        ExamShortfall(exam_id=id_, minutes=missing[id_], daily_minutes=fixed.get(id_))
        for id_ in short
    )
