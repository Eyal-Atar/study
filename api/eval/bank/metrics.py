"""Schedule metrics: one PlanResult of a board turned into a dict of numbers.

These are the baseline numbers the next planner (S47) is judged against, so every
definition here follows the S46a plan (Task 4) and the metric table of its Global
Constraints exactly. Two rules keep them valid once the domain Task changes in S47:

- A task's topic comes only from ``topic_of``: the eval map of the board first, then
  ``task.topic_id`` when the domain has it.
- Whether a task is core comes only from ``is_core``: ``task.optional`` when the domain
  has it, otherwise every task is core.

Since S47 a board also has the code-made rounds (``board.rounds``): their minutes count
wherever a task's do, but a topic's coverage target comes from the list's tasks alone
(``exam_coverage``). ``s47_metrics`` adds the fields the S47 targets need.

Days are study days: a block belongs to ``study_date(profile, block.interval.start)``,
and a block's minutes are ``block.interval.minutes``. Shares that use a ceiling
(``ceil(0.1 n)``, ``ceil(0.2 n)``) are computed on integers, never on floats.

Nothing here reads a title or a topic name, and no error message holds one.
"""

import datetime as dt
import statistics
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from functools import cache
from itertools import pairwise
from typing import Final
from uuid import UUID

from app.domain.planner import (
    FillFallback,
    PlannedBlock,
    PlanResult,
    Task,
    TaskKind,
    day_fits,
    last_study_day,
    study_date,
    study_days,
)
from eval.bank.boards import Board, TopicRef, planner_tasks

Value = float | int | None

# By TaskKind value, so a kind the domain adds later (S49's read) counts by its name.
NEW_KINDS: Final = frozenset({"learn", "review", "read"})
# A study day counts as active from this capacity up (the planner's shortest part).
MIN_ACTIVE_MINUTES: Final = 30
# day_capacity fills a day in chunks of at most this many minutes (the synthetic recipe's
# longest focused task), and looks for its total in these steps.
MAX_CHUNK_MINUTES: Final = 90
CAPACITY_STEP_MINUTES: Final = 5
# The block-length gap of the adhd profile, measured at two lengths.
GAP_BLOCK_MINUTES: Final = (25, 45)
MAX_BLOCK_GAP: Final = "max_block_minutes"
EXTRA_TIME_GAP: Final = "exam_extra_time_percent"

# The keys schedule_metrics returns, in the order of the metric table.
SCHEDULE_METRIC_IDS: Final = (
    "unscheduled_minutes",
    "unscheduled_core_minutes",
    "active_days",
    "empty_days",
    "empty_day_share",
    "longest_empty_run",
    "day_util_mean",
    "day_util_p10",
    "days_util_ge90_share",
    "last20_core_share",
    "between_util",
    "between_next_share",
    "topics_met_twice_share",
    "topic_gap_median_days",
    "max_new_minutes_day",
    "new_over60_day_share",
    "planned_coverage",
    "dropped_weight_mean",
    "all_weight_mean",
    "uncovered_by_list_share",
    "gap_blocks_over_25_share",
    "gap_blocks_over_45_share",
    "gap_sims_short_share",
)

# The S47 fields of a board's row (s47_metrics), in this order.
S47_METRIC_IDS: Final = (
    "work_share",
    "unscheduled_list_core_minutes",
    "unscheduled_rounds_minutes",
    "days_filled_share",
    "fallback_a",
    "fallback_b",
    "rounds_yield",
    "full_pace",
)
# A day counts as filled when less than this is left of its capacity (the planner's
# shortest part), or when it is FILLED_PERCENT used.
FILLED_LEFT_MINUTES: Final = 30
FILLED_PERCENT: Final = 90

_Placed = Sequence[tuple[Task, PlannedBlock]]


def topic_of(board: Board, task: Task) -> TopicRef | None:
    """The eval map first, then task.topic_id when the domain has it (S47).

    An id that is not one of the board's topics is no topic.
    """
    topic_id = board.task_topic.get(task.id)
    if topic_id is None:
        topic_id = getattr(task, "topic_id", None)
    if topic_id is None:
        return None
    return board.topics.get(topic_id)


def is_core(task: Task) -> bool:
    """Not optional; Task.optional arrives in S47 (getattr with default False)."""
    return not bool(getattr(task, "optional", False))


def day_capacity(board: Board) -> dict[dt.date, int]:
    """What each study day of study_days(profile, exams, now) can hold by the planner's own
    rule (``fits_day``), only days with capacity >= 30 and on or before the latest
    last_study_day."""
    profile = board.profile
    if not board.exams:
        return {}
    last = max(last_study_day(exam, profile) for exam in board.exams)
    capacity: dict[dt.date, int] = {}
    for day in study_days(profile, board.exams, board.now):
        if day.date > last:
            continue
        windows = tuple(window.minutes for window in day.windows)
        minutes = fits_day(windows, profile.daily_study_minutes)
        if minutes >= MIN_ACTIVE_MINUTES:
            capacity[day.date] = minutes
    return capacity


@cache
def fits_day(windows: tuple[int, ...], daily: int) -> int:
    """The most a day with these window lengths holds: the largest total, from
    min(daily, Σ windows) down in steps of 5, that ``day_fits`` accepts when the day is filled
    in the fewest chunks of at most MAX_CHUNK_MINUTES; 0 when none fits.

    Once a day is bound by its windows, the breaks and the window reserves make a share of
    the raw window sum unreachable for items of up to MAX_CHUNK_MINUTES: one 180-minute
    window holds 150 of them. That is this measure's yardstick, not the planner's limit: a
    single longer item, such as a whole simulation, can fill the window, and the
    utilisation measured against this capacity is clipped at 1.0. A day bound by
    daily_study_minutes keeps it. Cached: few distinct days exist over the whole bank.
    """
    total = min(daily, sum(windows))
    while total > 0:
        if day_fits(windows, _chunks(total)):
            return total
        total -= CAPACITY_STEP_MINUTES
    return 0


def _chunks(total: int) -> list[int]:
    """total in the fewest parts of at most MAX_CHUNK_MINUTES, as even as whole minutes go
    (day_fits looks only at their count and sum)."""
    count = -(-total // MAX_CHUNK_MINUTES)
    size, extra = divmod(total, count)
    return [size + 1] * extra + [size] * (count - extra)


def exam_coverage(board: Board, exam_id: UUID, minutes_by_task: Mapping[UUID, int]) -> float | None:
    """The weighted coverage of one exam's topics by these minutes.

    target_t is the estimate of the core tasks of topic t in the exam's list
    (``board.tasks``), never of its rounds: a yardstick that grew with the rounds could
    show less coverage for more study. Only topics with a target count. Each counts with
    its weight, up to its target: Σ (w_t / W) x min(1, m_t / target_t), where m_t holds
    the minutes of every task of topic t, core or optional, rounds included. None when no
    topic counts (W == 0), as for an exam with no tasks.
    """
    target: dict[UUID, int] = defaultdict(int)
    got: dict[UUID, int] = defaultdict(int)
    refs: dict[UUID, TopicRef] = {}
    listed = {task.id for task in board.tasks}
    for task in planner_tasks(board):
        ref = topic_of(board, task)
        if ref is None or ref.exam_id != exam_id:
            continue
        refs[ref.id] = ref
        if is_core(task) and task.id in listed:
            target[ref.id] += task.estimated_minutes
        got[ref.id] += minutes_by_task.get(task.id, 0)
    counted = [ref for topic_id, ref in refs.items() if target[topic_id] > 0]
    total = sum(ref.weight for ref in counted)
    if total == 0:
        return None
    return sum(ref.weight / total * min(1.0, got[ref.id] / target[ref.id]) for ref in counted)


def planned_coverage(board: Board, minutes_by_task: Mapping[UUID, int]) -> float | None:
    """The mean of exam_coverage over the exams where it is not None (None when none)."""
    return _mean(exam_coverage(board, exam.id, minutes_by_task) for exam in board.exams)


def schedule_metrics(board: Board, result: PlanResult) -> dict[str, Value]:
    """Every schedule metric of the table (SCHEDULE_METRIC_IDS), for one plan of the board."""
    tasks = {task.id: task for task in planner_tasks(board)}
    blocks = [(_task(tasks, block.task_id), block) for block in result.blocks]
    left_out = [(_task(tasks, item.task_id), item.minutes) for item in result.unscheduled]
    capacity = day_capacity(board)
    planned: dict[dt.date, int] = defaultdict(int)
    scheduled: dict[UUID, int] = defaultdict(int)
    for task, block in blocks:
        planned[_day(board, block)] += block.interval.minutes
        scheduled[task.id] += block.interval.minutes

    unscheduled = sum(minutes for _, minutes in left_out)
    metrics: dict[str, Value] = {
        "unscheduled_minutes": unscheduled,
        "unscheduled_core_minutes": sum(minutes for task, minutes in left_out if is_core(task)),
    }
    metrics.update(_day_metrics(capacity, planned, unscheduled))
    metrics["last20_core_share"] = _last20_core_share(board, blocks)
    metrics.update(_between_metrics(board, blocks, capacity, planned))
    metrics.update(_topic_meetings(board, blocks))
    metrics.update(_new_material(board, blocks, planned))
    metrics["planned_coverage"] = planned_coverage(board, scheduled)
    metrics["dropped_weight_mean"] = _weight_mean(
        (topic_of(board, task), minutes) for task, minutes in left_out
    )
    metrics["all_weight_mean"] = _weight_mean(
        (topic_of(board, task), task.estimated_minutes) for task in tasks.values()
    )
    metrics["uncovered_by_list_share"] = _uncovered_by_list_share(board)
    metrics.update(_gap_metrics(board, blocks))
    if tuple(metrics) != SCHEDULE_METRIC_IDS:
        raise RuntimeError("schedule metric keys out of step with the table")
    return metrics


def s47_metrics(board: Board, result: PlanResult) -> dict[str, Value]:
    """The S47 fields of the board's row (S47_METRIC_IDS), for one plan of the board.

    - work_share: the minutes of every task the planner got (core and optional, list and
      rounds) over the sum of day_capacity; None with no capacity.
    - unscheduled_list_core_minutes: the report's minutes of the list's core tasks.
    - unscheduled_rounds_minutes: the report's minutes of the core rounds; with the list's
      it makes unscheduled_core_minutes (an optional round is only in unscheduled_minutes).
    - days_filled_share: over the active days, the share with less than
      FILLED_LEFT_MINUTES left of the capacity or at least FILLED_PERCENT used.
    - fallback_a, fallback_b: 1 when the guard of plan() took the fill without spread
      because it reports no core work (a) or fewer minutes of the kinds that never fall
      (b), else 0; their means are the guard's rates.
    - rounds_yield: 1 when plan() took the spread in which the round work gives way to
      the list (FillFallback.ROUNDS_YIELD, S47 Task 19), else 0; counted apart, since it
      is not the plain fill.
    - full_pace: 1 when the plan at the board's pace left more core minutes unplaced than
      the plan at pace 100, so plan() took the latter (FillFallback.FULL_PACE, S48); the
      share of boards where the pace is not applied.
    """
    tasks = {task.id: task for task in planner_tasks(board)}
    listed = {task.id for task in board.tasks}
    capacity = day_capacity(board)
    planned: dict[dt.date, int] = defaultdict(int)
    for block in result.blocks:
        _task(tasks, block.task_id)
        planned[_day(board, block)] += block.interval.minutes
    list_core = 0
    rounds_core = 0
    for item in result.unscheduled:
        task = _task(tasks, item.task_id)
        if not is_core(task):
            continue
        if task.id in listed:
            list_core += item.minutes
        else:
            rounds_core += item.minutes
    total_capacity = sum(capacity.values())
    filled = sum(
        1
        for day, minutes in capacity.items()
        if minutes - planned.get(day, 0) < FILLED_LEFT_MINUTES
        or planned.get(day, 0) * 100 >= minutes * FILLED_PERCENT
    )
    metrics: dict[str, Value] = {
        "work_share": _share(
            sum(task.estimated_minutes for task in tasks.values()), total_capacity
        ),
        "unscheduled_list_core_minutes": list_core,
        "unscheduled_rounds_minutes": rounds_core,
        "days_filled_share": _share(filled, len(capacity)),
        "fallback_a": int(result.fallback is FillFallback.BASE_REPORTS_NONE),
        "fallback_b": int(result.fallback is FillFallback.BASE_REPORTS_LESS_FIXED),
        "rounds_yield": int(result.fallback is FillFallback.ROUNDS_YIELD),
        "full_pace": int(result.fallback is FillFallback.FULL_PACE),
    }
    if tuple(metrics) != S47_METRIC_IDS:
        raise RuntimeError("S47 metric keys out of step with S47_METRIC_IDS")
    return metrics


def _task(tasks: Mapping[UUID, Task], task_id: UUID) -> Task:
    task = tasks.get(task_id)
    if task is None:
        raise ValueError(f"task {task_id} is not on the board")
    return task


def _day(board: Board, block: PlannedBlock) -> dt.date:
    return study_date(board.profile, block.interval.start)


def _mean(values: Iterable[float | None]) -> float | None:
    present = [value for value in values if value is not None]
    return sum(present) / len(present) if present else None


def _share(part: int, whole: int) -> float | None:
    return part / whole if whole else None


def _day_metrics(
    capacity: Mapping[dt.date, int], planned: Mapping[dt.date, int], unscheduled: int
) -> dict[str, Value]:
    """Active days, empty days, the longest empty run and the daily utilisation."""
    days = sorted(capacity)
    empty = [day for day in days if planned.get(day, 0) == 0]

    # Inactive days are not in days, so they neither break nor extend a run. A run counts
    # when a block comes on a later day, or when the plan left work out.
    longest = 0
    run = 0
    for day in days:
        if planned.get(day, 0) == 0:
            run += 1
        else:
            longest = max(longest, run)
            run = 0
    if run and (unscheduled > 0 or any(m > 0 and d > days[-1] for d, m in planned.items())):
        longest = max(longest, run)

    utils = sorted(min(1.0, planned.get(day, 0) / capacity[day]) for day in days)
    count = len(utils)
    return {
        "active_days": count,
        "empty_days": len(empty),
        "empty_day_share": _share(len(empty), count),
        "longest_empty_run": longest,
        "day_util_mean": sum(utils) / count if count else None,
        # The value at ceil(0.1 n) - 1 after sorting.
        "day_util_p10": utils[(count + 9) // 10 - 1] if count else None,
        "days_util_ge90_share": _share(sum(1 for u in utils if u >= 0.9), count),
    }


def _last20_core_share(board: Board, blocks: _Placed) -> float | None:
    """Per exam with core minutes placed, the share of them in the last 20% of its window;
    the mean over those exams.

    The window holds the dates from study_date(now) to the exam's last study day, every
    calendar date counted; the tail is its last ceil(0.2 x len) dates.
    """
    profile = board.profile
    start = study_date(profile, board.now)
    shares: list[float | None] = []
    for exam in board.exams:
        core = [
            (_day(board, block), block.interval.minutes)
            for task, block in blocks
            if task.exam_id == exam.id and is_core(task)
        ]
        total = sum(minutes for _, minutes in core)
        if total == 0:
            continue
        end = last_study_day(exam, profile)
        length = max(0, (end - start).days + 1)
        tail_start = end - dt.timedelta(days=(length + 4) // 5 - 1)
        in_tail = sum(minutes for day, minutes in core if tail_start <= day <= end)
        shares.append(in_tail / total)
    return _mean(shares)


def _between_metrics(
    board: Board,
    blocks: _Placed,
    capacity: Mapping[dt.date, int],
    planned: Mapping[dt.date, int],
) -> dict[str, Value]:
    """For consecutive exams (A, B) with study days for B after A's exam: how full those
    days are, and how much of them goes to B. Means over the pairs; a pair whose
    denominator is 0 is left out of that mean."""
    profile = board.profile
    ordered = sorted(board.exams, key=lambda exam: exam.exam_date)
    utils: list[float | None] = []
    nexts: list[float | None] = []
    for first, second in pairwise(ordered):
        last = last_study_day(second, profile)
        if last <= first.exam_date:
            continue
        span = {day for day in capacity if first.exam_date < day <= last}
        span_planned = sum(planned.get(day, 0) for day in span)
        span_capacity = sum(capacity[day] for day in span)
        to_second = sum(
            block.interval.minutes
            for task, block in blocks
            if task.exam_id == second.id and _day(board, block) in span
        )
        utils.append(_share(span_planned, span_capacity))
        nexts.append(_share(to_second, span_planned))
    return {"between_util": _mean(utils), "between_next_share": _mean(nexts)}


def _topic_meetings(board: Board, blocks: _Placed) -> dict[str, Value]:
    """Over the topics that have tasks: the share met on two days or more, and the median
    of each such topic's median gap in days between meetings."""
    met: dict[UUID, set[dt.date]] = defaultdict(set)
    for task, block in blocks:
        ref = topic_of(board, task)
        if ref is not None:
            met[ref.id].add(_day(board, block))
    base = [ref for ref in board.topics.values() if ref.has_tasks]
    twice = [sorted(met[ref.id]) for ref in base if len(met[ref.id]) >= 2]
    gaps = [
        float(statistics.median([(later - earlier).days for earlier, later in pairwise(days)]))
        for days in twice
    ]
    return {
        "topics_met_twice_share": _share(len(twice), len(base)),
        "topic_gap_median_days": statistics.median(gaps) if gaps else None,
    }


def _new_material(
    board: Board, blocks: _Placed, planned: Mapping[dt.date, int]
) -> dict[str, Value]:
    """The most new-material minutes on one day, and the share of days with blocks whose
    new material is over 60% of the day's minutes."""
    new: dict[dt.date, int] = defaultdict(int)
    for task, block in blocks:
        if task.kind.value in NEW_KINDS:
            new[_day(board, block)] += block.interval.minutes
    days = [day for day, minutes in planned.items() if minutes > 0]
    over = sum(1 for day in days if new.get(day, 0) * 10 > planned[day] * 6)
    return {
        "max_new_minutes_day": max(new.values(), default=0),
        "new_over60_day_share": _share(over, len(days)),
    }


def _weight_mean(items: Iterable[tuple[TopicRef | None, int]]) -> float | None:
    """The minute-weighted mean of the topic weight over the items that have a topic."""
    weighted = 0
    minutes = 0
    for ref, item_minutes in items:
        if ref is not None:
            weighted += ref.weight * item_minutes
            minutes += item_minutes
    return _share(weighted, minutes)


def _uncovered_by_list_share(board: Board) -> float | None:
    """Per exam, the weight of its topics without tasks over the weight of all its topics;
    the mean over the exams that have topics."""
    shares: list[float | None] = []
    for exam in board.exams:
        refs = [ref for ref in board.topics.values() if ref.exam_id == exam.id]
        total = sum(ref.weight for ref in refs)
        if total == 0:
            continue
        shares.append(sum(ref.weight for ref in refs if not ref.has_tasks) / total)
    return _mean(shares)


def _gap_metrics(board: Board, blocks: _Placed) -> dict[str, Value]:
    """The documented gaps: block length on max_block_minutes boards, simulation length on
    exam_extra_time_percent boards with exam minutes. None on every other board."""
    over_25: float | None = None
    over_45: float | None = None
    if board.gap == MAX_BLOCK_GAP:
        lengths = [block.interval.minutes for _, block in blocks]
        over_25, over_45 = (
            _share(sum(1 for length in lengths if length > limit), len(lengths))
            for limit in GAP_BLOCK_MINUTES
        )
    sims_short: float | None = None
    if (
        board.gap == EXTRA_TIME_GAP
        and board.exam_minutes is not None
        and board.gap_value is not None
    ):
        sims = [task for task in planner_tasks(board) if task.kind is TaskKind.SIMULATION]
        needed = board.exam_minutes * (100 + board.gap_value)  # x 100, kept on integers
        sims_short = _share(
            sum(1 for task in sims if task.estimated_minutes * 100 < needed), len(sims)
        )
    return {
        "gap_blocks_over_25_share": over_25,
        "gap_blocks_over_45_share": over_45,
        "gap_sims_short_share": sims_short,
    }
