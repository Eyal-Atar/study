import importlib
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import NAMESPACE_OID, UUID, uuid4, uuid5

import pytest

from app.domain.planner import (
    BlockStatus,
    BlockWhy,
    Exam,
    ExamShortfall,
    ExistingBlock,
    FillFallback,
    Interval,
    PlannedBlock,
    PlannerInputError,
    Profile,
    StudyWindow,
    Task,
    TaskKind,
    TaskStatus,
    UnscheduledReason,
    WhyCode,
    assign_days,
    plan,
    replan,
    study_date,
)
from tests.planner.factories import (
    JLM,
    NOW,
    as_existing,
    make_block,
    make_exam,
    make_profile,
    make_task,
)

# make_profile(): one window, 07:00Z-15:00Z (480 minutes), and a budget of 240.
# An exam on November 5 has study days November 1-3 (one rest day).

# The module, not the function the package exports under the same name.
PLAN_MODULE = importlib.import_module("app.domain.planner.plan")
# The why of a new learn block, and of a task with a missed block (S47 Task 10).
LEARN = BlockWhy(code=WhyCode.PHASE_LEARN)
CATCH_UP = BlockWhy(code=WhyCode.CATCH_UP)


def Z(y: int, mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=UTC)


def nov(day: int) -> date:
    return date(2026, 11, day)


def span(start_hour: int, end_hour: int, day: int = 1) -> Interval:
    return Interval(Z(2026, 11, day, start_hour), Z(2026, 11, day, end_hour))


def at(
    start_hour: int, start_minute: int, end_hour: int, end_minute: int, day: int = 1
) -> Interval:
    return Interval(
        Z(2026, 11, day, start_hour, start_minute), Z(2026, 11, day, end_hour, end_minute)
    )


def test_a_long_task_spans_days_with_numbered_parts() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 300)
    result = plan(make_profile(), [exam], [a], [], NOW)
    assert result.blocks == (
        PlannedBlock(task_id=a.id, interval=span(7, 11, 1), part_index=1, part_count=2, why=LEARN),
        PlannedBlock(task_id=a.id, interval=span(7, 8, 2), part_index=2, part_count=2, why=LEARN),
    )
    assert result.unscheduled == ()
    assert result.shortfalls == ()


def test_done_and_pinned_blocks_are_busy() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    other = uuid4()
    candidate = uuid4()
    missed = uuid4()
    existing = [
        ExistingBlock(
            id=uuid4(),
            task_id=other,
            interval=span(7, 9),
            status=BlockStatus.DONE,
            pinned=False,
        ),
        ExistingBlock(
            id=uuid4(),
            task_id=other,
            interval=span(13, 15),
            status=BlockStatus.PLANNED,
            pinned=True,
        ),
        ExistingBlock(
            id=candidate,
            task_id=other,
            interval=span(9, 10),
            status=BlockStatus.PLANNED,
            pinned=False,
        ),
        ExistingBlock(
            id=missed,
            task_id=other,
            interval=span(10, 11),
            status=BlockStatus.MISSED,
            pinned=False,
        ),
    ]
    # A budget of 480, so the 240 fixed minutes leave A room on November 1.
    result = plan(make_profile(daily_study_minutes=480), [exam], [a], existing, NOW)
    assert result.blocks == (
        PlannedBlock(
            task_id=a.id, interval=at(9, 10, 11, 10), part_index=1, part_count=1, why=LEARN
        ),
    )
    assert result.removed == (candidate,)


def test_a_done_block_shortens_its_task() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    b1 = make_block(a, Z(2026, 11, 1, 7), Z(2026, 11, 1, 8), status=BlockStatus.DONE)
    result = plan(make_profile(), [exam], [a], [b1], NOW)
    assert result.blocks == (
        PlannedBlock(task_id=a.id, interval=span(7, 8), part_index=1, part_count=2, block_id=b1.id),
        PlannedBlock(
            task_id=a.id, interval=at(8, 10, 9, 10), part_index=2, part_count=2, why=LEARN
        ),
    )
    assert result.removed == ()
    assert result.unscheduled == ()


def test_a_covered_task_gets_no_new_block() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    pinned = make_block(a, Z(2026, 11, 1, 13), Z(2026, 11, 1, 14), pinned=True)
    result = plan(make_profile(), [exam], [a], [pinned], NOW)
    assert result.blocks == (
        PlannedBlock(
            task_id=a.id,
            interval=span(13, 14),
            part_index=1,
            part_count=1,
            block_id=pinned.id,
            pinned=True,
        ),
    )
    assert result.unscheduled == ()


def test_fixed_minutes_count_against_the_day() -> None:
    exam = make_exam(nov(5))
    x = make_task(exam, 180, status=TaskStatus.DONE)
    a = make_task(exam, 120)
    done = make_block(x, Z(2026, 11, 1, 7), Z(2026, 11, 1, 10), status=BlockStatus.DONE)
    result = plan(make_profile(), [exam], [x, a], [done], NOW)
    # November 1 has 60 minutes of its budget left.
    assert result.blocks == (
        PlannedBlock(task_id=a.id, interval=span(7, 9, 2), part_index=1, part_count=1, why=LEARN),
    )


def test_a_simulation_with_a_fixed_block_is_covered() -> None:
    exam = make_exam(nov(5))
    simulation = make_task(exam, 180, TaskKind.SIMULATION)
    pinned = make_block(simulation, Z(2026, 11, 1, 7), Z(2026, 11, 1, 9), pinned=True)
    result = plan(make_profile(), [exam], [simulation], [pinned], NOW)
    assert [block.block_id for block in result.blocks] == [pinned.id]
    assert result.unscheduled == ()


def test_a_day_with_a_fixed_simulation_takes_no_other() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    s1 = make_task(exam, 60, TaskKind.SIMULATION)
    s2 = make_task(exam, 60, TaskKind.SIMULATION)
    pinned = make_block(s1, Z(2026, 11, 1, 13), Z(2026, 11, 1, 14), pinned=True)
    result = plan(make_profile(), [exam], [s1, s2], [pinned], NOW)
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (s2.id, UnscheduledReason.NO_CONTIGUOUS_WINDOW)
    ]
    assert s2.id not in {block.task_id for block in result.blocks}


def test_a_dependent_waits_a_day_after_a_fixed_block() -> None:
    exam = make_exam(nov(5))
    p = make_task(exam, 60)
    t = make_task(exam, 60, depends_on=p.id)
    pinned = make_block(p, Z(2026, 11, 2, 7), Z(2026, 11, 2, 8), pinned=True)
    result = plan(make_profile(), [exam], [p, t], [pinned], NOW)
    assert [(block.task_id, block.interval) for block in result.blocks] == [
        (p.id, span(7, 8, 2)),
        (t.id, span(7, 8, 3)),
    ]


def test_a_dependent_with_no_later_day_reports_its_prerequisite() -> None:
    exam = make_exam(nov(5))
    p = make_task(exam, 60)
    t = make_task(exam, 60, depends_on=p.id)
    pinned = make_block(p, Z(2026, 11, 3, 7), Z(2026, 11, 3, 8), pinned=True)
    result = plan(make_profile(), [exam], [p, t], [pinned], NOW)
    assert [(u.task_id, u.reason, u.blocked_by) for u in result.unscheduled] == [
        (t.id, UnscheduledReason.DEPENDENCY_TOO_LATE, p.id)
    ]


SIMULATION_PAIRS = [
    pytest.param(TaskKind.SIMULATION, TaskKind.REVIEW, id="simulation-prerequisite"),
    pytest.param(TaskKind.LEARN, TaskKind.SIMULATION, id="simulation-dependent"),
]


@pytest.mark.parametrize(("p_kind", "t_kind"), SIMULATION_PAIRS)
def test_a_simulation_pair_waits_a_day_after_a_prerequisite_done_earlier_today(
    p_kind: TaskKind, t_kind: TaskKind
) -> None:
    exam = make_exam(nov(4))  # study days November 1 and 2
    p = make_task(exam, 60, p_kind)
    t = make_task(exam, 60, t_kind, depends_on=p.id)
    done = make_block(p, Z(2026, 11, 1, 6), Z(2026, 11, 1, 7), status=BlockStatus.DONE)
    result = plan(make_profile(), [exam], [p, t], [done], Z(2026, 11, 1, 7, 30))
    assert [(block.task_id, block.interval) for block in result.blocks] == [
        (p.id, span(6, 7)),
        (t.id, span(7, 8, 2)),
    ]
    assert result.unscheduled == ()


@pytest.mark.parametrize(("p_kind", "t_kind"), SIMULATION_PAIRS)
def test_a_simulation_pair_with_no_later_day_after_a_prerequisite_done_today(
    p_kind: TaskKind, t_kind: TaskKind
) -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    p = make_task(exam, 60, p_kind)
    t = make_task(exam, 60, t_kind, depends_on=p.id)
    done = make_block(p, Z(2026, 11, 1, 6), Z(2026, 11, 1, 7), status=BlockStatus.DONE)
    result = plan(make_profile(), [exam], [p, t], [done], Z(2026, 11, 1, 7, 30))
    assert [block.block_id for block in result.blocks] == [done.id]
    assert [(u.task_id, u.reason, u.blocked_by) for u in result.unscheduled] == [
        (t.id, UnscheduledReason.DEPENDENCY_TOO_LATE, p.id)
    ]


def test_a_dependent_spans_the_days_after_its_prerequisite() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    p = make_task(exam, 30)
    t = make_task(exam, 200, depends_on=p.id)
    x = make_task(exam, 200)
    blocks = [
        make_block(p, Z(2026, 11, 1, 13), Z(2026, 11, 1, 13, 30), pinned=True),
        make_block(x, Z(2026, 11, 2, 7), Z(2026, 11, 2, 8, 40), pinned=True),
        make_block(x, Z(2026, 11, 3, 7), Z(2026, 11, 3, 8, 40), pinned=True),
    ]
    result = plan(profile, [exam], [p, t, x], blocks, NOW)
    assert result.unscheduled == ()
    assert [b.interval for b in result.blocks if b.task_id == t.id] == [
        at(8, 50, 11, 10, 2),
        at(8, 50, 9, 50, 3),
    ]


def test_a_plain_pair_may_share_the_day_of_a_prerequisite_done_earlier_today() -> None:
    exam = make_exam(nov(3))
    p = make_task(exam, 60)
    t = make_task(exam, 60, TaskKind.REVIEW, depends_on=p.id)
    done = make_block(p, Z(2026, 11, 1, 6), Z(2026, 11, 1, 7), status=BlockStatus.DONE)
    result = plan(make_profile(), [exam], [p, t], [done], Z(2026, 11, 1, 7, 30))
    assert [(block.task_id, block.interval) for block in result.blocks] == [
        (p.id, span(6, 7)),
        (t.id, at(7, 30, 8, 30)),
    ]


def test_a_small_remainder_is_five_minutes() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    done = make_block(a, Z(2026, 11, 1, 7), Z(2026, 11, 1, 7, 58), status=BlockStatus.DONE)
    result = plan(make_profile(), [exam], [a], [done], NOW)
    assert [block.interval for block in result.blocks if block.block_id is None] == [
        at(8, 8, 8, 13)
    ]


def test_a_fresh_plan_removes_the_candidates() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    c1 = make_block(a, Z(2026, 11, 1, 10), Z(2026, 11, 1, 11))
    result = plan(make_profile(), [exam], [a], [c1], NOW)
    assert result.removed == (c1.id,)
    assert result.blocks == (
        PlannedBlock(task_id=a.id, interval=span(7, 8), part_index=1, part_count=1, why=LEARN),
    )


def test_history_blocks_do_nothing() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    missed = make_block(a, Z(2026, 11, 1, 7), Z(2026, 11, 1, 8), status=BlockStatus.MISSED)
    past = make_block(a, Z(2026, 11, 1, 9), Z(2026, 11, 1, 10))
    result = plan(make_profile(), [exam], [a], [missed, past], Z(2026, 11, 2, 6))
    assert result.removed == ()
    assert result.blocks == (
        PlannedBlock(
            task_id=a.id, interval=span(7, 8, 2), part_index=1, part_count=1, why=CATCH_UP
        ),
    )


def test_a_block_in_progress_stays() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    running = make_block(a, Z(2026, 11, 1, 7), Z(2026, 11, 1, 8))
    result = plan(make_profile(), [exam], [a], [running], Z(2026, 11, 1, 7, 30))
    assert result.blocks == (
        PlannedBlock(
            task_id=a.id, interval=span(7, 8), part_index=1, part_count=2, block_id=running.id
        ),
        PlannedBlock(
            task_id=a.id, interval=at(8, 10, 9, 10), part_index=2, part_count=2, why=LEARN
        ),
    )
    assert result.removed == ()


def test_duplicate_block_ids_are_rejected() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    block_id = uuid4()
    blocks = [
        make_block(a, Z(2026, 11, 1, 7), Z(2026, 11, 1, 8), id=block_id),
        make_block(a, Z(2026, 11, 1, 9), Z(2026, 11, 1, 10), id=block_id),
    ]
    with pytest.raises(PlannerInputError):
        plan(make_profile(), [exam], [a], blocks, NOW)


@pytest.mark.parametrize("call", [plan, replan])
def test_input_that_is_invalid_two_ways_reports_the_blocks_first(call: Any) -> None:
    """Duplicate block ids and a naive now: the error is about the blocks, as the order
    of the checks has always been (the calendar is built after them)."""
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    block_id = uuid4()
    blocks = [
        make_block(a, Z(2026, 11, 1, 7), Z(2026, 11, 1, 8), id=block_id),
        make_block(a, Z(2026, 11, 1, 9), Z(2026, 11, 1, 10), id=block_id),
    ]
    with pytest.raises(PlannerInputError, match="duplicate block id"):
        call(make_profile(), [exam], [a], blocks, datetime(2026, 11, 1, 6))


@pytest.mark.parametrize("call", [plan, replan])
def test_the_blocks_are_checked_once_per_call(call: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """check_blocks runs at the entry point only: the plans and rounds inside a call get
    blocks the entry point already checked, or that the planner built (_board_with)."""
    exam = make_exam(nov(5))
    a, b = make_task(exam, 120), make_task(exam, 60, optional=True)
    blocks = [make_block(a, Z(2026, 11, 2, 7), Z(2026, 11, 2, 8))]
    real = PLAN_MODULE.check_blocks
    calls: list[int] = []

    def spy(existing_blocks: Any) -> None:
        calls.append(len(existing_blocks))
        real(existing_blocks)

    monkeypatch.setattr(PLAN_MODULE, "check_blocks", spy)
    call(make_profile(), [exam], [a, b], blocks, NOW)
    assert calls == [1]


def test_an_over_budget_simulation_suggests_its_minutes() -> None:
    exam = make_exam(nov(5))
    simulation = make_task(exam, 300, TaskKind.SIMULATION)
    result = plan(make_profile(), [exam], [simulation], [], NOW)
    assert [u.reason for u in result.unscheduled] == [UnscheduledReason.LONGER_THAN_DAILY_MINUTES]
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=300, daily_minutes=300),)


def test_a_shortfall_that_more_minutes_cannot_fix() -> None:
    profile = make_profile(study_windows=frozenset({StudyWindow.EVENING}))
    exam = make_exam(nov(3))
    a = make_task(exam, 240)
    b = make_task(exam, 240)
    result = plan(profile, [exam], [a, b], [], NOW)
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (b.id, UnscheduledReason.NOT_ENOUGH_TIME)
    ]
    assert [block.task_id for block in result.blocks] == [a.id]
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=240, daily_minutes=None),)


def test_more_minutes_fix_a_shortfall() -> None:
    exam = make_exam(nov(3))
    a = make_task(exam, 150)
    b = make_task(exam, 150)
    result = plan(make_profile(), [exam], [a, b], [], NOW)
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (b.id, UnscheduledReason.NOT_ENOUGH_TIME)
    ]
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=150, daily_minutes=300),)


def test_an_optional_task_that_does_not_fit_is_not_a_shortfall() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    extra = make_task(exam, 60, optional=True)
    a, b = make_task(exam, 60), make_task(exam, 60)
    result = plan(make_profile(daily_study_minutes=120), [exam], [extra, a, b], [], NOW)
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (extra.id, UnscheduledReason.OPTIONAL_NO_TIME)
    ]
    assert result.shortfalls == ()


def test_a_shortfall_counts_only_core_minutes() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    a = make_task(exam, 150)
    b = make_task(exam, 150)
    extra = make_task(exam, 120, optional=True)
    result = plan(make_profile(), [exam], [a, b, extra], [], NOW)
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (b.id, UnscheduledReason.NOT_ENOUGH_TIME),
        (extra.id, UnscheduledReason.OPTIONAL_NO_TIME),
    ]
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=150, daily_minutes=300),)


def test_an_optional_task_that_core_work_waits_for_is_a_shortfall() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    a = make_task(exam, 240)
    needed = make_task(exam, 60, optional=True)
    after = make_task(exam, 30, depends_on=needed.id)
    result = plan(make_profile(), [exam], [a, needed, after], [], NOW)
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (needed.id, UnscheduledReason.NOT_ENOUGH_TIME),
        (after.id, UnscheduledReason.DEPENDENCY_NOT_SCHEDULED),
    ]
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=90, daily_minutes=330),)


def test_a_cycle_is_not_a_shortfall() -> None:
    exam = make_exam(nov(5))
    a_id, b_id = uuid4(), uuid4()
    a = make_task(exam, 60, id=a_id, depends_on=b_id)
    b = make_task(exam, 60, id=b_id, depends_on=a_id)
    result = plan(make_profile(), [exam], [a, b], [], NOW)
    assert [u.reason for u in result.unscheduled] == [UnscheduledReason.DEPENDENCY_CYCLE] * 2
    assert result.shortfalls == ()


def test_tasks_that_wait_on_a_cycle_are_not_a_shortfall() -> None:
    exam = make_exam(nov(3))
    a_id, b_id = uuid4(), uuid4()
    a = make_task(exam, 30, id=a_id, depends_on=b_id)
    b = make_task(exam, 30, id=b_id, depends_on=a_id)
    c = make_task(exam, 30, depends_on=a_id)
    d = make_task(exam, 150)
    e = make_task(exam, 150)
    result = plan(make_profile(), [exam], [a, b, c, d, e], [], NOW)
    assert [(u.task_id, u.reason) for u in result.unscheduled] == [
        (a.id, UnscheduledReason.DEPENDENCY_CYCLE),
        (b.id, UnscheduledReason.DEPENDENCY_CYCLE),
        (c.id, UnscheduledReason.DEPENDENCY_NOT_SCHEDULED),
        (e.id, UnscheduledReason.NOT_ENOUGH_TIME),
    ]
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=150, daily_minutes=300),)


def test_an_exam_without_study_days_has_no_suggestion() -> None:
    exam = make_exam(nov(1))  # its last study day is before now
    task = make_task(exam, 90)
    result = plan(make_profile(), [exam], [task], [], NOW)
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=90, daily_minutes=None),)


def test_an_exam_no_budget_can_fix_costs_no_trial_runs(monkeypatch: pytest.MonkeyPatch) -> None:
    """A trial run is an assignment with another daily budget. (Before S47 Task 8 this
    counted every assignment, and plan() made one; settling and its guard make more,
    all with the profile's own budget.)"""
    module = importlib.import_module("app.domain.planner.plan")
    real = module.assign_days
    budgets: list[int] = []

    def counting(*args: Any, **kwargs: Any) -> Any:
        budgets.append(args[0].daily_study_minutes)
        return real(*args, **kwargs)

    monkeypatch.setattr(module, "assign_days", counting)
    exam = make_exam(nov(1))
    result = plan(make_profile(), [exam], [make_task(exam, 90)], [], NOW)
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=90, daily_minutes=None),)
    assert budgets and set(budgets) == {make_profile().daily_study_minutes}


def test_shortfalls_follow_the_exam_order() -> None:
    fixable = make_exam(nov(3))
    hopeless = make_exam(nov(3))
    tasks = [
        make_task(hopeless, 480),
        make_task(hopeless, 480),
        make_task(fixable, 150),
        make_task(fixable, 150),
    ]
    result = plan(make_profile(), [hopeless, fixable], tasks, [], NOW)
    assert [(s.exam_id, s.daily_minutes) for s in result.shortfalls] == [
        (hopeless.id, None),
        (fixable.id, 300),
    ]
    reverse = plan(make_profile(), [fixable, hopeless], tasks, [], NOW)
    assert [s.exam_id for s in reverse.shortfalls] == [fixable.id, hopeless.id]


def test_the_largest_suggestion_is_960() -> None:
    profile = make_profile(
        wake_time=time(6, 0), sleep_time=time(2, 0), study_windows=frozenset(StudyWindow)
    )
    exam = make_exam(nov(3))
    a = make_task(exam, 480)
    b = make_task(exam, 480)
    result = plan(profile, [exam], [a, b], [], NOW)
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=960, daily_minutes=960),)


def test_a_budget_off_the_step_starts_the_sweep_at_the_next_step() -> None:
    exam = make_exam(nov(3))
    a = make_task(exam, 60)
    b = make_task(exam, 60)
    result = plan(make_profile(daily_study_minutes=100), [exam], [a, b], [], NOW)
    assert [u.task_id for u in result.unscheduled] == [b.id]
    assert result.shortfalls == (ExamShortfall(exam_id=exam.id, minutes=60, daily_minutes=120),)


def test_rejects_what_is_not_an_existing_block() -> None:
    exam = make_exam(nov(5))
    with pytest.raises(PlannerInputError):
        plan(make_profile(), [exam], [], [span(7, 8)], NOW)  # type: ignore[list-item]


def test_same_input_same_output() -> None:
    exam = make_exam(nov(5))
    tasks = [make_task(exam, 300)]
    assert plan(make_profile(), [exam], tasks, [], NOW) == plan(
        make_profile(), [exam], tasks, [], NOW
    )


def test_a_plan_spreads_and_drops_the_least_important_core_work() -> None:
    """plan() assigns with spread (S47 Task 5): of 540 minutes for 360, the recalls
    and the lighter practice are reported, not what comes last in the input."""
    exam = make_exam(nov(5))  # study days November 1-3
    profile = make_profile(
        wake_time=time(8, 0),
        sleep_time=time(21, 0),
        daily_study_minutes=120,
        study_windows=frozenset(StudyWindow),
    )  # one window of 720 a day
    learn = make_task(exam, 120, topic_weight=2)
    light_practice = make_task(exam, 120, TaskKind.PRACTICE, topic_weight=1)
    heavy_practice = make_task(exam, 120, TaskKind.PRACTICE, topic_weight=5)
    final = make_task(exam, 120, TaskKind.FINAL_REVIEW, topic_weight=5)
    light_recall = make_task(exam, 30, TaskKind.RECALL, topic_weight=1)
    heavy_recall = make_task(exam, 30, TaskKind.RECALL, topic_weight=5)
    tasks = [learn, light_practice, heavy_practice, final, light_recall, heavy_recall]
    result = plan(profile, [exam], tasks, [], NOW)
    assert {block.task_id for block in result.blocks} == {learn.id, heavy_practice.id, final.id}
    assert [(item.task_id, item.reason) for item in result.unscheduled] == [
        (task.id, UnscheduledReason.NOT_ENOUGH_TIME)
        for task in (light_practice, light_recall, heavy_recall)
    ]


def test_a_plan_reports_no_core_work_where_the_plain_fill_reports_none() -> None:
    """Two exams, A's learn and the practice that waits for it with B's learn, through
    plan(): exam A's practice falls, and still goes on A's day, before exam B's work."""
    profile = make_profile(wake_time=time(8), sleep_time=time(14), daily_study_minutes=300)
    a, b = make_exam(nov(3)), make_exam(nov(5))
    learn = make_task(a, 140)
    practice = make_task(a, 130, TaskKind.PRACTICE, depends_on=learn.id)
    b_learn = make_task(b, 120)
    result = plan(profile, [a, b], [learn, practice, b_learn], [], NOW)
    assert result.unscheduled == ()
    days = {block.task_id: block.interval.start.date() for block in result.blocks}
    assert days == {learn.id: nov(1), practice.id: nov(1), b_learn.id: nov(2)}


# S47 Task 8: a plan settles. plan() plans again around its own blocks until nothing
# more goes in, so replan() right after it adds nothing (N4).


def _wide(daily: int) -> Any:
    """One window of 720 a day (08:00-20:00 in Israel), and this budget."""
    return make_profile(
        wake_time=time(8, 0),
        sleep_time=time(21, 0),
        daily_study_minutes=daily,
        study_windows=frozenset(StudyWindow),
    )


def _minutes_by_day(blocks: Any) -> dict[UUID, list[tuple[date, int]]]:
    """Task -> (day, minutes) of its blocks, in time order."""
    by_task: dict[UUID, list[tuple[date, int]]] = defaultdict(list)
    for block in sorted(blocks, key=lambda block: block.interval.start):
        by_task[block.task_id].append((block.interval.start.date(), block.interval.minutes))
    return by_task


def test_a_whole_task_with_no_day_left_is_split_over_the_leftovers() -> None:
    """Test 1: four days of 300, thirteen practice tasks of 85. Each day holds three
    whole (255) and 45 minutes are left; the thirteenth has no whole day, so it goes in
    two parts, 45 and 40, and nothing is reported. A single fill reports it, and a
    replan right after the plan adds nothing."""
    exam = make_exam(nov(6))  # study days November 1-4
    profile = _wide(300)
    tasks = [make_task(exam, 85, TaskKind.PRACTICE) for _ in range(13)]
    single = assign_days(profile, [exam], tasks, NOW, spread=True)
    assert [(item.task_id, item.minutes) for item in single.unscheduled] == [(tasks[-1].id, 85)]

    result = plan(profile, [exam], tasks, [], NOW)
    assert result.unscheduled == ()
    assert result.shortfalls == ()
    parts = _minutes_by_day(result.blocks)
    assert parts[tasks[-1].id] == [(nov(1), 45), (nov(2), 40)]
    assert all(len(parts[task.id]) == 1 for task in tasks[:-1])
    day_minutes: dict[date, int] = defaultdict(int)
    for block in result.blocks:
        day_minutes[block.interval.start.date()] += block.interval.minutes
    assert dict(day_minutes) == {nov(1): 300, nov(2): 295, nov(3): 255, nov(4): 255}

    again = replan(profile, [exam], tasks, as_existing(result), NOW)
    assert again.removed == ()
    assert all(block.block_id is not None for block in again.blocks)
    assert again.unscheduled == ()


def test_a_split_by_settling_needs_no_guard() -> None:
    """Thirteen practice tasks of 85 on four study days with one window of 480 and a
    budget of 300: the spread fill alone, and the fill without spread, leave a whole
    task in the report; settling splits it, and the guard has nothing to
    replace (fallback None)."""
    exam = make_exam(NOW.date() + timedelta(days=5))
    profile = make_profile(daily_study_minutes=300)
    tasks = [make_task(exam, 85, TaskKind.PRACTICE) for _ in range(13)]
    for spread in (True, False):
        single = assign_days(profile, [exam], tasks, NOW, spread=spread)
        assert [(item.minutes, item.reason) for item in single.unscheduled] == [
            (85, UnscheduledReason.NOT_ENOUGH_TIME)
        ]
    result = plan(profile, [exam], tasks, [], NOW)
    assert result.unscheduled == ()
    assert result.fallback is None
    assert [minutes for _, minutes in _minutes_by_day(result.blocks)[tasks[-1].id]] == [45, 40]


def test_a_day_the_blocks_fill_is_not_enough_time_in_plan_and_replan() -> None:
    """Test 2: one study day (November 1, 08:00-14:00 in Israel) and three learn tasks of
    140, 130 and 60. Two go in; the third is reported not_enough_time, by plan() and by a
    replan right after it, whose blocks leave the exam no study window: an exam has no
    study days only when it has none without the blocks either."""
    profile = make_profile(wake_time=time(8), sleep_time=time(14), daily_study_minutes=300)
    exam = make_exam(nov(3))
    first, second, third = make_task(exam, 140), make_task(exam, 130), make_task(exam, 60)
    tasks = [first, second, third]
    result = plan(profile, [exam], tasks, [], NOW)
    assert [(block.task_id, block.interval.start) for block in result.blocks] == [
        (first.id, Z(2026, 11, 1, 7)),
        (second.id, Z(2026, 11, 1, 9, 50)),
    ]
    reported = [(item.task_id, item.minutes, item.reason) for item in result.unscheduled]
    assert reported == [(third.id, 60, UnscheduledReason.NOT_ENOUGH_TIME)]
    again = replan(profile, [exam], tasks, as_existing(result), NOW)
    assert again.removed == ()
    assert [b.interval for b in again.blocks] == [b.interval for b in result.blocks]
    assert [(item.task_id, item.minutes, item.reason) for item in again.unscheduled] == reported
    assert result.shortfalls == again.shortfalls


def test_core_work_settles_before_optional_work_is_offered() -> None:
    """Test 6: the board of test 1 and four optional recalls of 20, first in the input.
    The thirteenth practice still goes in two parts (45 and 40), no core work is
    reported, and the four recalls are on the other two days, two on each. Offered
    together, the recalls would take the leftovers and the thirteenth would be reported."""
    exam = make_exam(nov(6))
    profile = _wide(300)
    extras = [make_task(exam, 20, TaskKind.RECALL, optional=True) for _ in range(4)]
    practice = [make_task(exam, 85, TaskKind.PRACTICE) for _ in range(13)]
    result = plan(profile, [exam], [*extras, *practice], [], NOW)
    assert result.unscheduled == ()
    parts = _minutes_by_day(result.blocks)
    assert parts[practice[-1].id] == [(nov(1), 45), (nov(2), 40)]
    extra_days = sorted(day for extra in extras for day, _ in parts[extra.id])
    assert extra_days == [nov(3), nov(3), nov(4), nov(4)]
    again = replan(profile, [exam], [*extras, *practice], as_existing(result), NOW)
    assert again.removed == ()
    assert all(block.block_id is not None for block in again.blocks)


def test_the_guard_judges_a_settled_plan() -> None:
    """Step 15a in plan(): on two exams, A's learn and the practice that waits for it with
    B's practice. The spread plan, settled, still reports A's practice; the fill without
    spread, settled, reports nothing, so it is the plan and fallback says why. Without
    spread (_spread=False) there is never a fallback."""
    profile = make_profile(wake_time=time(8), sleep_time=time(14), daily_study_minutes=300)
    a, b = make_exam(nov(3)), make_exam(nov(5))
    learn = make_task(a, 140)
    practice = make_task(a, 130, TaskKind.PRACTICE, depends_on=learn.id)
    b_practice = make_task(b, 120, TaskKind.PRACTICE)
    tasks = [learn, practice, b_practice]
    result = plan(profile, [a, b], tasks, [], NOW)
    assert result.fallback is FillFallback.BASE_REPORTS_NONE
    assert result.unscheduled == ()
    base = PLAN_MODULE.plan(profile, [a, b], tasks, [], NOW, _spread=False)
    assert base.fallback is None
    assert (base.blocks, base.unscheduled) == (result.blocks, result.unscheduled)

    # Both settled plans report B's custom, of a kind that never falls: the spread stays.
    early, late = make_exam(nov(3), difficulty=5), make_exam(nov(3), difficulty=3)
    a_learn = make_task(early, 160)
    a_practice = make_task(early, 240, TaskKind.PRACTICE, depends_on=a_learn.id)
    b_learn = make_task(late, 30)
    b_custom = make_task(late, 60, TaskKind.CUSTOM, depends_on=b_learn.id)
    both = [a_learn, a_practice, b_learn, b_custom]
    kept = plan(make_profile(daily_study_minutes=480), [early, late], both, [], NOW)
    assert [item.task_id for item in kept.unscheduled] == [b_custom.id]
    assert kept.fallback is None


@pytest.mark.parametrize(
    ("spread_core", "spread_fixed", "base_core", "base_fixed", "expected"),
    [
        (45, 0, 0, 0, True),  # the fill of today reports no core work
        (160, 60, 100, 0, True),  # it reports less of the kinds that never fall
        (90, 0, 30, 0, False),  # a task that may fall for one that may: the trade
    ],
)
def test_prefer_base(
    spread_core: int, spread_fixed: int, base_core: int, base_fixed: int, expected: bool
) -> None:
    assert PLAN_MODULE._prefer_base(spread_core, spread_fixed, base_core, base_fixed) is expected


def test_the_guard_runs_only_when_a_settled_plan_reports_core_work(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[int, ...]] = []
    real = PLAN_MODULE._prefer_base

    def counted(*args: int) -> bool:
        calls.append(args)
        return bool(real(*args))

    monkeypatch.setattr(PLAN_MODULE, "_prefer_base", counted)
    exam = make_exam(nov(5))
    plan(make_profile(), [exam], [make_task(exam, 60)], [], NOW)
    assert calls == []  # nothing in the report: no second fill
    exam = make_exam(nov(3))  # one study day of 240
    tasks = [make_task(exam, 200), make_task(exam, 60, TaskKind.PRACTICE)]
    plan(make_profile(), [exam], tasks, [], NOW)
    assert calls == [(60, 0, 60, 0)]
    # A whole task that settling splits leaves nothing to compare.
    exam = make_exam(nov(6))
    tasks = [make_task(exam, 85, TaskKind.PRACTICE) for _ in range(13)]
    plan(_wide(300), [exam], tasks, [], NOW)
    assert calls == [(60, 0, 60, 0)]


# S47 Task 19: before the guard takes the plain plan, the rounds yield (K14(a)).


def test_a_round_that_removes_a_block_leaves_no_task_unaccounted() -> None:
    """_settle keeps its result when a round removes a block (it should not happen). What
    that round placed is then not in the blocks, so it is in the report: no task of the
    round goes missing."""
    from app.domain.planner import PlanResult, Unscheduled

    placed, reported = uuid4(), uuid4()

    def empty(**fields: Any) -> PlanResult:
        return PlanResult(
            **{"blocks": (), "removed": (), "unscheduled": (), "warnings": (), "shortfalls": ()}
            | fields
        )

    def again(board: Any) -> PlanResult:
        return empty(
            blocks=(PlannedBlock(task_id=placed, interval=span(7, 8), part_index=1, part_count=1),),
            removed=(uuid4(),),
            unscheduled=(
                Unscheduled(task_id=reported, minutes=30, reason=UnscheduledReason.NOT_ENOUGH_TIME),
            ),
        )

    settled = PLAN_MODULE._settle([], empty(), again, offer=True)
    assert settled.blocks == ()
    assert {item.task_id: item.minutes for item in settled.unscheduled} == {
        placed: 60,
        reported: 30,
    }


def test_settled_with_the_yield_covers_every_task_and_keeps_the_learn_after_its_recall() -> None:
    """_settled with spread and rounds_yield on a board where a learn waits for a recall:
    that recall is not round work, so it goes with the list, before the learn; the free
    recall and the final review are round work, offered in stage 1b. Every todo task is
    placed or reported."""
    from app.domain.planner.dependencies import optional_layer

    exam = make_exam(nov(5))
    recall = make_task(exam, 30, TaskKind.RECALL)
    learn = make_task(exam, 60, depends_on=recall.id)
    free = make_task(exam, 30, TaskKind.RECALL)
    final = make_task(exam, 30, TaskKind.FINAL_REVIEW)
    tasks = [recall, learn, free, final]
    result, _, _ = PLAN_MODULE._settled(
        make_profile(),
        [exam],
        tasks,
        [],
        NOW,
        True,
        True,
        optional_layer(tasks),
        spread=True,
        rounds_yield=True,
    )
    placed = {block.task_id for block in result.blocks}
    reported = {item.task_id for item in result.unscheduled}
    assert {task.id for task in tasks} <= placed | reported
    assert {recall.id, learn.id} <= placed
    recall_end = max(b.interval.end for b in result.blocks if b.task_id == recall.id)
    learn_start = min(b.interval.start for b in result.blocks if b.task_id == learn.id)
    assert learn_start >= recall_end


def test_the_release_keeps_the_why_of_each_round_through_several_rounds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """_release_optional with three rounds (the plan is stubbed): a block that an earlier
    round placed comes back on the next round's board as a block that stays, with no
    why, and the result gives it the why it was placed with; the block of the last round
    keeps its own."""
    from app.domain.planner import PlanResult, Unscheduled

    exam = make_exam(nov(5))
    optional = make_task(exam, 30, optional=True)
    core = [make_task(exam, 30) for _ in range(3)]
    stored = make_block(optional, Z(2026, 11, 2, 7), Z(2026, 11, 2, 8))
    whys = [BlockWhy(code=WhyCode.PHASE_LEARN), CATCH_UP, BlockWhy(code=WhyCode.PHASE_FINAL)]
    # Core minutes in the report fall from round to round: 90, 60, 30, 0.
    calls: list[int] = []

    def fake_plan(
        profile: Profile, exams: Any, tasks: Any, board: Any, now: Any, **_: Any
    ) -> tuple[PlanResult, Any]:
        round_ = len(calls)
        calls.append(round_)
        kept = tuple(
            PlannedBlock(
                task_id=block.task_id,
                interval=block.interval,
                part_index=1,
                part_count=1,
                block_id=block.id,
            )
            for block in board
        )
        new = PlannedBlock(
            task_id=core[round_].id,
            interval=span(9 + round_, 10 + round_),
            part_index=1,
            part_count=1,
            why=whys[round_],
        )
        report = tuple(
            Unscheduled(task_id=task.id, minutes=30, reason=UnscheduledReason.NOT_ENOUGH_TIME)
            for task in core[round_ + 1 :]
        )
        result = PlanResult(
            blocks=(*kept, new),
            removed=(),
            unscheduled=report,
            warnings=(),
            shortfalls=(),
        )
        return result, lambda: ()

    monkeypatch.setattr(PLAN_MODULE, "_plan", fake_plan)
    first = PlanResult(
        blocks=(
            PlannedBlock(
                task_id=optional.id,
                interval=stored.interval,
                part_index=1,
                part_count=1,
                block_id=stored.id,
            ),
        ),
        removed=(),
        unscheduled=tuple(
            Unscheduled(task_id=task.id, minutes=30, reason=UnscheduledReason.NOT_ENOUGH_TIME)
            for task in core
        ),
        warnings=(),
        shortfalls=(),
    )
    chosen, _ = PLAN_MODULE._release_optional(
        make_profile(),
        [exam],
        [optional, *core],
        [stored],
        NOW,
        (first, lambda: ()),
        frozenset({optional.id}),
        PLAN_MODULE.StudyCalendar(make_profile(), [exam], NOW),
    )
    assert len(calls) == 3
    assert [(block.task_id, block.why, block.block_id) for block in chosen.blocks] == [
        (optional.id, None, stored.id),
        *((task.id, why, None) for task, why in zip(core, whys, strict=True)),
    ]


def rounds_yield_board() -> tuple[Profile, list[Exam], list[Task], datetime]:
    """One exam with ten study days of 180 (December 6-15, as in chapter 4) and five
    topics: a learn and a practice that waits for it, a first recall two days after the
    learn, and a final review, 1,495 minutes in all. Found by a search (task-19-work):
    the settled spread reports practice, since the final reviews grow the final zone
    back into the practice phase; the plain fill places everything."""
    profile = Profile(
        timezone=JLM,
        wake_time=time(8, 0),
        sleep_time=time(0, 30),
        daily_study_minutes=180,
        study_windows=frozenset({StudyWindow.MORNING, StudyWindow.AFTERNOON, StudyWindow.EVENING}),
        rest_days_before_exam=1,
    )
    now = datetime(2026, 12, 6, 8, 0, tzinfo=JLM)
    exam = Exam(id=uuid5(NAMESPACE_OID, "exam"), exam_date=date(2026, 12, 17), difficulty=3)

    def tid(name: str) -> UUID:
        return uuid5(NAMESPACE_OID, name)

    def add(name: str, number: int, minutes: int, kind: TaskKind, **fields: Any) -> None:
        weight = weights[number - 1]
        tasks.append(
            make_task(
                exam,
                minutes,
                kind,
                id=tid(f"{name}{number}"),
                topic_id=tid(f"T{number}"),
                topic_weight=weight,
                **fields,
            )
        )

    learns, practice, weights = (60, 120, 90, 120, 150), (120, 90, 90, 60, 150), (3, 4, 2, 1, 3)
    tasks: list[Task] = []
    topics = range(1, len(weights) + 1)
    for number in topics:
        add("L", number, learns[number - 1], TaskKind.LEARN)
        add("P", number, practice[number - 1], TaskKind.PRACTICE, depends_on=tid(f"L{number}"))
    for number in topics:
        add("R", number, 20, TaskKind.RECALL, depends_on=tid(f"L{number}"), gap_days=2)
    for number in topics:
        add("F", number, 30 + 15 * weights[number - 1], TaskKind.FINAL_REVIEW)
    return profile, [exam], tasks, now


def test_the_rounds_yield_before_the_guard_takes_the_plain_plan() -> None:
    """Test 2: on rounds_yield_board, without the yield the guard takes the plain plan
    (base_reports_none); with it, plan() takes the spread in which the rounds yield: no
    report, and each final review on the day of its topic's last practice or after it.

    The per-topic assertion holds for this pinned board only, not in general: the
    finals-back pass puts a held final review on the latest day that still holds it,
    and on a tighter board that day can come before its topic's practice (the board of
    1,585 minutes the search found first, task-19-work/find_unit.py)."""
    profile, exams, tasks, now = rounds_yield_board()
    spread = assign_days(profile, exams, tasks, now, spread=True)
    assert any(
        item.task_id in {task.id for task in tasks if task.kind is TaskKind.PRACTICE}
        for item in spread.unscheduled
    )
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(PLAN_MODULE, "_has_round_work", lambda *_: False)
        assert plan(profile, exams, tasks, [], now).fallback is FillFallback.BASE_REPORTS_NONE
    result = plan(profile, exams, tasks, [], now)
    assert result.fallback is FillFallback.ROUNDS_YIELD
    assert result.unscheduled == ()
    assert result.shortfalls == ()
    days: dict[UUID, list[date]] = defaultdict(list)
    for block in result.blocks:
        days[block.task_id].append(study_date(profile, block.interval.start))
    for final in (task for task in tasks if task.kind is TaskKind.FINAL_REVIEW):
        (practice,) = (
            task
            for task in tasks
            if task.kind is TaskKind.PRACTICE and task.topic_id == final.topic_id
        )
        assert min(days[final.id]) >= max(days[practice.id])


def test_the_thirteen_practice_tasks_plan_as_without_the_yield() -> None:
    """Thirteen practice tasks of 85 and no round work: the spread holds (fallback None),
    and plan() is the same with the yield's branch switched off. This shows only that
    the branch leaves this plan alone; that the assignment without the yield offers what
    it would with no round work is
    test_without_the_yield_the_assignment_offers_what_it_did (test_phases.py)."""
    exam = make_exam(nov(6))
    profile = _wide(300)
    tasks = [make_task(exam, 85, TaskKind.PRACTICE) for _ in range(13)]
    result = plan(profile, [exam], tasks, [], NOW)
    assert result.fallback is None
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(PLAN_MODULE, "_has_round_work", lambda *_: False)
        assert plan(profile, [exam], tasks, [], NOW) == result
