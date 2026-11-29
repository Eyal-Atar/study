"""The phases and pace lines of a whole plan (S47 Task 6): assign_days with spread."""

from collections.abc import Sequence
from datetime import date, datetime, time
from types import MappingProxyType

import pytest

from app.domain.planner import (
    DayAssignment,
    Exam,
    Interval,
    Profile,
    StudyWindow,
    Task,
    TaskKind,
    assign_days,
    planning_capacity,
    study_days,
)
from app.domain.planner import assign as assign_module
from tests.planner.factories import JLM, NOW, by_day, make_exam, make_profile, make_task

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


def _spread(
    exams: Sequence[Exam], tasks: Sequence[Task], profile: Profile | None = None
) -> DayAssignment:
    return assign_days(profile or make_profile(), exams, tasks, NOW, spread=True)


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
    assert assign_module._phase_bounds(count) == bounds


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
    assert assign_module._phase_bounds(34)[0] == 17
    context = _context([exam], [*simulations, *reviews], profile)
    assert context.simulations == tuple(zip((22, 27, 32), simulations, strict=True))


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
