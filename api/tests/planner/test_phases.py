"""The phases and pace lines of a whole plan (S47 Task 6): assign_days with spread."""

from collections.abc import Iterator, Mapping, Sequence
from datetime import date, datetime, time, timedelta
from types import MappingProxyType
from unittest import mock
from uuid import UUID, uuid4

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.domain.planner import (
    DayAssignment,
    Exam,
    Interval,
    PlanResult,
    Profile,
    StudyWindow,
    Task,
    TaskKind,
    TaskStatus,
    Unscheduled,
    UnscheduledReason,
    assign_days,
    exam_study_dates,
    last_study_day,
    phase_bounds,
    plan,
    planning_capacity,
    resolve_dependencies,
    study_date,
    study_days,
)
from app.domain.planner import assign as assign_module
from app.domain.planner.dependencies import optional_layer
from app.domain.rounds import RoundSource, RoundTopic, round_tasks, study_rounds
from tests.planner.factories import JLM, NOW, by_day, make_exam, make_profile, make_task
from tests.planner.strategies import PROPERTY_SETTINGS, PlannerInputs, planner_inputs
from tests.planner.test_plan import rounds_yield_board

# make_profile(): one window, 07:00Z-15:00Z (480 minutes), and a budget of 240.
# An exam on November 5 has study days November 1-3 (one rest day).


def nov(day: int) -> date:
    return date(2026, 11, day)


def _context(
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    profile: Profile,
    now: datetime = NOW,
    busy: Sequence[Interval] = (),
) -> assign_module._Context:
    """What assign_days prepares with spread, before the first day."""
    limits = assign_module._Limits(
        daily=profile.daily_study_minutes, used=MappingProxyType({}), simulation_days=frozenset()
    )
    days = assign_module._new_days(study_days(profile, exams, now, busy), limits)
    return assign_module._prepare(profile, exams, tasks, days, {}, {}, spread=True)


def _plain_context(exams: Sequence[Exam], tasks: Sequence[Task]) -> assign_module._Context:
    """What assign_days prepares without spread, on make_profile()."""
    profile = make_profile()
    limits = assign_module._Limits(
        daily=profile.daily_study_minutes, used=MappingProxyType({}), simulation_days=frozenset()
    )
    days = assign_module._new_days(study_days(profile, exams, NOW), limits)
    return assign_module._prepare(profile, exams, tasks, days, {}, {})


def _spread(
    exams: Sequence[Exam], tasks: Sequence[Task], profile: Profile | None = None
) -> DayAssignment:
    return assign_days(profile or make_profile(), exams, tasks, NOW, spread=True)


def _paced(exams: Sequence[Exam], tasks: Sequence[Task], profile: Profile) -> DayAssignment:
    """The spread fill on its own, before the guard of assign_days may replace it; and
    assign_days returns it."""
    limits = assign_module._Limits(
        daily=profile.daily_study_minutes, used=MappingProxyType({}), simulation_days=frozenset()
    )
    study = study_days(profile, exams, NOW)
    alone = assign_module._fill(_context(exams, tasks, profile), profile, study, limits)
    result = assign_days(profile, exams, tasks, NOW, spread=True)
    assert (result.days, result.unscheduled) == (alone.days, alone.unscheduled)
    return alone


# 1. The phases.


@pytest.mark.parametrize(
    ("count", "bounds"),
    [
        (0, (0, 0)),
        (1, (1, 1)),
        (2, (1, 2)),
        (3, (1, 2)),
        (4, (2, 3)),
        (5, (3, 4)),
        (10, (5, 8)),
        (34, (17, 28)),
    ],
)
def test_phase_bounds(count: int, bounds: tuple[int, int]) -> None:
    assert phase_bounds(count) == bounds


# 2. The pace lines of the worked example (chapter 4): ten study days of 180.


def test_the_lines_of_the_worked_example() -> None:
    shares = [180] * 10
    assert assign_module._line(10, tuple(range(5)), shares, 240) == (
        (48, 96, 144, 192) + (240,) * 6
    )
    assert assign_module._line(10, tuple(range(8)), shares, 300) == (
        (38, 75, 113, 150, 188, 225, 263, 300, 300, 300)
    )
    # The final review's zone grew back to day 7: the free room of days 8-9 is 30 (the
    # simulation) and 120 (its review), 150 < 240.
    room = [180] * 8 + [30, 120]
    assert assign_module._line(10, (7, 8, 9), room, 240) == (0,) * 7 + (131, 153, 240)


def test_a_line_with_no_share_is_its_total_from_the_zone() -> None:
    assert assign_module._line(4, (1, 2), [0, 0, 0, 0], 90) == (0, 90, 90, 90)


# 3. The first three days of the worked example of one exam (chapter 4).


def _worked_example() -> tuple[Profile, Exam, dict[str, Task], datetime]:
    profile = Profile(
        timezone=JLM,
        wake_time=time(8, 0),
        sleep_time=time(0, 30),
        daily_study_minutes=180,
        study_windows=frozenset({StudyWindow.MORNING, StudyWindow.AFTERNOON, StudyWindow.EVENING}),
        rest_days_before_exam=1,
    )
    now = datetime(2026, 12, 6, 8, 0, tzinfo=JLM)
    exam = make_exam(date(2026, 12, 17), difficulty=3)
    tasks: dict[str, Task] = {}

    def add(name: str, minutes: int, kind: TaskKind, **fields: object) -> Task:
        task = make_task(exam, minutes, kind, **fields)
        tasks[name] = task
        return task

    add("rev", 30, TaskKind.REVIEW)
    l1 = add("L1", 90, TaskKind.LEARN, topic_weight=5)
    add("P1a", 90, TaskKind.PRACTICE, topic_weight=5, depends_on=l1.id)
    add("P1b", 60, TaskKind.PRACTICE, topic_weight=5, depends_on=l1.id)
    l2 = add("L2", 60, TaskKind.LEARN, topic_weight=3)
    add("P2", 90, TaskKind.PRACTICE, topic_weight=3, depends_on=l2.id)
    l3 = add("L3", 60, TaskKind.LEARN, topic_weight=2)
    add("P3", 60, TaskKind.PRACTICE, topic_weight=2, depends_on=l3.id)
    s1 = add("S1", 150, TaskKind.SIMULATION)
    add("SR1", 60, TaskKind.SIMULATION_REVIEW, depends_on=s1.id)
    for name, learn, weight in (("R11", l1, 5), ("R12", l2, 3), ("R13", l3, 2)):
        add(name, 20, TaskKind.RECALL, topic_weight=weight, depends_on=learn.id, gap_days=2)
    for name, weight in (("F1", 5), ("F2", 3), ("F3", 2)):
        add(name, 30 + 15 * weight, TaskKind.FINAL_REVIEW, topic_weight=weight)
    return profile, exam, tasks, now


def test_the_first_days_of_the_worked_example() -> None:
    profile, exam, tasks, now = _worked_example()
    days = study_days(profile, [exam], now)
    assert [day.date for day in days] == [date(2026, 12, d) for d in range(6, 16)]
    assert all(planning_capacity([w.minutes for w in day.windows], 180) == 180 for day in days)
    result = assign_days(profile, [exam], list(tasks.values()), now, spread=True)
    names = {task.id: name for name, task in tasks.items()}
    placed = {plan.day.date: [names[item.task_id] for item in plan.items] for plan in result.days}
    assert placed[date(2026, 12, 6)] == ["rev"]
    assert placed[date(2026, 12, 7)] == ["L1"]
    assert placed[date(2026, 12, 8)] == ["P1a"]


# 4. Learning that the first phase does not hold goes on in the second.


def test_learning_overflows_into_the_practice_phase() -> None:
    exam = make_exam(nov(8))  # study days November 1-6: phases 3/2/1 days
    learns = [make_task(exam, 200, topic_weight=3) for _ in range(4)]  # 800 > 3 x 240
    practices = [
        make_task(exam, 40, TaskKind.PRACTICE, topic_weight=3, depends_on=learn.id)
        for learn in learns
    ]
    result = _spread([exam], [*learns, *practices])
    # Each learn goes on a day of its own, the last one in the practice phase, and each
    # practice the day after its learn (pass 1 waits a day for a prerequisite).
    assert by_day(result) == {
        nov(1): [(learns[0].id, 200)],
        nov(2): [(learns[1].id, 200), (practices[0].id, 40)],
        nov(3): [(learns[2].id, 200), (practices[1].id, 40)],
        nov(4): [(learns[3].id, 200), (practices[2].id, 40)],
        nov(5): [(practices[3].id, 40)],
    }
    assert result.unscheduled == ()


# 5. Final reviews that the last phase does not hold go on the days right before it.


def test_final_reviews_overflow_back_from_the_last_phase() -> None:
    exam = make_exam(nov(12))  # study days November 1-10: the last phase is November 9-10
    finals = [
        make_task(exam, 30 + 15 * weight, TaskKind.FINAL_REVIEW, topic_weight=weight)
        for weight in (5, 5, 4, 4, 3, 3)
    ]  # 540 > 2 x 240
    result = _spread([exam], finals)
    heavy_a, heavy_b, mid_a, mid_b, light_a, light_b = finals
    assert by_day(result) == {
        nov(8): [(light_a.id, 75), (light_b.id, 75)],
        nov(9): [(mid_a.id, 90), (mid_b.id, 90)],
        nov(10): [(heavy_a.id, 105), (heavy_b.id, 105)],
    }
    assert result.unscheduled == ()


def test_a_final_review_the_line_missed_goes_on_the_latest_day_that_holds_it() -> None:
    """The recalls take the last phase first, so the final reviews do not go in there;
    they go back to the latest days that hold them, the heaviest latest."""
    exam = make_exam(nov(12))  # study days November 1-10, 60 a day
    learn = make_task(exam, 30, topic_weight=2)
    recalls = [
        make_task(exam, 20, TaskKind.RECALL, topic_weight=2, depends_on=learn.id, gap_days=gap)
        for gap in (8, 9)
    ]  # ready on November 9 and 10
    light = make_task(exam, 45, TaskKind.FINAL_REVIEW, topic_weight=1)
    heavy = make_task(exam, 45, TaskKind.FINAL_REVIEW, topic_weight=2)
    result = _spread([exam], [learn, *recalls, light, heavy], make_profile(daily_study_minutes=60))
    assert by_day(result) == {
        nov(1): [(learn.id, 30)],
        nov(7): [(light.id, 45)],
        nov(8): [(heavy.id, 45)],
        nov(9): [(recalls[0].id, 20)],
        nov(10): [(recalls[1].id, 20)],
    }
    assert result.unscheduled == ()


# 6. Practice waits a day after its learning in the paced pass, not in the rescue pass.


def test_practice_goes_the_day_after_its_learning() -> None:
    exam = make_exam(nov(5))  # study days November 1-3
    learn = make_task(exam, 60)
    practice = make_task(exam, 60, TaskKind.PRACTICE, depends_on=learn.id)
    assert by_day(_spread([exam], [learn, practice])) == {
        nov(1): [(learn.id, 60)],
        nov(2): [(practice.id, 60)],
    }


def test_the_rescue_pass_puts_practice_on_the_day_of_its_learning() -> None:
    exam = make_exam(nov(3))  # one study day, November 1
    learn = make_task(exam, 60)
    practice = make_task(exam, 60, TaskKind.PRACTICE, depends_on=learn.id)
    result = _spread([exam], [learn, practice])
    assert by_day(result) == {nov(1): [(learn.id, 60), (practice.id, 60)]}
    assert result.unscheduled == ()


# 7. The simulations spread over the second and third phases.


@pytest.mark.parametrize("reviewed", [False, True])
def test_one_simulation_goes_last_as_without_spread(reviewed: bool) -> None:
    exam = make_exam(nov(12))  # study days November 1-10
    simulation = make_task(exam, 120, TaskKind.SIMULATION)
    tasks = [simulation]
    if reviewed:
        tasks.append(make_task(exam, 60, TaskKind.SIMULATION_REVIEW, depends_on=simulation.id))
    context = _context([exam], tasks, make_profile())
    assert context.simulations == ((8 if reviewed else 9, simulation),)
    plain = assign_days(make_profile(), [exam], tasks, NOW)
    assert by_day(_spread([exam], tasks)) == by_day(plain)


def test_simulations_spread_from_the_second_phase() -> None:
    exam = make_exam(date(2026, 12, 6))  # 34 study days, November 1 - December 4
    simulations = [make_task(exam, 120, TaskKind.SIMULATION) for _ in range(3)]
    reviews = [
        make_task(exam, 60, TaskKind.SIMULATION_REVIEW, depends_on=simulation.id)
        for simulation in simulations
    ]
    profile = make_profile()
    assert len(study_days(profile, [exam], NOW)) == 34
    assert phase_bounds(34)[0] == 17
    context = _context([exam], [*simulations, *reviews], profile)
    assert context.simulations == tuple(zip((22, 27, 32), simulations, strict=True))
    # end - (2 * 3 - 1) = 27 >= b1 (fix 7): the start stays b1. Without spread, today's.
    plain = _plain_context([exam], [*simulations, *reviews])
    assert [index for index, _ in plain.simulations] == [10, 21, 32]


# 8. Two exams: once the first exam's days are over, every minute goes to the second.


def test_after_the_first_exam_the_second_takes_whole_days() -> None:
    first = make_exam(nov(4))  # study days November 1-2
    second = make_exam(nov(12))  # study days November 1-10: learning on November 1-5
    first_learn = make_task(first, 60)
    second_learns = [make_task(second, 120) for _ in range(8)]  # 960
    context = _context([first, second], [first_learn, *second_learns], make_profile())
    # Both exams share November 1-2 (difficulty 3 each: 120 each); November 3-5 are
    # the second's alone (240 each).
    assert context.lines[(second.id, "L")][:6] == (120, 240, 480, 720, 960, 960)
    assert context.lines[(first.id, "L")][:2] == (60, 60)


# What a task whose turn came waits for comes first, and the guard is counted. Each
# board: one window of 480 a day, now = NOW (November 1), and an exam with d study days
# on November 1 + d + 1. A chain: each task waits for the one before it.


def _window(days: int) -> tuple[date, ...]:
    """The study days of _exam_in(days) on make_profile(): days in a row from November 1."""
    return tuple(NOW.date() + timedelta(days=i) for i in range(days))


def _exam_in(days: int) -> Exam:
    """An exam with this many study days from November 1 (one rest day)."""
    return make_exam(NOW.date() + timedelta(days=days + 1))


def _chain(exam: Exam, *kinds: TaskKind, minutes: int = 60) -> list[Task]:
    tasks: list[Task] = []
    for kind in kinds:
        depends_on = tasks[-1].id if tasks else None
        tasks.append(make_task(exam, minutes, kind, depends_on=depends_on))
    return tasks


LEARN, PRACTICE = TaskKind.LEARN, TaskKind.PRACTICE


def test_a_simulation_pulls_the_chain_it_waits_for() -> None:
    """Fix 1: the simulation's reserved day comes early enough for its review, and from
    r - k on, it pulls the head of the chain it waits for."""
    exam = _exam_in(4)
    l1, p2, l3, p4 = _chain(exam, LEARN, PRACTICE, LEARN, PRACTICE)
    s5 = make_task(exam, 150, TaskKind.SIMULATION, depends_on=p4.id)
    r6 = make_task(exam, 60, TaskKind.SIMULATION_REVIEW, depends_on=s5.id)
    result = _paced([exam], [l1, p2, l3, p4, s5, r6], make_profile(daily_study_minutes=180))
    assert by_day(result) == {
        nov(1): [(l1.id, 60), (p2.id, 60), (l3.id, 60)],
        nov(2): [(p4.id, 60)],
        nov(3): [(s5.id, 150)],
        nov(4): [(r6.id, 60)],
    }
    assert result.unscheduled == ()


def test_a_chain_at_full_load_moves_with_its_fastest_line() -> None:
    """Fix 2: the learning line reaches a learn that waits for a practice; that
    practice goes in first, so each day holds a learn and its practice."""
    exam = _exam_in(4)
    tasks = _chain(exam, *(LEARN, PRACTICE) * 4)
    result = _paced([exam], tasks, make_profile(daily_study_minutes=120))
    assert by_day(result) == {
        nov(day + 1): [(tasks[2 * day].id, 60), (tasks[2 * day + 1].id, 60)] for day in range(4)
    }
    assert result.unscheduled == ()


def test_two_simulations_in_a_chain() -> None:
    """Fix 3: the spread starts early enough for two simulations and their reviews."""
    exam = _exam_in(5)
    l1, p2, l3, p4 = _chain(exam, LEARN, PRACTICE, LEARN, PRACTICE)
    s5 = make_task(exam, 150, TaskKind.SIMULATION, depends_on=p4.id)
    r6 = make_task(exam, 60, TaskKind.SIMULATION_REVIEW, depends_on=s5.id)
    s7 = make_task(exam, 150, TaskKind.SIMULATION, depends_on=r6.id)
    r8 = make_task(exam, 60, TaskKind.SIMULATION_REVIEW, depends_on=s7.id)
    result = _paced([exam], [l1, p2, l3, p4, s5, r6, s7, r8], make_profile())
    assert by_day(result) == {
        nov(1): [(l1.id, 60), (p2.id, 60), (l3.id, 60), (p4.id, 60)],
        nov(2): [(s5.id, 150)],
        nov(3): [(r6.id, 60)],
        nov(4): [(s7.id, 150)],
        nov(5): [(r8.id, 60)],
    }
    assert result.unscheduled == ()


# Fix 5, the practice line does not pull learning: the first days of the worked example
# stay rev, L1, P1a (test_the_first_days_of_the_worked_example).


def test_a_simulation_up_the_chain_is_not_pulled() -> None:
    """Fix 6: a learn whose turn came waits for a simulation review that waits for a
    simulation not placed yet: nothing is pulled, and the day goes on as usual."""
    exam = _exam_in(6)
    simulation = make_task(exam, 120, TaskKind.SIMULATION)
    review = make_task(exam, 60, TaskKind.SIMULATION_REVIEW, depends_on=simulation.id)
    waiting = make_task(exam, 60, depends_on=review.id)
    free = make_task(exam, 60)
    result = _paced([exam], [waiting, free, simulation, review], make_profile())
    context = _context([exam], [waiting, free, simulation, review], make_profile())
    ((reserved, _),) = context.simulations
    assert by_day(result)[nov(1)] == [(free.id, 60)]
    assert by_day(result)[context.dates[reserved]] == [(simulation.id, 120)]
    assert result.unscheduled == ()


def test_the_spread_of_simulations_starts_early_enough_for_their_reviews() -> None:
    """Fix 7: start = min(b1, max(0, end - (2c - 1))) when a review waits for the last
    simulation; the review day of the same exam does not block its next simulation."""
    six = _exam_in(6)  # b1 = 3, end = 4: start 0
    simulations = [make_task(six, 150, TaskKind.SIMULATION) for _ in range(3)]
    reviews = [
        make_task(six, 60, TaskKind.SIMULATION_REVIEW, depends_on=simulation.id)
        for simulation in simulations
    ]
    tasks = [*simulations, *reviews]
    context = _context([six], tasks, make_profile())
    assert context.simulations == tuple(zip((1, 3, 4), simulations, strict=True))
    assert _spread([six], tasks).unscheduled == ()
    # Without spread the days are those of today (here the same: today starts at 0).
    assert [index for index, _ in _plain_context([six], tasks).simulations] == [1, 3, 4]

    five = _exam_in(5)  # end = 3, end - 3 = 0
    pair = [make_task(five, 150, TaskKind.SIMULATION) for _ in range(2)]
    pair_reviews = [make_task(five, 60, TaskKind.SIMULATION_REVIEW, depends_on=s.id) for s in pair]
    context = _context([five], [*pair, *pair_reviews], make_profile())
    assert [index for index, _ in context.simulations] == [1, 3]


def test_assign_days_returns_the_spread_fill_itself() -> None:
    """The guard is plan()'s (see test_plan.py), not the assignment's: on two exams, A's
    learn and the practice that waits for it with B's practice, assign_days with spread
    is the spread fill, which reports A's practice, and there is no fallback with or
    without spread."""
    profile = make_profile(wake_time=time(8), sleep_time=time(14), daily_study_minutes=300)
    a, b = make_exam(nov(3)), make_exam(nov(5))
    learn = make_task(a, 140)
    practice = make_task(a, 130, TaskKind.PRACTICE, depends_on=learn.id)
    b_practice = make_task(b, 120, TaskKind.PRACTICE)
    tasks = [learn, practice, b_practice]
    spread = assign_days(profile, [a, b], tasks, NOW, spread=True)
    assert [item.task_id for item in spread.unscheduled] == [practice.id]


# Task 7: new material takes at most 60% of a day in the paced pass, and no day of an
# exam's window stays empty while a task is ready.

PACED, RESCUE = assign_module._Pass.PACED, assign_module._Pass.RESCUE
FINALS_BACK, OPTIONAL = assign_module._Pass.FINALS_BACK, assign_module._Pass.OPTIONAL


@pytest.fixture
def cap_on(monkeypatch: pytest.MonkeyPatch) -> None:
    """The cap on new material is off by default; its tests run with it on."""
    monkeypatch.setattr(assign_module, "NEW_MATERIAL_CAP_ENABLED", True)


def _runs(
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    profile: Profile,
    now: datetime = NOW,
    busy: Sequence[Interval] = (),
    used: Mapping[date, int] | None = None,
    *,
    rounds_yield: bool = False,
) -> tuple[assign_module._Context, list[assign_module._Day], assign_module._Progress]:
    """The spread fill's last run, as assign_days's rerun loop ends it: its context, its
    days and its progress (rounds_yield: the fill in which the rounds yield, Task 19)."""
    limits = assign_module._Limits(
        daily=profile.daily_study_minutes,
        used=MappingProxyType(dict(used or {})),
        simulation_days=frozenset(),
    )
    study = study_days(profile, exams, now, busy)
    days = assign_module._new_days(study, limits)
    context = assign_module._prepare(
        profile, exams, tasks, days, {}, {}, spread=True, rounds_yield=rounds_yield
    )
    excluded: frozenset[UUID] = frozenset()
    while True:
        days, progress = assign_module._run_days(context, study, limits, excluded)
        if not progress.started:
            return context, days, progress
        dropped = min(progress.started.values(), key=lambda task: context.rank[task.exam_id])
        excluded = excluded.union((dropped.id,))


def _passes(
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    profile: Profile,
    used: Mapping[date, int] | None = None,
) -> dict[date, list[tuple[UUID, assign_module._Pass]]]:
    """Only days that have items, each as (task_id, the pass that placed it) in order."""
    _, days, progress = _runs(exams, tasks, profile, used=used)
    return {
        day.date: [
            (item.task_id, pass_)
            for item, pass_ in zip(day.items, progress.passes[day.index], strict=True)
        ]
        for day in days
        if day.items
    }


def _ahead_board() -> tuple[Exam, list[Task], Task]:
    """Six study days (November 1-6), the first phase November 1-3. Eight learns of 60
    (480): the learning line is 160 on November 1, so the third learn (180) is due
    (2 x 120 + 60 <= 2 x 160) but ahead of the line (120 + 60 > 160). And a practice."""
    exam = make_exam(nov(8))
    learns = [make_task(exam, 60) for _ in range(8)]
    return exam, learns, make_task(exam, 60, TaskKind.PRACTICE)


def test_the_cap_is_off_by_default() -> None:
    """NEW_MATERIAL_CAP_ENABLED is False, so test 1's board takes the third learn on
    November 1, as it would with no cap."""
    assert assign_module.NEW_MATERIAL_CAP_ENABLED is False
    exam, learns, practice = _ahead_board()
    assert by_day(_paced([exam], [*learns, practice], make_profile()))[nov(1)] == [
        (learns[0].id, 60),
        (learns[1].id, 60),
        (learns[2].id, 60),
        (practice.id, 60),
    ]


@pytest.mark.usefixtures("cap_on")
def test_new_material_takes_at_most_sixty_percent_of_a_day_in_the_paced_pass() -> None:
    """Test 1: a day of 240 in phase 1 (cap 144), learns of 60 whose turn came but that
    the line is not behind, and a ready practice of 60: two learns (120) and the practice
    go in; the third (180) not."""
    exam, learns, practice = _ahead_board()
    profile = make_profile()
    context = _context([exam], [*learns, practice], profile)
    assert context.new_cap[0] == 144
    assert context.lines[(exam.id, "L")][0] == 160
    result = _paced([exam], [*learns, practice], profile)
    assert by_day(result)[nov(1)] == [(learns[0].id, 60), (learns[1].id, 60), (practice.id, 60)]
    assert result.unscheduled == ()
    assert all(pass_ is PACED for _, pass_ in _passes([exam], [*learns, practice], profile)[nov(1)])


@pytest.mark.usefixtures("cap_on")
def test_the_new_material_cap_is_soft() -> None:
    """Test 2: a day of 240 (cap 144) with no other work on the board; the other study
    days have 60 left after fixed blocks, so the learning line is 160 on November 1 and
    the second learn of 100 (200) is ahead of it. The paced pass stops at the cap, no
    other day holds the learn, and the rescue pass fills the day with it."""
    exam = make_exam(nov(6))  # study days November 1-4: phase 1 is November 1-2
    learns = [make_task(exam, 100) for _ in range(2)]
    profile = make_profile()
    used = {nov(2): 180, nov(3): 180, nov(4): 180}
    result = assign_days(profile, [exam], learns, NOW, used=used, spread=True)
    assert by_day(result) == {nov(1): [(learn.id, 100) for learn in learns]}
    assert result.unscheduled == ()
    context, _, _ = _runs([exam], learns, profile, used=used)
    assert context.lines[(exam.id, "L")][0] == 160
    assert _passes([exam], learns, profile, used) == {
        nov(1): [(learns[0].id, PACED), (learns[1].id, RESCUE)]
    }


@pytest.mark.usefixtures("cap_on")
def test_the_cap_never_blocks_the_first_item_of_a_day() -> None:
    """Test 3: a day of capacity 100 (cap 60) takes a learn of 90 in the paced pass."""
    exam = make_exam(nov(3))  # one study day, November 1
    learn = make_task(exam, 90)
    profile = make_profile(daily_study_minutes=100)
    assert _context([exam], [learn], profile).new_cap[0] == 60
    assert _passes([exam], [learn], profile) == {nov(1): [(learn.id, PACED)]}


@pytest.mark.usefixtures("cap_on")
def test_the_cap_follows_the_capacity_not_the_budget() -> None:
    """Test 4: one window of 240 and a budget of 240 hold 190 (planning_capacity), so
    the cap is 114: a second learn of 60 (120), due and ahead of the line (90), waits
    for November 2. A cap on the budget (144) would take it on November 1."""
    profile = make_profile(wake_time=time(8), sleep_time=time(13))  # one window of 240
    exam = make_exam(nov(6))  # study days November 1-4: phase 1 is November 1-2
    learns = [make_task(exam, 60) for _ in range(3)]
    days = study_days(profile, [exam], NOW)
    assert [[window.minutes for window in day.windows] for day in days] == [[240]] * 4
    assert planning_capacity([240], 240) == 190
    context = _context([exam], learns, profile)
    assert context.new_cap[0] == 114
    assert context.lines[(exam.id, "L")][0] == 90
    assert _passes([exam], learns, profile) == {
        nov(1): [(learns[0].id, PACED)],
        nov(2): [(learns[1].id, PACED), (learns[2].id, PACED)],
    }


@pytest.mark.usefixtures("cap_on")
def test_a_learn_the_line_is_behind_is_not_capped() -> None:
    """A learn the line is already past (done + m <= line) goes in over the cap. One
    study day in phase 1, so the line is all the learning: four learns of 60 (240 > 144)
    go in the paced pass on November 1."""
    exam = make_exam(nov(4))  # study days November 1-2: phase 1 is November 1
    learns = [make_task(exam, 60) for _ in range(4)]
    assert _passes([exam], learns, make_profile())[nov(1)] == [
        (learn.id, PACED) for learn in learns
    ]


@pytest.mark.usefixtures("cap_on")
def test_a_review_is_not_new_material() -> None:
    """The cap counts learn only, not review: after a review of 90, a learn of 90
    that is ahead of the line (135) goes in, 90 <= 144; counting the review, 180 would
    be over the cap."""
    exam = make_exam(nov(6))  # study days November 1-4: phase 1 is November 1-2
    review = make_task(exam, 90, TaskKind.REVIEW)
    learn, later = make_task(exam, 90), make_task(exam, 90)
    tasks = [review, learn, later]
    assert _context([exam], tasks, make_profile()).lines[(exam.id, "L")][0] == 135
    assert _passes([exam], tasks, make_profile())[nov(1)] == [
        (review.id, PACED),
        (learn.id, PACED),
    ]


@pytest.mark.usefixtures("cap_on")
def test_a_pulled_learn_is_not_capped() -> None:
    """What a line pulls is exempt from the cap, so "all the learning of the paced pass
    is under the cap" does not hold: on November 1 the learning line places a learn of
    60, then reaches a learn that waits for a learn of 90 and pulls it, 150 > 144. The
    one waiting goes on November 2."""
    exam = make_exam(nov(6))  # study days November 1-4: phase 1 is November 1-2
    first = make_task(exam, 60)
    head = make_task(exam, 90)
    waiting = make_task(exam, 60, depends_on=head.id)
    practice = make_task(exam, 60, TaskKind.PRACTICE)
    tasks = [first, waiting, head, practice]
    profile = make_profile()
    assert _passes([exam], tasks, profile) == {
        nov(1): [(first.id, PACED), (head.id, PACED), (practice.id, PACED)],
        nov(2): [(waiting.id, PACED)],
    }
    context, days, progress = _runs([exam], tasks, profile)
    assert sum(item.minutes for item in days[0].items if item.task_id != practice.id) == 150
    assert context.new_cap[0] == 144
    assert (0, head.id) not in progress.lined
    assert {(0, first.id), (0, practice.id), (1, waiting.id)} <= progress.lined


@pytest.mark.usefixtures("cap_on")
def test_a_part_of_a_started_learn_is_not_capped() -> None:
    """A part of a started multi-day task is not placed by a line, so the cap does not
    hold it: after the day's simulation (60), the next bite of a split learn (150 > 144)
    goes in the paced pass."""
    exam = make_exam(nov(4))  # study days November 1-2: the simulation goes on November 2
    learn = make_task(exam, 300, bite_minutes=150)
    simulation = make_task(exam, 60, TaskKind.SIMULATION)
    profile = make_profile()
    assert [index for index, _ in _context([exam], [learn, simulation], profile).simulations] == [1]
    assert _passes([exam], [learn, simulation], profile) == {
        nov(1): [(learn.id, PACED)],
        nov(2): [(simulation.id, PACED), (learn.id, PACED)],
    }


def test_no_day_of_the_window_stays_empty_while_a_task_is_ready() -> None:
    """Test 5: the practice line reaches the second practice only on November 4, so
    November 3 would stay empty; the rule puts it there. Not on a day where a fixed
    block took minutes."""
    exam = make_exam(nov(8))  # study days November 1-6: phases 3/2/1
    learn = make_task(exam, 60)
    first, second = (make_task(exam, 60, TaskKind.PRACTICE, depends_on=learn.id) for _ in range(2))
    tasks = [learn, first, second]
    profile = make_profile()
    plain = {
        nov(1): [(learn.id, 60)],
        nov(2): [(first.id, 60)],
    }
    assert by_day(_paced([exam], tasks, profile)) == plain | {nov(3): [(second.id, 60)]}
    assert _passes([exam], tasks, profile)[nov(3)] == [(second.id, PACED)]
    # A fixed block took 30 minutes of November 3: the day keeps its line, and the
    # practice goes on November 4, where its line reaches it.
    fixed = assign_days(profile, [exam], tasks, NOW, used={nov(3): 30}, spread=True)
    assert by_day(fixed) == plain | {nov(4): [(second.id, 60)]}


def test_no_empty_day_does_not_pull_a_final_review_before_its_zone() -> None:
    """Test 5: a final review alone on the board waits for its zone (November 9-10):
    November 1-8 stay empty."""
    exam = make_exam(nov(12))  # study days November 1-10: phase 3 is November 9-10
    final = make_task(exam, 60, TaskKind.FINAL_REVIEW, topic_weight=2)
    context = _context([exam], [final], make_profile())
    assert context.lines[(exam.id, "F")][7:9] == (0, 30)
    assert by_day(_paced([exam], [final], make_profile())) == {nov(9): [(final.id, 60)]}


def _names(result: DayAssignment, tasks: dict[str, Task]) -> dict[date, list[str]]:
    """Every day of the result as the sorted names of its items."""
    names = {task.id: name for name, task in tasks.items()}
    return {
        plan.day.date: sorted(names[item.task_id] for item in plan.items) for plan in result.days
    }


def test_the_worked_example_of_one_exam() -> None:
    """Test 6: the table of chapter 4, one exam."""
    profile, exam, tasks, now = _worked_example()
    result = assign_days(profile, [exam], list(tasks.values()), now, spread=True)
    assert result.unscheduled == ()
    table = {
        6: ["rev"],
        7: ["L1"],
        8: ["P1a"],
        9: ["L2", "P1b", "R11"],
        10: ["L3", "P3"],
        11: ["P2", "R12"],
        12: ["R13"],
        13: ["F2", "F3"],
        14: ["S1"],
        15: ["F1", "SR1"],
    }
    assert _names(result, tasks) == {
        date(2026, 12, day): sorted(names) for day, names in table.items()
    }


@pytest.mark.usefixtures("cap_on")
def test_the_worked_example_of_two_exams() -> None:
    """Test 6: the table of chapter 4, two exams, with the cap on (10.12-13.12 need it;
    by default it is off). A keeps the three first recalls and
    F2 of its rounds; B (December 22) has 15 study days: three first recalls, three
    final reviews and two second recalls (weight 3 and up)."""
    profile, exam, tasks, now = _worked_example()
    for name in ("F1", "F3"):
        del tasks[name]  # A's rounds: F1 (105) does not go in the 90 left, F2 does
    second = make_exam(date(2026, 12, 22), difficulty=3)

    def add(name: str, minutes: int, kind: TaskKind, **fields: object) -> Task:
        task = make_task(second, minutes, kind, **fields)
        tasks[name] = task
        return task

    add("B.rev", 30, TaskKind.REVIEW)
    learns: dict[int, Task] = {}
    for topic, weight in ((1, 4), (2, 3), (3, 2)):
        learns[topic] = add(f"B.L{topic}", 60, TaskKind.LEARN, topic_weight=weight)
        add(f"B.P{topic}", 60, TaskKind.PRACTICE, topic_weight=weight, depends_on=learns[topic].id)
    simulation = add("B.S1", 150, TaskKind.SIMULATION)
    add("B.SR1", 60, TaskKind.SIMULATION_REVIEW, depends_on=simulation.id)
    recalls: dict[int, Task] = {}
    for topic, weight in ((1, 4), (2, 3), (3, 2)):
        recalls[topic] = add(
            f"B.R1{topic}",
            20,
            TaskKind.RECALL,
            topic_weight=weight,
            depends_on=learns[topic].id,
            gap_days=2,
        )
    for topic, weight in ((1, 4), (2, 3), (3, 2)):
        add(f"B.F{topic}", 30 + 15 * weight, TaskKind.FINAL_REVIEW, topic_weight=weight)
    for topic, weight in ((1, 4), (2, 3)):
        add(
            f"B.R2{topic}",
            20,
            TaskKind.RECALL,
            topic_weight=weight,
            depends_on=recalls[topic].id,
            gap_days=5,
        )
    result = assign_days(profile, [exam, second], list(tasks.values()), now, spread=True)
    assert result.unscheduled == ()
    table = {
        6: ["rev", "B.rev"],
        7: ["L1"],
        8: ["P1a", "B.L1"],
        9: ["P1b", "L2", "R11"],
        10: ["B.P1", "L3", "B.R11"],
        11: ["P2", "B.L2", "R12"],
        12: ["B.P2", "B.L3", "R13"],
        13: ["P3", "B.R12", "F2"],
        14: ["S1", "B.R13"],
        15: ["SR1", "B.R21"],
        16: ["B.P3"],
        17: [],
        18: ["B.R22", "B.F3", "B.F2"],
        19: ["B.S1"],
        20: ["B.SR1", "B.F1"],
    }
    assert _names(result, tasks) == {
        date(2026, 12, day): sorted(names) for day, names in table.items()
    }


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_a_line_keeps_learning_under_the_cap(inputs: PlannerInputs) -> None:
    """With the cap on: every learn a pace line placed (progress.lined) that is not its
    day's first item, and that the line was not behind (done + m > line, done the exam's
    learning minutes placed before it), leaves the day's learning, up to and including
    it, at most the day's cap. A pull, a part of
    a started task, a learn the line is behind and the later passes are not held
    (test_a_pulled_learn_is_not_capped, test_a_learn_the_line_is_behind_is_not_capped)."""
    profile, exams, tasks, now, busy = inputs
    with mock.patch.object(assign_module, "NEW_MATERIAL_CAP_ENABLED", True):
        context, days, progress = _runs(exams, tasks, profile, now, busy)
    done: dict[UUID, int] = {}  # exam -> its learning-class minutes the paced pass placed
    for day in days:
        learning = 0
        for position, (item, pass_) in enumerate(
            zip(day.items, progress.passes.get(day.index, []), strict=True)
        ):
            task = context.by_id[item.task_id]
            if pass_ is not PACED:
                continue  # the later passes come after every day of the paced pass
            before = done.get(task.exam_id, 0)
            if assign_module._CLASS.get(task.kind) is assign_module._Class.LEARN:
                done[task.exam_id] = before + item.minutes
            if task.kind is not TaskKind.LEARN:
                continue
            learning += item.minutes
            if (
                position > 0
                and (day.index, item.task_id) in progress.lined
                and before + item.minutes > context.lines[(task.exam_id, "L")][day.index]
            ):
                assert learning <= context.new_cap[day.index]


# Task 9: the rounds study_rounds makes, as tasks the planner schedules, converted by the
# domain's round_tasks (Task 16), as the bank and the analysis service (Task 13) do.


def _study_dates(profile: Profile, result: PlanResult) -> dict[UUID, list[date]]:
    """Task -> the study days of its blocks, in order."""
    dates: dict[UUID, list[date]] = {}
    for block in sorted(result.blocks, key=lambda block: block.interval.start):
        dates.setdefault(block.task_id, []).append(study_date(profile, block.interval.start))
    return dates


def _core_reported(tasks: Sequence[Task], result: PlanResult) -> int:
    layer = optional_layer(tasks)
    return sum(item.minutes for item in result.unscheduled if item.task_id not in layer)


def _assert_gaps(tasks: Sequence[Task], dates: Mapping[UUID, list[date]]) -> None:
    """N1 on the rounds: every block of a placed recall is gap_days after its
    prerequisite's last block."""
    for task in tasks:
        if task.kind is TaskKind.RECALL and task.id in dates:
            assert task.depends_on is not None
            after = dates[task.depends_on][-1] + timedelta(days=task.gap_days)
            assert all(day >= after for day in dates[task.id])


@st.composite
def _topic_boards(
    draw: st.DrawFn,
) -> tuple[int, Exam, list[RoundTopic], list[Task], int, Iterator[UUID]]:
    """One exam with 7-20 study days of 240; 1-6 topics, each with a learn of 30-90 and
    maybe a practice of 30-90 after it; and minutes for the rounds of at least 20 for
    each topic."""
    ids = iter(draw(st.lists(st.uuids(), min_size=48, max_size=48, unique=True)))
    days = draw(st.integers(7, 20))
    exam = _exam_in(days)
    topics: list[RoundTopic] = []
    tasks: list[Task] = []
    for position in range(draw(st.integers(1, 6))):
        topic = RoundTopic(id=next(ids), weight=draw(st.integers(1, 5)), position=position)
        topics.append(topic)
        fields: dict[str, object] = {"topic_id": topic.id, "topic_weight": topic.weight}
        learn = make_task(exam, draw(st.integers(30, 90)), LEARN, id=next(ids), **fields)
        tasks.append(learn)
        if draw(st.booleans()):
            minutes = draw(st.integers(30, 90))
            tasks.append(
                make_task(exam, minutes, PRACTICE, id=next(ids), depends_on=learn.id, **fields)
            )
    minutes = draw(st.integers(20 * len(topics), 20 * len(topics) + 900))
    return days, exam, topics, tasks, minutes, ids


def _sources(tasks: Sequence[Task]) -> list[RoundSource]:
    return [
        RoundSource(id=task.id, kind=task.kind, topic_id=task.topic_id, position=position)
        for position, task in enumerate(tasks)
    ]


@PROPERTY_SETTINGS
@given(_topic_boards())
def test_every_topic_is_met_on_two_study_days(
    board: tuple[int, Exam, list[RoundTopic], list[Task], int, Iterator[UUID]],
) -> None:
    """N3 (test 7): with the rounds of study_rounds and no core minutes in the report,
    every topic appears on two different study days at least; the recalls keep their
    gaps."""
    days, exam, topics, tasks, minutes, ids = board
    profile = make_profile()
    assert len(study_days(profile, [exam], NOW)) == days
    window = exam_study_dates(profile, [exam], NOW)[exam.id]
    assert len(window) == days
    rounds = study_rounds(topics, _sources(tasks), window, minutes)
    board_tasks = [*tasks, *round_tasks(exam, topics, rounds, lambda _: next(ids))]
    result = plan(profile, [exam], board_tasks, [], NOW)
    dates = _study_dates(profile, result)
    _assert_gaps(board_tasks, dates)
    if _core_reported(board_tasks, result) == 0:
        for topic in topics:
            met = {
                day
                for task in board_tasks
                if task.topic_id == topic.id
                for day in dates.get(task.id, [])
            }
            assert len(met) >= 2


def test_a_recall_whose_gap_does_not_fit_before_the_exam_is_a_shortfall() -> None:
    """Test 9: five study days, each full with one of a topic's chained learns of 240,
    so its last learn is on the last day; the first recall (the 20 minutes there are)
    cannot wait two days. It is reported as dependency_too_late, blocked by that learn,
    and its minutes are the exam's shortfall, like any core task."""
    exam = _exam_in(5)
    topic = RoundTopic(id=uuid4(), weight=1, position=0)
    learns: list[Task] = []
    for _ in range(5):
        depends_on = learns[-1].id if learns else None
        learns.append(
            make_task(exam, 240, depends_on=depends_on, topic_id=topic.id, topic_weight=1)
        )
    rounds = study_rounds([topic], _sources(learns), _window(5), 20)
    assert [(new.kind, new.round, new.depends_on) for new in rounds] == [
        (TaskKind.RECALL, 1, learns[-1].id)
    ]
    (recall,) = round_tasks(exam, [topic], rounds, lambda _: uuid4())
    profile = make_profile()
    result = plan(profile, [exam], [*learns, recall], [], NOW)
    dates = _study_dates(profile, result)
    assert [dates[learn.id] for learn in learns] == [[nov(day)] for day in range(1, 6)]
    assert result.unscheduled == (
        Unscheduled(
            task_id=recall.id,
            minutes=20,
            reason=UnscheduledReason.DEPENDENCY_TOO_LATE,
            blocked_by=learns[-1].id,
        ),
    )
    assert [(item.exam_id, item.minutes) for item in result.shortfalls] == [(exam.id, 20)]


def test_the_later_rounds_are_the_optional_layer_and_keep_their_gaps() -> None:
    """Forty study days: a topic of weight 3 gets its first recall and the final review
    as core, the second and third recalls as the optional layer; plan() places all of
    them, each recall at least its gap after the round before."""
    exam = _exam_in(40)
    topic = RoundTopic(id=uuid4(), weight=3, position=0)
    learn = make_task(exam, 60, topic_id=topic.id, topic_weight=3)
    rounds = study_rounds([topic], _sources([learn]), _window(40), 1000)
    assert [(new.kind, new.round) for new in rounds] == [
        (TaskKind.RECALL, 1),
        (TaskKind.FINAL_REVIEW, 0),
        (TaskKind.RECALL, 2),
        (TaskKind.RECALL, 3),
    ]
    made = round_tasks(exam, [topic], rounds, lambda _: uuid4())
    tasks = [learn, *made]
    assert optional_layer(tasks) == {made[2].id, made[3].id}
    profile = make_profile()
    result = plan(profile, [exam], tasks, [], NOW)
    assert result.unscheduled == ()
    dates = _study_dates(profile, result)
    _assert_gaps(tasks, dates)
    assert {task.id for task in tasks} == set(dates)


# Task 19: the study days the rounds' window counts are the planner's.


def test_the_study_dates_of_the_worked_example() -> None:
    """Chapter 4: ten study days of 180, December 6-15."""
    profile, exam, _, now = _worked_example()
    assert exam_study_dates(profile, [exam], now) == {
        exam.id: tuple(date(2026, 12, d) for d in range(6, 16))
    }


def test_a_day_with_less_capacity_than_a_part_is_no_study_date() -> None:
    """Windows 08:00-12:00 and 17:00-18:00. At 11:00 on November 1 the first day has two
    windows of 60: its capacity is 120 - 70 - 20 - 10 = 20 < 30, so it is a day with
    windows and not a study date; the other days hold 120."""
    profile = make_profile(
        sleep_time=time(18, 0),
        study_windows=frozenset({StudyWindow.MORNING, StudyWindow.EVENING}),
    )
    exam = _exam_in(5)
    now = datetime(2026, 11, 1, 11, 0, tzinfo=JLM)
    days = study_days(profile, [exam], now)
    capacity = [planning_capacity([w.minutes for w in day.windows], 240) for day in days]
    assert [day.date for day in days] == [nov(d) for d in range(1, 6)]
    assert capacity == [20, 120, 120, 120, 120]
    assert exam_study_dates(profile, [exam], now) == {exam.id: tuple(nov(d) for d in range(2, 6))}


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_the_study_dates_are_the_positions_of_a_board_without_blocks(
    inputs: PlannerInputs,
) -> None:
    """Test 8: exam_study_dates gives, for each exam, the dates of the study days the
    planner prepares (_prepare's positions) on the same board without busy time. The
    positions are caught from _prepare's own call of _study_positions (a spy), so the test
    compares with what _prepare computed, not with a copy of its code."""
    profile, exams, tasks, now, _ = inputs
    real = assign_module._study_positions
    caught: list[dict[UUID, tuple[int, ...]]] = []

    def spy(
        eligible: Mapping[UUID, tuple[int, ...]], capacity: Sequence[int]
    ) -> dict[UUID, tuple[int, ...]]:
        positions = real(eligible, capacity)
        caught.append(positions)
        return positions

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(assign_module, "_study_positions", spy)
        context = _context(exams, tasks, profile, now)
    assert len(caught) == 1
    assert exam_study_dates(profile, exams, now) == {
        exam_id: tuple(context.dates[index] for index in own) for exam_id, own in caught[0].items()
    }


# Task 19, test 3: the fill in which the rounds yield.


def _assert_rounds_yield(
    context: assign_module._Context,
    days: Sequence[assign_module._Day],
    progress: assign_module._Progress,
) -> None:
    """No round work goes in the paced pass; the finals-back pass places only the round
    final reviews the rescue pass held back, and each on a day with no later day of its
    exam that would have held it then (the pass goes from the last day back, so a later
    day had then the items of every pass before the optional one)."""
    for day in days:
        for item, pass_ in zip(day.items, progress.passes.get(day.index, []), strict=True):
            if item.task_id in context.round_work:
                assert pass_ is not PACED
            if pass_ is not FINALS_BACK:
                continue
            assert item.task_id in context.held_finals
            task = context.by_id[item.task_id]
            for later in days[day.index + 1 :]:
                if later.index not in context.eligible[task.exam_id]:
                    continue
                then = assign_module._Day(
                    index=later.index,
                    date=later.date,
                    windows=later.windows,
                    limit=later.limit,
                    takes_simulation=later.takes_simulation,
                )
                for earlier, earlier_pass in zip(
                    later.items, progress.passes.get(later.index, []), strict=True
                ):
                    if earlier_pass is not OPTIONAL:
                        kind = context.by_id[earlier.task_id].kind
                        then.add(earlier, simulation=kind is TaskKind.SIMULATION)
                assert not then.fits(task.estimated_minutes)


def test_the_rounds_yield_on_the_board_of_test_2() -> None:
    profile, exams, tasks, now = rounds_yield_board()
    context, days, progress = _runs(exams, tasks, profile, now, rounds_yield=True)
    rounds = {task.id for task in tasks if task.kind in (TaskKind.RECALL, TaskKind.FINAL_REVIEW)}
    assert context.round_work == rounds
    assert context.held_finals == {t.id for t in tasks if t.kind is TaskKind.FINAL_REVIEW}
    assert set(context.demoted[: len(rounds)]) == rounds
    assert context.lines.get((exams[0].id, "F")) is None
    assert exams[0].id not in context.final_from
    _assert_rounds_yield(context, days, progress)
    placed = {pass_ for passes in progress.passes.values() for pass_ in passes}
    assert FINALS_BACK in placed


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_the_rounds_yield_keeps_the_rounds_out_of_the_paced_pass(inputs: PlannerInputs) -> None:
    profile, exams, tasks, now, busy = inputs
    context, days, progress = _runs(exams, tasks, profile, now, busy, rounds_yield=True)
    _assert_rounds_yield(context, days, progress)


@PROPERTY_SETTINGS
@given(planner_inputs())
def test_without_the_yield_the_assignment_offers_what_it_did(inputs: PlannerInputs) -> None:
    """With rounds_yield off, _prepare takes the path that has no round work. The
    demoted tasks are _demote's on the whole input, no task is round work or held back,
    the rescue pass offers each exam's kept work and then its demoted work, and the
    finals-back pass offers the kept final reviews."""
    profile, exams, tasks, now, busy = inputs
    context = _context(exams, tasks, profile, now, busy)
    assert context.round_work == frozenset()
    assert context.held_finals == frozenset()
    limits = assign_module._Limits(
        daily=profile.daily_study_minutes, used=MappingProxyType({}), simulation_days=frozenset()
    )
    days = assign_module._new_days(study_days(profile, exams, now, busy), limits)
    ranked = sorted(exams, key=lambda e: (e.exam_date, -e.difficulty))
    last_day = {exam.id: last_study_day(exam, profile) for exam in exams}
    capacity = [planning_capacity(day.windows, day.limit) for day in days]
    todo = [task for task in tasks if task.status is TaskStatus.TODO]
    assert context.demoted == assign_module._demote(
        ranked,
        todo,
        optional_layer(tasks),
        resolve_dependencies(tasks),
        days,
        last_day,
        capacity,
    )
    kept, demoted = assign_module._Tier.KEPT, assign_module._Tier.DEMOTED
    for exam in context.exams:
        rescue = exam.offered_others[assign_module._Pass.RESCUE]
        assert rescue == (*exam.others[kept], *exam.others[demoted])
        assert exam.back_finals == exam.by_class[assign_module._Class.FINAL]


def test_round_work_is_what_no_other_core_task_waits_for() -> None:
    """A recall that a learn waits for is not round work (holding it back would let the
    learn go before it), and neither is the recall it waits for; an optional or done
    task and a final review nobody waits for are what they were."""
    exam = _exam_in(10)
    free = make_task(exam, 20, TaskKind.RECALL)
    first = make_task(exam, 20, TaskKind.RECALL)
    second = make_task(exam, 20, TaskKind.RECALL, depends_on=first.id)
    learn = make_task(exam, 60, depends_on=second.id)
    final = make_task(exam, 60, TaskKind.FINAL_REVIEW)
    extra = make_task(exam, 20, TaskKind.RECALL, optional=True)
    done = make_task(exam, 20, TaskKind.RECALL, status=TaskStatus.DONE)
    tasks = [free, first, second, learn, final, extra, done]
    found = assign_module.find_round_work(tasks, optional_layer(tasks))
    assert found == {free.id, final.id}
