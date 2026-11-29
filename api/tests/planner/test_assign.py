from collections.abc import Callable, Sequence
from datetime import UTC, date, datetime, time
from types import MappingProxyType
from uuid import uuid4

import pytest

from app.domain.planner import (
    DayAssignment,
    Exam,
    Interval,
    PlannerInputError,
    PlanWarning,
    Profile,
    StudyWindow,
    Task,
    TaskKind,
    TaskStatus,
    Unscheduled,
    UnscheduledReason,
    WarningCode,
    assign_days,
    day_fits,
    planning_capacity,
    resolve_dependencies,
    study_days,
    wait_days,
)
from app.domain.planner import assign as assign_module
from tests.planner.factories import NOW, NY, by_day, make_exam, make_profile, make_task

# make_profile(): one window, 07:00Z-15:00Z (480 minutes), and a budget of 240.
# An exam on November 5 has study days November 1-3 (one rest day).


def Z(y: int, mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=UTC)


def nov(day: int) -> date:
    return date(2026, 11, day)


def assign(
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    now: datetime = NOW,
    profile: Profile | None = None,
) -> DayAssignment:
    return assign_days(profile or make_profile(), exams, tasks, now)


def unscheduled(
    task: Task, reason: UnscheduledReason, blocked_by: Task | None = None
) -> Unscheduled:
    return Unscheduled(
        task_id=task.id,
        minutes=task.estimated_minutes,
        reason=reason,
        blocked_by=None if blocked_by is None else blocked_by.id,
    )


def test_tasks_fill_days_within_the_budget() -> None:
    exam = make_exam(nov(5))
    t1, t2, t3 = (make_task(exam, 120) for _ in range(3))
    result = assign([exam], [t1, t2, t3])
    assert by_day(result) == {
        nov(1): [(t1.id, 120), (t2.id, 120)],
        nov(2): [(t3.id, 120)],
    }
    assert result.unscheduled == ()


def test_learning_and_review_before_practice() -> None:
    exam = make_exam(nov(5))
    practice = make_task(exam, 60, TaskKind.PRACTICE)
    learn = make_task(exam, 60)
    review = make_task(exam, 60, TaskKind.REVIEW)
    result = assign([exam], [practice, learn, review])
    assert by_day(result) == {nov(1): [(learn.id, 60), (review.id, 60), (practice.id, 60)]}


def test_earliest_exam_first() -> None:
    a = make_exam(nov(10), difficulty=1)
    b = make_exam(nov(5), difficulty=5)
    ta, tb = make_task(a, 240), make_task(b, 240)
    result = assign([a, b], [ta, tb])
    assert by_day(result) == {nov(1): [(tb.id, 240)], nov(2): [(ta.id, 240)]}


def test_difficulty_breaks_ties() -> None:
    a = make_exam(nov(5), difficulty=2)
    b = make_exam(nov(5), difficulty=4)
    ta, tb = make_task(a, 240), make_task(b, 240)
    result = assign([a, b], [ta, tb])
    assert by_day(result) == {nov(1): [(tb.id, 240)], nov(2): [(ta.id, 240)]}


def _two_exams() -> tuple[list[Exam], list[Task], list[Task], list[Task]]:
    """Exam A on November 5 and B on November 8, four 120-minute tasks each, interleaved."""
    a, b = make_exam(nov(5)), make_exam(nov(8))
    a_tasks = [make_task(a, 120) for _ in range(4)]
    b_tasks = [make_task(b, 120) for _ in range(4)]
    tasks = [task for pair in zip(b_tasks, a_tasks, strict=True) for task in pair]
    return [b, a], tasks, a_tasks, b_tasks


def test_a_day_belongs_to_one_exam() -> None:
    exams, tasks, (a1, a2, a3, a4), (b1, b2, b3, b4) = _two_exams()
    result = assign(exams, tasks)
    assert by_day(result) == {
        nov(1): [(a1.id, 120), (a2.id, 120)],
        nov(2): [(a3.id, 120), (a4.id, 120)],
        nov(3): [(b1.id, 120), (b2.id, 120)],
        nov(4): [(b3.id, 120), (b4.id, 120)],
    }
    assert result.unscheduled == ()


def test_smaller_task_fills_the_rest_of_the_day() -> None:
    a, b = make_exam(nov(5)), make_exam(nov(8))
    a1, a2, small = make_task(a, 180), make_task(a, 180), make_task(b, 60)
    result = assign([a, b], [a1, a2, small])
    assert by_day(result) == {
        nov(1): [(a1.id, 180), (small.id, 60)],
        nov(2): [(a2.id, 180)],
    }


def test_task_longer_than_a_day_spans_days() -> None:
    exam = make_exam(nov(5))
    task = make_task(exam, 600, TaskKind.CUSTOM)
    result = assign([exam], [task])
    assert by_day(result) == {
        nov(1): [(task.id, 240)],
        nov(2): [(task.id, 240)],
        nov(3): [(task.id, 120)],
    }
    assert result.unscheduled == ()


def test_last_part_is_at_least_30_minutes() -> None:
    exam = make_exam(nov(5))
    task = make_task(exam, 500, TaskKind.CUSTOM)
    result = assign([exam], [task])
    assert by_day(result) == {
        nov(1): [(task.id, 240)],
        nov(2): [(task.id, 230)],
        nov(3): [(task.id, 30)],
    }


def test_long_task_is_all_or_nothing() -> None:
    exam = make_exam(nov(4))
    task = make_task(exam, 600, TaskKind.CUSTOM)
    result = assign([exam], [task])
    assert [plan.day.date for plan in result.days] == [nov(1), nov(2)]
    assert by_day(result) == {}
    assert result.unscheduled == (unscheduled(task, UnscheduledReason.NOT_ENOUGH_TIME),)


def test_failed_long_task_frees_its_days() -> None:
    exam = make_exam(nov(4))  # study days November 1-2
    long = make_task(exam, 600, TaskKind.CUSTOM)
    practice = make_task(exam, 60, TaskKind.PRACTICE)
    after = make_task(exam, 60, depends_on=long.id)
    result = assign([exam], [long, practice, after])
    assert by_day(result) == {nov(1): [(practice.id, 60)]}
    assert result.unscheduled == (
        unscheduled(long, UnscheduledReason.NOT_ENOUGH_TIME),
        unscheduled(after, UnscheduledReason.DEPENDENCY_NOT_SCHEDULED, blocked_by=long),
    )


def test_only_the_first_failed_long_task_is_dropped() -> None:
    a = make_exam(nov(4))  # study days November 1-2
    b = make_exam(nov(6))  # study days November 1-4
    long_a = make_task(a, 600, TaskKind.CUSTOM)
    long_b = make_task(b, 600, TaskKind.CUSTOM)
    # First run: A takes November 1-2 and fails, so B starts on November 3 and fails too.
    result = assign([a, b], [long_a, long_b])
    assert by_day(result) == {
        nov(1): [(long_b.id, 240)],
        nov(2): [(long_b.id, 240)],
        nov(3): [(long_b.id, 120)],
    }
    assert result.unscheduled == (unscheduled(long_a, UnscheduledReason.NOT_ENOUGH_TIME),)


def test_a_later_exams_long_task_does_not_take_an_earlier_exams_day() -> None:
    a = make_exam(nov(4))  # study days November 1-2
    b = make_exam(nov(10))  # study days November 1-8
    a1, a2 = make_task(a, 200), make_task(a, 240)
    long_b = make_task(b, 600, TaskKind.CUSTOM)
    result = assign([a, b], [a1, a2, long_b])
    # B's long task starts in what is left of November 1, but on November 2 A's
    # task goes first, and B goes on after A's last day.
    assert by_day(result) == {
        nov(1): [(a1.id, 200), (long_b.id, 40)],
        nov(2): [(a2.id, 240)],
        nov(3): [(long_b.id, 240)],
        nov(4): [(long_b.id, 240)],
        nov(5): [(long_b.id, 80)],
    }
    assert result.unscheduled == ()


def test_the_failed_long_task_of_the_earliest_exam_is_dropped() -> None:
    a = make_exam(nov(4))  # study days November 1-2
    b = make_exam(nov(5))  # study days November 1-3
    simulation = make_task(a, 60, TaskKind.SIMULATION)
    long_a = make_task(a, 600, TaskKind.CUSTOM, depends_on=simulation.id)
    long_b = make_task(b, 600, TaskKind.CUSTOM)
    result = assign([a, b], [simulation, long_a, long_b])
    # First run: B's long task starts first, on November 1, since A's waits for the
    # simulation. On November 2 A's goes first, and both fail. A's is dropped, as
    # it is of the earlier exam, and B's then fits.
    assert by_day(result) == {
        nov(1): [(simulation.id, 60), (long_b.id, 180)],
        nov(2): [(long_b.id, 240)],
        nov(3): [(long_b.id, 180)],
    }
    assert result.unscheduled == (unscheduled(long_a, UnscheduledReason.NOT_ENOUGH_TIME),)


def test_dependent_comes_after_its_prerequisite() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    b = make_task(exam, 60, depends_on=a.id)
    result = assign([exam], [b, a])
    assert by_day(result) == {nov(1): [(a.id, 60), (b.id, 60)]}


@pytest.mark.parametrize(
    "status",
    [
        pytest.param(TaskStatus.DONE, id="done"),
        pytest.param(TaskStatus.SKIPPED, id="skipped"),
        pytest.param(None, id="missing"),
    ],
)
def test_done_skipped_or_missing_prerequisite_does_not_block(status: TaskStatus | None) -> None:
    exam = make_exam(nov(5))
    others = [] if status is None else [make_task(exam, 60, status=status)]
    prerequisite = others[0].id if others else uuid4()
    b = make_task(exam, 60, depends_on=prerequisite)
    result = assign([exam], [*others, b])
    assert by_day(result) == {nov(1): [(b.id, 60)]}
    assert result.unscheduled == ()


def test_dependency_cycle() -> None:
    exam = make_exam(nov(5))
    a_id, b_id = uuid4(), uuid4()
    a = make_task(exam, 60, id=a_id, depends_on=b_id)
    b = make_task(exam, 60, id=b_id, depends_on=a_id)
    c = make_task(exam, 60, depends_on=a_id)
    result = assign([exam], [a, b, c])
    assert by_day(result) == {}
    assert result.unscheduled == (
        unscheduled(a, UnscheduledReason.DEPENDENCY_CYCLE),
        unscheduled(b, UnscheduledReason.DEPENDENCY_CYCLE),
        unscheduled(c, UnscheduledReason.DEPENDENCY_NOT_SCHEDULED, blocked_by=a),
    )


def test_prerequisite_finished_too_late() -> None:
    y = make_exam(nov(3))  # one study day, November 1
    x = make_exam(nov(10))
    q = make_task(y, 240)
    p = make_task(x, 60)
    t = make_task(y, 60, depends_on=p.id)
    result = assign([y, x], [q, t, p])
    assert by_day(result) == {nov(1): [(q.id, 240)], nov(2): [(p.id, 60)]}
    assert result.unscheduled == (
        unscheduled(t, UnscheduledReason.DEPENDENCY_TOO_LATE, blocked_by=p),
    )


def test_a_gap_waits_calendar_days_after_the_prerequisite() -> None:
    exam = make_exam(nov(5))  # study days November 1-3
    learn = make_task(exam, 60)
    recall = make_task(exam, 20, TaskKind.RECALL, depends_on=learn.id, gap_days=2)
    result = assign([exam], [recall, learn])
    assert by_day(result) == {nov(1): [(learn.id, 60)], nov(3): [(recall.id, 20)]}
    assert result.unscheduled == ()


def test_a_gap_goes_on_the_first_study_day_far_enough() -> None:
    exam = make_exam(nov(6))  # study days November 1-4
    learn = make_task(exam, 60)
    recall = make_task(exam, 20, TaskKind.RECALL, depends_on=learn.id, gap_days=2)
    # Busy all of November 3 (local, UTC+2): it keeps no window.
    busy = [Interval(Z(2026, 11, 2, 22), Z(2026, 11, 3, 22))]
    result = assign_days(make_profile(), [exam], [recall, learn], NOW, busy)
    assert by_day(result) == {nov(1): [(learn.id, 60)], nov(4): [(recall.id, 20)]}
    assert result.unscheduled == ()


def test_a_gap_past_the_last_study_day_is_too_late() -> None:
    exam = make_exam(nov(4))  # study days November 1-2
    learn = make_task(exam, 60)
    recall = make_task(exam, 20, TaskKind.RECALL, depends_on=learn.id, gap_days=2)
    result = assign([exam], [recall, learn])
    assert by_day(result) == {nov(1): [(learn.id, 60)]}
    assert result.unscheduled == (
        unscheduled(recall, UnscheduledReason.DEPENDENCY_TOO_LATE, blocked_by=learn),
    )


@pytest.mark.parametrize(
    ("p_kind", "t_kind", "gap", "wait"),
    [
        pytest.param(TaskKind.LEARN, TaskKind.PRACTICE, 0, 0, id="plain"),
        pytest.param(TaskKind.LEARN, TaskKind.RECALL, 2, 2, id="gap"),
        pytest.param(TaskKind.SIMULATION, TaskKind.SIMULATION_REVIEW, 0, 1, id="simulation"),
        pytest.param(TaskKind.LEARN, TaskKind.SIMULATION, 0, 1, id="simulation-dependent"),
        pytest.param(TaskKind.SIMULATION, TaskKind.RECALL, 3, 3, id="gap-over-simulation"),
    ],
)
def test_wait_days(p_kind: TaskKind, t_kind: TaskKind, gap: int, wait: int) -> None:
    exam = make_exam(nov(5))
    prerequisite = make_task(exam, 60, p_kind)
    task = make_task(exam, 20, t_kind, depends_on=prerequisite.id, gap_days=gap)
    assert wait_days(task, prerequisite) == wait


def test_used_minutes_shrink_a_days_budget() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    result = assign_days(make_profile(), [exam], [a], NOW, used={nov(1): 180})
    assert by_day(result) == {nov(2): [(a.id, 120)]}


def test_used_minutes_make_a_task_span_days() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 180)
    used = {nov(1): 150, nov(2): 150, nov(3): 150}
    result = assign_days(make_profile(), [exam], [a], NOW, used=used)
    assert by_day(result) == {nov(1): [(a.id, 90)], nov(2): [(a.id, 90)]}


def test_a_day_with_a_simulation_takes_no_other() -> None:
    exam = make_exam(nov(5))
    simulation = make_task(exam, 60, TaskKind.SIMULATION)
    result = assign_days(
        make_profile(), [exam], [simulation], NOW, simulation_days=[nov(1), nov(2), nov(3)]
    )
    assert by_day(result) == {}
    assert result.unscheduled == (unscheduled(simulation, UnscheduledReason.NO_CONTIGUOUS_WINDOW),)
    others = assign_days(make_profile(), [exam], [simulation], NOW, simulation_days=[nov(3)])
    assert by_day(others) == {nov(2): [(simulation.id, 60)]}


def test_a_task_that_fits_whole_only_before_its_after_day_spans_the_later_days() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 200)
    used = {nov(1): 30, nov(2): 100, nov(3): 100}
    result = assign_days(make_profile(), [exam], [a], NOW, used=used, after={a.id: nov(1)})
    assert by_day(result) == {nov(2): [(a.id, 140)], nov(3): [(a.id, 60)]}
    assert result.unscheduled == ()


def test_a_simulation_is_kept_a_day_after_its_after_day() -> None:
    exam = make_exam(nov(5))
    late = make_task(exam, 60, TaskKind.SIMULATION)
    other = make_task(exam, 60, TaskKind.SIMULATION)
    result = assign_days(make_profile(), [exam], [late, other], NOW, after={late.id: nov(2)})
    assert by_day(result) == {nov(2): [(other.id, 60)], nov(3): [(late.id, 60)]}
    assert result.unscheduled == ()


def test_a_simulation_with_no_window_after_its_after_day() -> None:
    exam = make_exam(nov(5))
    simulation = make_task(exam, 60, TaskKind.SIMULATION)
    result = assign_days(
        make_profile(),
        [exam],
        [simulation],
        NOW,
        simulation_days=[nov(3)],
        after={simulation.id: nov(2)},
    )
    assert by_day(result) == {}
    assert result.unscheduled == (unscheduled(simulation, UnscheduledReason.NO_CONTIGUOUS_WINDOW),)


def test_a_task_after_a_day_waits_for_the_next() -> None:
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    result = assign_days(make_profile(), [exam], [a], NOW, after={a.id: nov(2)})
    assert by_day(result) == {nov(3): [(a.id, 60)]}
    prerequisite = uuid4()
    late = make_task(exam, 60, depends_on=prerequisite)
    blocked = assign_days(make_profile(), [exam], [late], NOW, after={late.id: nov(3)})
    assert by_day(blocked) == {}
    assert blocked.unscheduled == (
        Unscheduled(
            task_id=late.id,
            minutes=60,
            reason=UnscheduledReason.DEPENDENCY_TOO_LATE,
            blocked_by=prerequisite,
        ),
    )


def test_exam_without_study_days() -> None:
    exam = make_exam(nov(2))  # tomorrow, and the rest day is today
    task = make_task(exam, 60)
    result = assign([exam], [task])
    assert result.days == ()
    assert result.unscheduled == (unscheduled(task, UnscheduledReason.NO_STUDY_DAYS),)
    assert result.warnings == ()


def test_more_work_than_time() -> None:
    exam = make_exam(nov(3))  # one study day
    t1, t2, t3, t4 = (make_task(exam, 120) for _ in range(4))
    result = assign([exam], [t1, t2, t3, t4])
    assert by_day(result) == {nov(1): [(t1.id, 120), (t2.id, 120)]}
    assert result.unscheduled == (
        unscheduled(t3, UnscheduledReason.NOT_ENOUGH_TIME),
        unscheduled(t4, UnscheduledReason.NOT_ENOUGH_TIME),
    )


def test_today_after_all_windows_starts_tomorrow() -> None:
    exam = make_exam(nov(5))
    t1, t2 = make_task(exam, 240), make_task(exam, 240)
    result = assign([exam], [t1, t2], now=Z(2026, 11, 1, 16))
    assert by_day(result) == {nov(2): [(t1.id, 240)], nov(3): [(t2.id, 240)]}
    today = result.days[0]
    assert today.day.date == nov(1)
    assert today.day.windows == ()
    assert today.items == ()


def test_today_starts_at_now() -> None:
    exam = make_exam(nov(5))
    t1, t2 = make_task(exam, 120), make_task(exam, 120)
    result = assign([exam], [t1, t2], now=Z(2026, 11, 1, 12))  # 180 minutes left today
    assert by_day(result) == {nov(1): [(t1.id, 120)], nov(2): [(t2.id, 120)]}


def test_user_in_another_timezone() -> None:
    exam = make_exam(nov(4))
    task = make_task(exam, 120)
    # 22:00 on November 1 in New York, after that day's windows.
    result = assign([exam], [task], now=Z(2026, 11, 2, 3), profile=make_profile(timezone=NY))
    assert by_day(result) == {nov(2): [(task.id, 120)]}


def test_windows_outside_waking_hours() -> None:
    profile = make_profile(sleep_time=time(11), study_windows=frozenset({StudyWindow.EVENING}))
    exam = make_exam(nov(5))
    task = make_task(exam, 60)
    result = assign([exam], [task], profile=profile)
    assert result.unscheduled == (unscheduled(task, UnscheduledReason.NO_STUDY_DAYS),)
    assert result.warnings == (PlanWarning(code=WarningCode.NO_STUDY_TIME),)


def test_done_and_skipped_tasks_are_ignored() -> None:
    exam = make_exam(nov(5))
    done = make_task(exam, 60, status=TaskStatus.DONE)
    skipped = make_task(exam, 60, status=TaskStatus.SKIPPED)
    result = assign([exam], [done, skipped])
    assert by_day(result) == {}
    assert result.unscheduled == ()
    assert result.warnings == ()


def _duplicate_task_id() -> tuple[list[Exam], list[Task], datetime]:
    exam = make_exam(nov(5))
    task = make_task(exam, 60)
    return [exam], [task, make_task(exam, 30, id=task.id)], NOW


def _duplicate_exam_id() -> tuple[list[Exam], list[Task], datetime]:
    exam = make_exam(nov(5))
    twin = Exam(id=exam.id, exam_date=nov(8), difficulty=3)
    return [exam, twin], [make_task(exam, 60)], NOW


def _unknown_exam() -> tuple[list[Exam], list[Task], datetime]:
    return [make_exam(nov(5))], [make_task(make_exam(nov(8)), 60)], NOW


def _naive_now() -> tuple[list[Exam], list[Task], datetime]:
    return [], [], datetime(2026, 11, 1, 5)


@pytest.mark.parametrize(
    ("build", "error"),
    [
        pytest.param(_duplicate_task_id, PlannerInputError, id="duplicate-task-id"),
        pytest.param(_duplicate_exam_id, PlannerInputError, id="duplicate-exam-id"),
        pytest.param(_unknown_exam, PlannerInputError, id="unknown-exam"),
        pytest.param(_naive_now, PlannerInputError, id="naive-now"),
    ],
)
def test_invalid_input(
    build: Callable[[], tuple[list[Exam], list[Task], datetime]], error: type[ValueError]
) -> None:
    exams, tasks, now = build()
    with pytest.raises(error):
        assign(exams, tasks, now=now)


def test_same_input_same_output() -> None:
    exams, tasks, _, _ = _two_exams()
    assert assign(exams, tasks) == assign(exams, tasks)


def test_resolve_dependencies() -> None:
    exam = make_exam(nov(5))

    # A chain: B depends on A, C depends on B.
    a = make_task(exam, 60)
    b = make_task(exam, 60, depends_on=a.id)
    c = make_task(exam, 60, depends_on=b.id)
    chain = resolve_dependencies([a, b, c])
    assert chain.prerequisite == {b.id: a.id, c.id: b.id}
    assert chain.in_cycle == frozenset()

    # B depends on A, which is done.
    done = make_task(exam, 60, status=TaskStatus.DONE)
    after_done = make_task(exam, 60, depends_on=done.id)
    finished = resolve_dependencies([done, after_done])
    assert finished.prerequisite == {}
    assert finished.in_cycle == frozenset()

    # X -> Y -> Z -> X is a cycle; W depends on X, so it leads into the cycle.
    x_id, y_id, z_id = uuid4(), uuid4(), uuid4()
    x = make_task(exam, 60, id=x_id, depends_on=y_id)
    y = make_task(exam, 60, id=y_id, depends_on=z_id)
    z = make_task(exam, 60, id=z_id, depends_on=x_id)
    w = make_task(exam, 60, depends_on=x_id)
    cycle = resolve_dependencies([w, x, y, z])
    assert cycle.prerequisite == {w.id: x_id, x_id: y_id, y_id: z_id, z_id: x_id}
    assert cycle.in_cycle == frozenset({x_id, y_id, z_id})


# Optional tasks (S47 Task 4): the student's buffer, placed only after all core work.


def test_core_tasks_go_before_an_optional_one() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    extra = make_task(exam, 60, optional=True)
    a, b = make_task(exam, 60), make_task(exam, 60)
    result = assign([exam], [extra, a, b], profile=make_profile(daily_study_minutes=120))
    assert by_day(result) == {nov(1): [(a.id, 60), (b.id, 60)]}
    assert result.unscheduled == (unscheduled(extra, UnscheduledReason.OPTIONAL_NO_TIME),)


def test_optional_tasks_go_from_the_heaviest_topic() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    plain = make_task(exam, 60, optional=True)  # no weight counts as 0
    light = make_task(exam, 60, optional=True, topic_weight=2)
    heavy = make_task(exam, 60, optional=True, topic_weight=5)
    twin = make_task(exam, 60, optional=True, topic_weight=2)
    result = assign(
        [exam], [plain, light, heavy, twin], profile=make_profile(daily_study_minutes=120)
    )
    assert by_day(result) == {nov(1): [(heavy.id, 60), (light.id, 60)]}
    assert result.unscheduled == (
        unscheduled(plain, UnscheduledReason.OPTIONAL_NO_TIME),
        unscheduled(twin, UnscheduledReason.OPTIONAL_NO_TIME),
    )


def test_an_optional_task_keeps_every_reason_but_lack_of_time() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    a_id, b_id = uuid4(), uuid4()
    a = make_task(exam, 60, id=a_id, depends_on=b_id, optional=True)
    b = make_task(exam, 60, id=b_id, depends_on=a_id, optional=True)
    long = make_task(exam, 600, TaskKind.CUSTOM)
    waits = make_task(exam, 30, depends_on=long.id, optional=True)
    core = make_task(exam, 240)
    extra = make_task(exam, 60, optional=True)
    result = assign([exam], [a, b, long, waits, core, extra])
    assert by_day(result) == {nov(1): [(core.id, 240)]}
    assert result.unscheduled == (
        unscheduled(a, UnscheduledReason.DEPENDENCY_CYCLE),
        unscheduled(b, UnscheduledReason.DEPENDENCY_CYCLE),
        unscheduled(long, UnscheduledReason.NOT_ENOUGH_TIME),
        unscheduled(waits, UnscheduledReason.DEPENDENCY_NOT_SCHEDULED, blocked_by=long),
        unscheduled(extra, UnscheduledReason.OPTIONAL_NO_TIME),
    )


def test_an_optional_task_that_a_core_task_waits_for_goes_with_the_core() -> None:
    exam = make_exam(nov(4))  # study days November 1-2
    first = make_task(exam, 120)
    heavy = make_task(exam, 60, optional=True, topic_weight=5)
    needed = make_task(exam, 60, optional=True)
    core = make_task(exam, 60, depends_on=needed.id)
    result = assign(
        [exam], [first, heavy, needed, core], profile=make_profile(daily_study_minutes=120)
    )
    # needed goes in the core pass, so the heavier optional task finds no room.
    assert by_day(result) == {
        nov(1): [(first.id, 120)],
        nov(2): [(needed.id, 60), (core.id, 60)],
    }
    assert result.unscheduled == (unscheduled(heavy, UnscheduledReason.OPTIONAL_NO_TIME),)


def _days_of(result: DayAssignment, task: Task) -> list[date]:
    return [plan.day.date for plan in result.days if any(i.task_id == task.id for i in plan.items)]


def test_a_dependent_waits_for_the_latest_part_of_its_prerequisite() -> None:
    """A multi-day task that its after day holds back, and that the first pass leaves
    unfinished. The optional pass meets the earlier days again: the dependent may not
    go before the latest day that holds a part of the task."""
    exam = make_exam(nov(6))  # study days November 1-4
    long = make_task(exam, 150, TaskKind.CUSTOM)  # 60 a day on November 3-4 leaves 30
    extra = make_task(exam, 30, depends_on=long.id, optional=True)
    result = assign_days(
        make_profile(daily_study_minutes=60), [exam], [long, extra], NOW, after={long.id: nov(2)}
    )
    long_days, extra_days = _days_of(result, long), _days_of(result, extra)
    assert not extra_days or not long_days or max(long_days) < min(extra_days)
    assert by_day(result) == {}
    assert result.unscheduled == (
        unscheduled(long, UnscheduledReason.NOT_ENOUGH_TIME),
        unscheduled(extra, UnscheduledReason.DEPENDENCY_NOT_SCHEDULED, blocked_by=long),
    )


def test_a_part_on_an_earlier_day_does_not_move_the_finished_day_back() -> None:
    """finished is the latest day that holds a part, whatever the order of the parts."""
    exam = make_exam(nov(6))
    task = make_task(exam, 90, TaskKind.CUSTOM)

    def day(index: int) -> assign_module._Day:
        return assign_module._Day(
            index=index, date=nov(index + 1), windows=(480,), limit=240, takes_simulation=True
        )

    progress = assign_module._Progress()
    assign_module._place(progress, day(3), task, 60)
    assign_module._place(progress, day(1), task, 30)
    assert progress.finished == {task.id: 3}


def test_a_later_pass_gives_no_part_on_or_before_the_after_day() -> None:
    exam = make_exam(nov(6))  # study days November 1-4
    long = make_task(exam, 150, TaskKind.CUSTOM)  # 60 a day on November 3-4 leaves 30
    result = assign_days(
        make_profile(daily_study_minutes=60), [exam], [long], NOW, after={long.id: nov(2)}
    )
    assert by_day(result) == {}
    assert result.unscheduled == (unscheduled(long, UnscheduledReason.NOT_ENOUGH_TIME),)


def test_a_later_pass_gives_no_part_before_the_prerequisite_is_done() -> None:
    exam = make_exam(nov(6))  # study days November 1-4
    first = make_task(exam, 60)
    long = make_task(exam, 150, TaskKind.CUSTOM, depends_on=first.id)
    result = assign_days(
        make_profile(daily_study_minutes=60), [exam], [first, long], NOW, after={first.id: nov(1)}
    )
    # first goes on November 2, long on November 3-4 is 30 short: November 1 is free,
    # but long is not ready there.
    assert by_day(result) == {nov(2): [(first.id, 60)]}
    assert result.unscheduled == (unscheduled(long, UnscheduledReason.NOT_ENOUGH_TIME),)


# The drop order (S47 Task 5): when an exam's core work is more than its days hold, the
# less important core tasks lose their turn before the fill, with spread.


def _wide_profile(daily: int) -> Profile:
    """One window of 720 minutes a day (08:00-20:00 in Israel), and this budget."""
    return make_profile(
        wake_time=time(8, 0),
        sleep_time=time(21, 0),
        daily_study_minutes=daily,
        study_windows=frozenset(StudyWindow),
    )


def _context(
    exams: Sequence[Exam], tasks: Sequence[Task], profile: Profile, busy: Sequence[Interval] = ()
) -> assign_module._Context:
    """What assign_days prepares with spread, before the first day."""
    limits = assign_module._Limits(
        daily=profile.daily_study_minutes, used=MappingProxyType({}), simulation_days=frozenset()
    )
    study = study_days(profile, exams, NOW, busy)
    days = assign_module._new_days(study, limits)
    return assign_module._prepare(profile, exams, tasks, days, {}, {}, spread=True)


def _windows(profile: Profile, exams: Sequence[Exam]) -> list[list[int]]:
    return [[window.minutes for window in day.windows] for day in study_days(profile, exams, NOW)]


def test_the_least_important_core_work_falls_first() -> None:
    exam = make_exam(nov(5))  # study days November 1-3: 3 x 120 = 360 for 540 of work
    learn = make_task(exam, 120, topic_weight=2)
    light_practice = make_task(exam, 120, TaskKind.PRACTICE, topic_weight=1)
    heavy_practice = make_task(exam, 120, TaskKind.PRACTICE, topic_weight=5)
    final = make_task(exam, 120, TaskKind.FINAL_REVIEW, topic_weight=5)
    light_recall = make_task(exam, 30, TaskKind.RECALL, topic_weight=1)
    heavy_recall = make_task(exam, 30, TaskKind.RECALL, topic_weight=5)
    tasks = [learn, light_practice, heavy_practice, final, light_recall, heavy_recall]
    profile = _wide_profile(120)
    assert _windows(profile, [exam]) == [[720]] * 3
    assert _context([exam], tasks, profile).demoted == (
        light_recall.id,
        heavy_recall.id,
        light_practice.id,
    )

    spread = assign_days(profile, [exam], tasks, NOW, spread=True)
    assert by_day(spread) == {
        nov(1): [(learn.id, 120)],
        nov(2): [(heavy_practice.id, 120)],
        nov(3): [(final.id, 120)],
    }
    assert spread.unscheduled == tuple(
        unscheduled(task, UnscheduledReason.NOT_ENOUGH_TIME)
        for task in (light_practice, light_recall, heavy_recall)
    )

    # Without spread, what comes last in the order is reported.
    plain = assign_days(profile, [exam], tasks, NOW)
    assert by_day(plain) == {
        nov(1): [(learn.id, 120)],
        nov(2): [(light_practice.id, 120)],
        nov(3): [(heavy_practice.id, 120)],
    }
    assert plain.unscheduled == tuple(
        unscheduled(task, UnscheduledReason.NOT_ENOUGH_TIME)
        for task in (final, light_recall, heavy_recall)
    )


def test_a_task_that_fell_goes_in_when_room_is_left() -> None:
    """The planning capacity is an estimate: 240 for a window of 300, which day_fits
    still fills with 140 and 130 (no break, and the long break, fit in 30)."""
    exam = make_exam(nov(3))  # one study day, November 1
    learn = make_task(exam, 140)
    practice = make_task(exam, 130, TaskKind.PRACTICE, depends_on=learn.id)
    profile = make_profile(wake_time=time(8, 0), sleep_time=time(14, 0), daily_study_minutes=300)
    assert _windows(profile, [exam]) == [[300]]
    assert planning_capacity([300], 300) == 240
    assert day_fits([300], [140, 130])
    assert _context([exam], [learn, practice], profile).demoted == (practice.id,)
    result = assign_days(profile, [exam], [learn, practice], NOW, spread=True)
    assert by_day(result) == {nov(1): [(learn.id, 140), (practice.id, 130)]}
    assert result.unscheduled == ()


def test_learning_and_simulations_never_fall() -> None:
    """They are reported only when nothing that may fall is left to fall."""
    exam = make_exam(nov(3))  # one study day, November 1: 120 for 330 of work
    simulation = make_task(exam, 120, TaskKind.SIMULATION)
    learn = make_task(exam, 120)
    review = make_task(exam, 30, TaskKind.REVIEW)
    custom = make_task(exam, 30, TaskKind.CUSTOM)
    recall = make_task(exam, 30, TaskKind.RECALL)
    practice = make_task(exam, 30, TaskKind.PRACTICE)
    final = make_task(exam, 30, TaskKind.FINAL_REVIEW)
    tasks = [simulation, learn, review, custom, recall, practice, final]
    profile = _wide_profile(120)
    assert _context([exam], tasks, profile).demoted == (recall.id, practice.id, final.id)
    result = assign_days(profile, [exam], tasks, NOW, spread=True)
    assert by_day(result) == {nov(1): [(simulation.id, 120)]}
    assert result.unscheduled == tuple(
        unscheduled(task, UnscheduledReason.NOT_ENOUGH_TIME) for task in tasks[1:]
    )


def test_a_task_that_kept_work_waits_for_does_not_fall_before_it() -> None:
    exam = make_exam(nov(3))  # one study day, November 1: 120
    profile = _wide_profile(120)

    learn = make_task(exam, 60)
    recall = make_task(exam, 30, TaskKind.RECALL, topic_weight=5)
    practice = make_task(exam, 60, TaskKind.PRACTICE, topic_weight=1, depends_on=recall.id)
    # 150 of work: the recall comes first in the drop order, but the practice waits for
    # it, so the practice falls; that is enough.
    assert _context([exam], [learn, recall, practice], profile).demoted == (practice.id,)

    longer = make_task(exam, 100)
    # 190 of work: once the practice fell, the recall may fall too.
    assert _context([exam], [longer, recall, practice], profile).demoted == (
        practice.id,
        recall.id,
    )


def test_of_equal_tasks_the_later_in_the_input_falls_first() -> None:
    exam = make_exam(nov(3))  # one study day, November 1: 120 for 150 of work
    learn = make_task(exam, 90)
    first = make_task(exam, 30, TaskKind.RECALL, topic_weight=3)
    second = make_task(exam, 30, TaskKind.RECALL, topic_weight=3)
    profile = _wide_profile(120)
    assert _context([exam], [learn, first, second], profile).demoted == (second.id,)


def test_the_exam_whose_days_run_short_loses_its_work() -> None:
    """The demand of an exam adds up the work of the exams before it, so the earlier
    exam's work is in before the later one's falls."""
    early = make_exam(nov(4))  # study days November 1-2: 240 for 150 of work
    late = make_exam(nov(5))  # November 1-3: 360 for 390 of work, both exams
    early_learn = make_task(early, 120)
    early_recall = make_task(early, 30, TaskKind.RECALL, topic_weight=1)
    late_learn = make_task(late, 120)
    late_recall = make_task(late, 30, TaskKind.RECALL, topic_weight=1)
    late_practice = make_task(late, 90, TaskKind.PRACTICE)
    tasks = [early_learn, early_recall, late_learn, late_recall, late_practice]
    profile = _wide_profile(120)
    assert _context([early, late], tasks, profile).demoted == (late_recall.id,)
    result = assign_days(profile, [early, late], tasks, NOW, spread=True)
    # With pacing: the ready recall goes first on November 1 (the early learning no
    # longer fits there), and the late practice is due; the early learning goes next day.
    assert by_day(result) == {
        nov(1): [(early_recall.id, 30), (late_practice.id, 90)],
        nov(2): [(early_learn.id, 120)],
        nov(3): [(late_learn.id, 120)],
    }
    assert result.unscheduled == (unscheduled(late_recall, UnscheduledReason.NOT_ENOUGH_TIME),)


def test_a_later_pass_offers_what_is_left_of_the_tiers_before_it() -> None:
    """A pass of a layer also offers what is left of the layers before it, so a core
    task whose prerequisite finishes only in a later pass is placed there, not reported.

    With spread, the kept work has two passes. In the paced one, practice waits a day
    after its prerequisite, and the exam has one day: practice is left, and so is
    custom, which waits for it. The rescue pass offers what the paced pass left: practice
    goes in, and custom after it, the same day."""
    exam = make_exam(nov(3))  # one study day, November 1
    learn = make_task(exam, 60)
    practice = make_task(exam, 60, TaskKind.PRACTICE, depends_on=learn.id)
    custom = make_task(exam, 60, TaskKind.CUSTOM, depends_on=practice.id)
    result = assign_days(make_profile(), [exam], [learn, practice, custom], NOW, spread=True)
    assert by_day(result) == {nov(1): [(learn.id, 60), (practice.id, 60), (custom.id, 60)]}
    assert result.unscheduled == ()


def _review_board(
    b_kind: TaskKind = TaskKind.LEARN,
) -> tuple[Profile, list[Exam], list[Task]]:
    """The board of the Task 5 review: one window of 300 a day (capacity 240). Exam A
    has 270 of work for its one day, so its practice falls; exam B has two days."""
    profile = make_profile(wake_time=time(8), sleep_time=time(14), daily_study_minutes=300)
    a, b = make_exam(nov(3)), make_exam(nov(5))  # A: November 1; B: November 1-3
    learn = make_task(a, 140)
    practice = make_task(a, 130, TaskKind.PRACTICE, depends_on=learn.id)
    b_learn = make_task(b, 120, b_kind)
    return profile, [a, b], [learn, practice, b_learn]


# B's work is a review, not a learn: the cap on a day's learning (S47 Task 7) would
# keep a learn off November 1, and the board would not need the guard.
@pytest.mark.parametrize("b_kind", [TaskKind.REVIEW, TaskKind.PRACTICE])
def test_a_task_that_fell_goes_before_a_later_exams_work(
    b_kind: TaskKind, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A task that fell is offered right after the kept work of its own exam, before
    any later exam: the later exam's work does not take the earlier exam's last day.

    With pacing, this board needs the guard: B's work is due on November 1 (B's first
    phase is that day), so the paced pass puts it there next to A's learning, and A's
    practice, which fell, finds no room. The fill without spread reports nothing, so it
    is returned."""
    profile, exams, tasks = _review_board(b_kind)
    learn, practice, b_learn = tasks
    assert _context(exams, tasks, profile).demoted == (practice.id,)

    spread_fill = _spread_fill(exams, tasks, profile)
    assert by_day(spread_fill) == {nov(1): [(learn.id, 140), (b_learn.id, 120)]}
    assert spread_fill.unscheduled == (unscheduled(practice, UnscheduledReason.NOT_ENOUGH_TIME),)

    calls: list[bool] = []
    real = assign_module._prefer_base

    def counted(*args: int) -> bool:
        calls.append(real(*args))
        return calls[-1]

    monkeypatch.setattr(assign_module, "_prefer_base", counted)
    for spread in (False, True):
        result = assign_days(profile, exams, tasks, NOW, spread=spread)
        assert by_day(result) == {
            nov(1): [(learn.id, 140), (practice.id, 130)],
            nov(2): [(b_learn.id, 120)],
        }
        assert result.unscheduled == ()
    assert calls == [True]


def _spread_fill(exams: Sequence[Exam], tasks: Sequence[Task], profile: Profile) -> DayAssignment:
    """The fill with spread alone, without the guard of assign_days."""
    limits = assign_module._Limits(
        daily=profile.daily_study_minutes, used=MappingProxyType({}), simulation_days=frozenset()
    )
    study = study_days(profile, exams, NOW)
    return assign_module._fill(_context(exams, tasks, profile), profile, study, limits)


def test_the_rescue_pass_offers_an_exams_fallen_work_before_a_later_exams_kept_work() -> None:
    """Step 13 of S47, where the guard changes nothing: both exams have one day,
    November 1, and both fills report B's custom. A's practice fell (400 for 390); in
    the rescue pass it comes before B's custom, which the paced pass left (it waits a day
    after B's learning there). Both go in only one at a time, so A's practice goes in
    and B's custom is reported. Offering every exam's kept work first would put the
    custom in and report A's practice."""
    a = make_exam(nov(3), difficulty=5)
    b = make_exam(nov(3), difficulty=3)  # ranked after A
    a_learn = make_task(a, 160)
    a_practice = make_task(a, 240, TaskKind.PRACTICE, depends_on=a_learn.id)
    b_learn = make_task(b, 30)
    b_custom = make_task(b, 60, TaskKind.CUSTOM, depends_on=b_learn.id)
    tasks = [a_learn, a_practice, b_learn, b_custom]
    profile = make_profile(daily_study_minutes=480)  # one window of 480: capacity 390
    assert planning_capacity([480], 480) == 390
    assert day_fits([480], [160, 30, 240]) and day_fits([480], [160, 30, 60])
    assert not day_fits([480], [160, 30, 240, 60])
    assert _context([a, b], tasks, profile).demoted == (a_practice.id,)
    expected = {nov(1): [(a_learn.id, 160), (b_learn.id, 30), (a_practice.id, 240)]}
    reported = (unscheduled(b_custom, UnscheduledReason.NOT_ENOUGH_TIME),)
    spread_fill = _spread_fill([a, b], tasks, profile)
    assert by_day(spread_fill) == expected
    assert spread_fill.unscheduled == reported
    result = assign_days(profile, [a, b], tasks, NOW, spread=True)
    assert by_day(result) == expected
    assert result.unscheduled == reported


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
    assert assign_module._prefer_base(spread_core, spread_fixed, base_core, base_fixed) is expected


def test_the_guard_runs_only_when_core_work_is_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[int, ...]] = []
    real = assign_module._prefer_base

    def counted(*args: int) -> bool:
        calls.append(args)
        return real(*args)

    monkeypatch.setattr(assign_module, "_prefer_base", counted)
    exam = make_exam(nov(5))
    assign_days(make_profile(), [exam], [make_task(exam, 60)], NOW, spread=True)
    assert calls == []  # nothing in the report: no second fill
    exam = make_exam(nov(3))  # one study day of 240
    tasks = [make_task(exam, 200), make_task(exam, 60, TaskKind.PRACTICE)]
    assign_days(make_profile(), [exam], tasks, NOW, spread=True)
    assert calls == [(60, 0, 60, 0)]
