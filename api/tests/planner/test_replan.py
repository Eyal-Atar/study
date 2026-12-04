"""Replanning that keeps every future block that is still valid where it is."""

import importlib
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4, uuid5

import pytest

from app.domain.planner import (
    BlockStatus,
    Exam,
    ExamShortfall,
    ExistingBlock,
    Interval,
    PlannedBlock,
    PlanResult,
    Profile,
    Task,
    TaskKind,
    UnscheduledReason,
    plan,
    replan,
)
from tests.planner.factories import (
    NOW,
    as_existing,
    make_block,
    make_exam,
    make_profile,
    make_task,
)

# The module, not the function the package exports under the same name.
plan_module = importlib.import_module("app.domain.planner.plan")

# make_profile(): one window, 07:00Z-15:00Z (480 minutes), and a budget of 240.
# An exam on November 5 has study days November 1-3 (one rest day).


def Z(y: int, mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=UTC)


def nov(day: int) -> date:
    return date(2026, 11, day)


def at(
    start_hour: int, start_minute: int, end_hour: int, end_minute: int, day: int = 1
) -> Interval:
    return Interval(
        Z(2026, 11, day, start_hour, start_minute), Z(2026, 11, day, end_hour, end_minute)
    )


def span(start_hour: int, end_hour: int, day: int = 1) -> Interval:
    return at(start_hour, 0, end_hour, 0, day)


def board(profile: Profile, exams: list[Exam], tasks: list[Task]) -> list[ExistingBlock]:
    return as_existing(plan(profile, exams, tasks, [], NOW))


def of(blocks: list[ExistingBlock], task: Task) -> list[ExistingBlock]:
    return [block for block in blocks if block.task_id == task.id]


def kept(result: PlanResult) -> dict[UUID, Interval]:
    """Existing block id -> its interval, for the blocks that stay."""
    return {b.block_id: b.interval for b in result.blocks if b.block_id is not None}


def new(result: PlanResult, task: Task) -> list[Interval]:
    return [b.interval for b in result.blocks if b.task_id == task.id and b.block_id is None]


def test_replanning_an_unchanged_plan_moves_nothing() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    tasks = [make_task(exam, 300), make_task(exam, 120), make_task(exam, 60)]
    before = plan(profile, [exam], tasks, [], NOW)
    existing = as_existing(before)
    result = replan(profile, [exam], tasks, existing, NOW)
    assert result.removed == ()
    assert all(block.block_id is not None for block in result.blocks)
    assert [(b.task_id, b.interval, b.part_index, b.part_count) for b in result.blocks] == [
        (b.task_id, b.interval, b.part_index, b.part_count) for b in before.blocks
    ]
    assert [b.block_id for b in result.blocks] == [b.id for b in existing]


def test_a_new_task_goes_into_free_time() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    existing = board(profile, [exam], [a])
    b = make_task(exam, 60)
    result = replan(profile, [exam], [a, b], existing, NOW)
    assert kept(result) == {block.id: block.interval for block in existing}
    assert new(result, b) == [at(9, 10, 10, 10)]
    assert result.removed == ()


def test_a_removed_task_frees_its_blocks_only() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    b = make_task(exam, 120)
    existing = board(profile, [exam], [a, b])
    result = replan(profile, [exam], [a], existing, NOW)
    assert result.removed == tuple(block.id for block in of(existing, b))
    assert kept(result) == {block.id: block.interval for block in of(existing, a)}
    assert result.blocks == tuple(
        PlannedBlock(
            task_id=a.id, interval=block.interval, part_index=1, part_count=1, block_id=block.id
        )
        for block in of(existing, a)
    )


def test_an_earlier_exam_date_moves_only_late_blocks() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a, b, c = make_task(exam, 240), make_task(exam, 240), make_task(exam, 120)
    existing = board(profile, [exam], [a, b, c])
    assert [block.interval for block in existing] == [span(7, 11, 1), span(7, 11, 2), span(7, 9, 3)]
    earlier = Exam(id=exam.id, exam_date=nov(4), difficulty=exam.difficulty)
    result = replan(profile, [earlier], [a, b, c], existing, NOW)
    assert kept(result) == {
        block.id: block.interval for block in [*of(existing, a), *of(existing, b)]
    }
    assert result.removed == tuple(block.id for block in of(existing, c))
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (c.id, UnscheduledReason.NOT_ENOUGH_TIME)
    ]


def test_a_lower_daily_budget_releases_the_end_of_the_day() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    b = make_task(exam, 120)
    existing = board(make_profile(), [exam], [a, b])
    assert [block.interval.start.date() for block in existing] == [nov(1), nov(1)]
    result = replan(make_profile(daily_study_minutes=180), [exam], [a, b], existing, NOW)
    assert kept(result) == {block.id: block.interval for block in of(existing, a)}
    assert result.removed == tuple(block.id for block in of(existing, b))
    assert new(result, b) == [span(7, 9, 2)]


def test_a_shorter_task_releases_its_last_block() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 300)
    existing = board(profile, [exam], [a])
    first, second = existing
    assert (first.interval, second.interval) == (span(7, 11, 1), span(7, 8, 2))
    shorter = Task(id=a.id, exam_id=exam.id, kind=a.kind, estimated_minutes=240)
    result = replan(profile, [exam], [shorter], existing, NOW)
    assert result.blocks == (
        PlannedBlock(
            task_id=a.id, interval=first.interval, part_index=1, part_count=1, block_id=first.id
        ),
    )
    assert result.removed == (second.id,)


def test_a_small_growth_does_not_leave_a_short_part() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 300)
    existing = board(profile, [exam], [a])
    first, second = existing
    longer = Task(id=a.id, exam_id=exam.id, kind=a.kind, estimated_minutes=310)
    result = replan(profile, [exam], [longer], existing, NOW)
    assert result.removed == (second.id,)
    assert kept(result) == {first.id: first.interval}
    assert new(result, a) == [at(7, 0, 8, 10, 2)]
    assert all(block.interval.minutes != 10 for block in result.blocks)


def test_dependents_follow_a_prerequisite_that_moves() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    p = make_task(exam, 240)
    t = make_task(exam, 240, depends_on=p.id)
    existing = board(profile, [exam], [p, t])
    assert [block.interval for block in existing] == [span(7, 11, 1), span(7, 11, 2)]
    x = make_task(exam, 240)  # not in the input
    locked = make_block(x, Z(2026, 11, 1, 7), Z(2026, 11, 1, 11), status=BlockStatus.DONE)
    result = replan(profile, [exam], [p, t], [*existing, locked], NOW)
    assert result.removed == tuple(block.id for block in existing)
    p_blocks = [b.interval for b in result.blocks if b.task_id == p.id]
    t_blocks = [b.interval for b in result.blocks if b.task_id == t.id]
    assert p_blocks
    assert t_blocks
    assert p_blocks[-1].end < t_blocks[0].start


def test_a_candidate_next_to_a_pinned_block_stays() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    existing = board(profile, [exam], [a])
    assert [block.interval for block in existing] == [span(7, 8)]
    b = make_task(exam, 60)
    pinned = make_block(b, Z(2026, 11, 1, 8), Z(2026, 11, 1, 9), pinned=True)
    result = replan(profile, [exam], [a, b], [*existing, pinned], NOW)
    assert kept(result) == {existing[0].id: span(7, 8), pinned.id: span(8, 9)}
    assert result.removed == ()


def test_replan_falls_back_when_stability_costs_minutes() -> None:
    profile = make_profile()
    e1 = make_exam(nov(5))
    a = make_task(e1, 240)
    existing = board(profile, [e1], [a])
    assert [block.interval for block in existing] == [span(7, 11, 1)]
    e2 = make_exam(nov(3))
    b = make_task(e2, 240)
    exams, tasks = [e1, e2], [a, b]
    result = replan(profile, exams, tasks, existing, NOW)
    assert result == plan(profile, exams, tasks, existing, NOW)
    assert new(result, b) == [span(7, 11, 1)]
    assert new(result, a) == [span(7, 11, 2)]
    assert result.removed == (existing[0].id,)
    assert result.unscheduled == ()


def test_replan_keeps_the_stable_plan_on_a_tie() -> None:
    profile = make_profile()
    exam = make_exam(nov(3))
    a = make_task(exam, 240)
    existing = board(profile, [exam], [a])
    b = make_task(exam, 240)
    stable = plan(profile, [exam], [a, b], existing, NOW, keep_valid=True)
    fresh = plan(profile, [exam], [a, b], existing, NOW)
    assert b.id in {u.task_id for u in stable.unscheduled}
    assert b.id in {u.task_id for u in fresh.unscheduled}
    result = replan(profile, [exam], [a, b], existing, NOW)
    assert result == stable
    assert kept(result) == {existing[0].id: existing[0].interval}
    assert result.removed == ()


def test_replan_returns_the_stable_plan_when_everything_fits() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    existing = [make_block(a, Z(2026, 11, 1, 12), Z(2026, 11, 1, 13), id=uuid4())]
    result = replan(profile, [exam], [a], existing, NOW)
    assert result == plan(profile, [exam], [a], existing, NOW, keep_valid=True)
    assert kept(result) == {existing[0].id: span(12, 13)}


def test_a_new_block_keeps_a_break_from_a_kept_candidate() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    candidate = make_block(a, Z(2026, 11, 1, 7, 30), Z(2026, 11, 1, 8, 30))
    b = make_task(exam, 60)
    result = replan(profile, [exam], [a, b], [candidate], NOW)
    assert kept(result) == {candidate.id: at(7, 30, 8, 30)}
    assert new(result, b) == [at(8, 40, 9, 40)]
    assert result.removed == ()


def test_an_existing_block_keeps_its_pinned_flag() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a, b = make_task(exam, 60), make_task(exam, 60)
    pinned = make_block(a, Z(2026, 11, 2, 7), Z(2026, 11, 2, 8), pinned=True)
    free = make_block(b, Z(2026, 11, 2, 9), Z(2026, 11, 2, 10))
    result = replan(profile, [exam], [a, b], [pinned, free], NOW)
    assert {(blk.block_id, blk.pinned) for blk in result.blocks} == {
        (pinned.id, True),
        (free.id, False),
    }


# Decision 1 of S47: the fresh plan replaces the stable one only when it saves at
# least FRESH_MIN_GAIN_MINUTES core minutes and FRESH_MIN_GAIN_PERCENT of the stable's.


def core_minutes(result: PlanResult, tasks: list[Task]) -> int:
    optional = {task.id for task in tasks if task.optional}
    return sum(u.minutes for u in result.unscheduled if u.task_id not in optional)


@pytest.mark.parametrize(
    ("stable_core", "fresh_core", "wins"),
    [
        pytest.param(30, 0, False, id="below-the-minutes"),
        pytest.param(59, 0, False, id="just-below-the-minutes"),
        pytest.param(60, 0, True, id="the-minutes"),
        pytest.param(400, 280, False, id="below-half"),
        pytest.param(400, 200, True, id="half"),
        pytest.param(120, 60, True, id="both-at-the-edge"),
        pytest.param(121, 61, False, id="just-below-half"),
        pytest.param(100, 100, False, id="tie"),
        pytest.param(0, 0, False, id="nothing"),
    ],
)
def test_the_fresh_plan_wins_only_above_both_thresholds(
    stable_core: int, fresh_core: int, wins: bool
) -> None:
    assert plan_module._fresh_wins(stable_core, fresh_core, 0) is wins


def test_a_small_saving_keeps_the_stable_plan() -> None:
    profile = make_profile()
    e1 = make_exam(nov(5))
    a = make_task(e1, 240)
    existing = board(profile, [e1], [a])
    assert [block.interval for block in existing] == [span(7, 11, 1)]
    e2 = make_exam(nov(3))  # one study day, November 1
    b = make_task(e2, 30)
    exams, tasks = [e1, e2], [a, b]
    stable = plan(profile, exams, tasks, existing, NOW, keep_valid=True)
    fresh = plan(profile, exams, tasks, existing, NOW)
    assert (core_minutes(stable, tasks), core_minutes(fresh, tasks)) == (30, 0)
    result = replan(profile, exams, tasks, existing, NOW)
    assert result == stable
    assert result.removed == ()


def test_a_saving_under_half_keeps_the_stable_plan() -> None:
    profile = make_profile()
    e1 = make_exam(nov(5))
    a = make_task(e1, 240)
    existing = board(profile, [e1], [a])
    assert [block.interval for block in existing] == [span(7, 11, 1)]
    e2 = make_exam(nov(3))  # one study day, November 1
    b1 = make_task(e2, 120)
    b2 = make_task(e2, 280, TaskKind.CUSTOM)  # longer than the one day: never fits
    exams, tasks = [e1, e2], [a, b1, b2]
    stable = plan(profile, exams, tasks, existing, NOW, keep_valid=True)
    fresh = plan(profile, exams, tasks, existing, NOW)
    assert (core_minutes(stable, tasks), core_minutes(fresh, tasks)) == (400, 280)
    result = replan(profile, exams, tasks, existing, NOW)
    assert result == stable
    assert result.removed == ()


def test_core_work_takes_the_place_of_an_optional_block_first() -> None:
    profile = make_profile()
    exam = make_exam(nov(4))  # study days November 1-2
    missed = make_task(exam, 90)
    a = make_task(exam, 120)
    extra = make_task(exam, 120, optional=True)
    gone = make_block(missed, Z(2026, 11, 1, 7), Z(2026, 11, 1, 8, 30), status=BlockStatus.MISSED)
    a_block = make_block(a, Z(2026, 11, 2, 7), Z(2026, 11, 2, 9))
    extra_block = make_block(extra, Z(2026, 11, 2, 9, 10), Z(2026, 11, 2, 11, 10))
    tasks, existing = [missed, a, extra], [gone, a_block, extra_block]
    now = Z(2026, 11, 2, 5)  # 07:00 in Israel on November 2
    stable = plan(profile, [exam], tasks, existing, now, keep_valid=True)
    fresh = plan(profile, [exam], tasks, existing, now)
    assert (core_minutes(stable, tasks), core_minutes(fresh, tasks)) == (90, 0)
    result = replan(profile, [exam], tasks, existing, now)
    assert result == plan(
        profile, [exam], tasks, existing, now, keep_valid=True, keep_optional=False
    )
    assert result.removed == (extra_block.id,)
    assert kept(result) == {a_block.id: span(7, 9, 2)}
    assert [b.interval.minutes for b in result.blocks if b.task_id == missed.id] == [90]
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (extra.id, UnscheduledReason.OPTIONAL_NO_TIME)
    ]


# Step 17 as amended: optional candidate blocks make room for core work before a core
# task is reported, with no threshold. The board of the existing test above, with
# other minutes.


class MissedBoard:
    """An exam on November 4 (study days November 1-2), seen at 07:00 in Israel on
    November 2: missed lost its block on November 1, a and extra hold November 2."""

    def __init__(self, missed_minutes: int, extra_minutes: int, *, waits: bool = False) -> None:
        self.profile = make_profile()
        self.exam = make_exam(nov(4))
        self.missed = make_task(self.exam, missed_minutes)
        self.a = make_task(self.exam, 120)
        self.extra = make_task(self.exam, extra_minutes, optional=True)
        self.c = make_task(self.exam, 30, depends_on=self.extra.id) if waits else None
        self.gone = make_block(
            self.missed, Z(2026, 11, 1, 7), Z(2026, 11, 1, 8, 30), status=BlockStatus.MISSED
        )
        self.a_block = make_block(self.a, Z(2026, 11, 2, 7), Z(2026, 11, 2, 9))
        start = Z(2026, 11, 2, 9, 10)
        self.extra_block = make_block(self.extra, start, start + timedelta(minutes=extra_minutes))
        self.tasks = [self.missed, self.a, self.extra, *([self.c] if self.c else [])]
        self.blocks = [self.gone, self.a_block, self.extra_block]
        self.now = Z(2026, 11, 2, 5)

    def replan(self, blocks: list[ExistingBlock] | None = None) -> PlanResult:
        board = self.blocks if blocks is None else blocks
        return replan(self.profile, [self.exam], self.tasks, board, self.now)

    def plan(self, **keywords: bool) -> PlanResult:
        return plan(self.profile, [self.exam], self.tasks, self.blocks, self.now, **keywords)


def count_releases(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    """Counts the plans with keep_optional=False, one entry each. replan() plans through
    _plan (plan() without its shortfalls, S47 Task 20), so that is what is counted."""
    real: Callable[..., Any] = plan_module._plan
    calls: list[int] = []

    def counting(*args: Any, **keywords: Any) -> Any:
        if keywords.get("keep_optional") is False:
            calls.append(1)
        return real(*args, **keywords)

    monkeypatch.setattr(plan_module, "_plan", counting)
    return calls


def reasons(result: PlanResult) -> list[tuple[UUID, int, UnscheduledReason]]:
    return [(u.task_id, u.minutes, u.reason) for u in result.unscheduled]


def test_an_optional_block_makes_room_below_both_thresholds() -> None:
    board = MissedBoard(45, 120)
    assert core_minutes(board.plan(keep_valid=True), board.tasks) == 45
    result = board.replan()
    assert result.removed == (board.extra_block.id,)
    assert kept(result) == {board.a_block.id: span(7, 9, 2)}
    assert new(result, board.missed) == [Interval(Z(2026, 11, 2, 9, 10), Z(2026, 11, 2, 9, 55))]
    assert reasons(result) == [(board.extra.id, 120, UnscheduledReason.OPTIONAL_NO_TIME)]
    assert result.shortfalls == ()


def test_replanning_after_an_optional_block_made_room_moves_nothing() -> None:
    board = MissedBoard(45, 120)
    first = board.replan()
    [placed] = new(first, board.missed)
    stored = make_block(board.missed, placed.start, placed.end)
    second = board.replan([board.gone, board.a_block, stored])
    assert second.removed == ()
    assert all(block.block_id is not None for block in second.blocks)
    assert second.unscheduled == first.unscheduled
    assert second.shortfalls == first.shortfalls


def test_a_release_that_does_not_help_keeps_the_stable_plan() -> None:
    board = MissedBoard(150, 30)
    result = board.replan()
    assert result == board.plan(keep_valid=True)
    assert result.removed == ()
    assert reasons(result) == [(board.missed.id, 150, UnscheduledReason.NOT_ENOUGH_TIME)]
    assert result.shortfalls == (
        ExamShortfall(exam_id=board.exam.id, minutes=150, daily_minutes=300),
    )


@pytest.mark.parametrize(
    "build",
    [
        pytest.param(test_a_small_saving_keeps_the_stable_plan, id="saving-30"),
        pytest.param(test_a_saving_under_half_keeps_the_stable_plan, id="saving-120-of-400"),
    ],
)
def test_nothing_to_release_tries_no_release(
    build: Callable[[], None], monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = count_releases(monkeypatch)
    build()  # each asserts that the result is the stable plan
    assert calls == []


def test_an_optional_task_that_core_work_waits_for_is_not_released(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    board = MissedBoard(45, 120, waits=True)
    assert board.c is not None
    calls = count_releases(monkeypatch)
    result = board.replan()
    assert calls == []
    assert result.removed == ()
    assert board.extra_block.id in kept(result)
    assert reasons(result) == [
        (board.missed.id, 45, UnscheduledReason.NOT_ENOUGH_TIME),
        (board.c.id, 30, UnscheduledReason.DEPENDENCY_TOO_LATE),
    ]
    assert result.shortfalls == (
        ExamShortfall(exam_id=board.exam.id, minutes=75, daily_minutes=None),
    )


def test_the_board_with_a_result_never_reuses_an_id() -> None:
    """A new block at the start of a history block of its task (one that was skipped
    there, say) still gets an id of its own, and the same one every time."""
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    interval = span(7, 8, 2)
    derived = uuid5(plan_module._BOARD_NAMESPACE, f"{a.id}:{interval.start.isoformat()}")
    skipped = ExistingBlock(
        id=derived, task_id=a.id, interval=interval, status=BlockStatus.SKIPPED, pinned=False
    )
    result = PlanResult(
        blocks=(PlannedBlock(task_id=a.id, interval=interval, part_index=1, part_count=1),),
        removed=(),
        unscheduled=(),
        warnings=(),
        shortfalls=(),
    )
    board = plan_module._board_with([skipped], result)
    assert len({block.id for block in board}) == 2
    assert board[0] == skipped
    assert board == plan_module._board_with([skipped], result)


# S47 Task 20: replan works out the shortfalls once, for the result it returns. They are
# those of the plan() that gave that result, on the same input, in each of its three ways.


def test_the_stable_result_has_the_shortfalls_of_its_plan() -> None:
    board = MissedBoard(150, 30)
    result = board.replan()
    stable = board.plan(keep_valid=True)
    assert result.blocks == stable.blocks
    assert result.shortfalls == stable.shortfalls
    assert result.shortfalls != ()


def test_a_released_result_has_the_shortfalls_of_its_plan() -> None:
    board = MissedBoard(90, 120)
    long = make_task(board.exam, 200, TaskKind.CUSTOM)  # never fits next to a's day
    tasks = [*board.tasks, long]
    exams = [board.exam]
    stable = plan(board.profile, exams, tasks, board.blocks, board.now, keep_valid=True)
    assert core_minutes(stable, tasks) == 290
    result = replan(board.profile, exams, tasks, board.blocks, board.now)
    assert result.removed == (board.extra_block.id,)
    assert core_minutes(result, tasks) == 200
    released = plan(
        board.profile,
        exams,
        tasks,
        plan_module._board_with(board.blocks, stable),
        board.now,
        keep_valid=True,
        keep_optional=False,
    )
    assert result.unscheduled == released.unscheduled
    assert result.shortfalls == released.shortfalls
    assert result.shortfalls != ()


def test_a_fresh_result_has_the_shortfalls_of_its_plan() -> None:
    profile = make_profile()
    e1 = make_exam(nov(5))
    a = make_task(e1, 240)
    existing = board(profile, [e1], [a])
    assert [block.interval for block in existing] == [span(7, 11, 1)]
    e2 = make_exam(nov(3))  # one study day, November 1
    b1 = make_task(e2, 240)
    b2 = make_task(e2, 200, TaskKind.CUSTOM)  # never fits next to b1
    exams, tasks = [e1, e2], [a, b1, b2]
    stable = plan(profile, exams, tasks, existing, NOW, keep_valid=True)
    fresh = plan(profile, exams, tasks, existing, NOW)
    assert (core_minutes(stable, tasks), core_minutes(fresh, tasks)) == (440, 200)
    result = replan(profile, exams, tasks, existing, NOW)
    assert result == fresh
    assert result.shortfalls != ()
