import datetime as dt
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from app.domain.pace import over_pace
from app.domain.planner.intervals import Interval
from app.domain.planner.model import (
    BlockStatus,
    ExistingBlock,
    Profile,
    StudyWindow,
    Task,
    TaskKind,
    TaskStatus,
)

UTC = dt.UTC
NOW = dt.datetime(2026, 12, 20, 6, 0, tzinfo=UTC)
DAY = dt.date(2026, 12, 21)


def make_profile(
    *, daily: int = 240, pace: int = 100, sleep: dt.time = dt.time(23), wake: dt.time = dt.time(7)
) -> Profile:
    return Profile(
        timezone=ZoneInfo("UTC"),
        wake_time=wake,
        sleep_time=sleep,
        daily_study_minutes=daily,
        study_windows=frozenset(StudyWindow),
        rest_days_before_exam=0,
        pace_percent=pace,
    )


def task(exam: UUID, *, optional: bool = False) -> Task:
    return Task(
        id=uuid4(),
        exam_id=exam,
        kind=TaskKind.LEARN,
        estimated_minutes=60,
        optional=optional,
    )


def block(
    t: Task,
    minutes: int,
    *,
    day: dt.date = DAY,
    hour: int = 9,
    status: BlockStatus = BlockStatus.PLANNED,
    start: dt.datetime | None = None,
) -> ExistingBlock:
    begin = start or dt.datetime.combine(day, dt.time(hour), UTC)
    return ExistingBlock(
        id=uuid4(),
        task_id=t.id,
        interval=Interval(begin, begin + dt.timedelta(minutes=minutes)),
        status=status,
        pinned=False,
    )


def test_no_pace_or_full_pace_is_empty() -> None:
    exam = uuid4()
    t = task(exam)
    blocks = [block(t, 200)]
    assert over_pace(make_profile(), None, [t], blocks, NOW) == {}
    assert over_pace(make_profile(), 100, [t], blocks, NOW) == {}


def test_one_day_one_exam() -> None:
    exam = uuid4()
    t = task(exam)
    assert over_pace(make_profile(), 75, [t], [block(t, 200)], NOW) == {exam: 20}


def test_excess_is_shared_by_weight_with_largest_remainder() -> None:
    a, b = uuid4(), uuid4()
    ta, tb = task(a), task(b)
    blocks = [block(ta, 150, hour=8), block(tb, 50, hour=12)]
    assert over_pace(make_profile(), 75, [ta, tb], blocks, NOW) == {a: 15, b: 5}


def test_under_the_pace_gives_nothing() -> None:
    exam = uuid4()
    t = task(exam)
    assert over_pace(make_profile(), 75, [t], [block(t, 180)], NOW) == {}


def test_optional_done_and_started_blocks_do_not_count() -> None:
    exam = uuid4()
    core = task(exam)
    extra = task(exam, optional=True)
    blocks = [
        block(core, 100, hour=8),
        block(extra, 100, hour=10),
        block(core, 100, hour=12, status=BlockStatus.DONE),
        block(core, 100, hour=7, start=NOW - dt.timedelta(minutes=30)),
    ]
    assert over_pace(make_profile(), 75, [core, extra], blocks, NOW) == {}
    blocks.append(block(core, 100, hour=14))
    assert over_pace(make_profile(), 75, [core, extra], blocks, NOW) == {exam: 20}


def test_a_done_task_does_not_count() -> None:
    exam = uuid4()
    t = Task(
        id=uuid4(),
        exam_id=exam,
        kind=TaskKind.LEARN,
        estimated_minutes=60,
        status=TaskStatus.DONE,
    )
    assert over_pace(make_profile(), 75, [t], [block(t, 240)], NOW) == {}


def test_a_block_after_midnight_belongs_to_the_previous_study_day() -> None:
    exam = uuid4()
    t = task(exam)
    profile = make_profile(sleep=dt.time(2))
    evening = block(t, 150, hour=20)
    after_midnight = block(t, 50, day=DAY + dt.timedelta(days=1), hour=1)
    # Both are study day DAY: 200 minutes against 180.
    assert over_pace(profile, 75, [t], [evening, after_midnight], NOW) == {exam: 20}


def test_days_are_counted_separately() -> None:
    exam = uuid4()
    t = task(exam)
    blocks = [block(t, 200, day=DAY), block(t, 200, day=DAY + dt.timedelta(days=1))]
    assert over_pace(make_profile(), 75, [t], blocks, NOW) == {exam: 40}


def test_the_planner_profile_pace_is_ignored() -> None:
    exam = uuid4()
    t = task(exam)
    blocks = [block(t, 200)]
    results = [over_pace(make_profile(pace=p), 75, [t], blocks, NOW) for p in (100, 60)]
    assert results[0] == results[1] == {exam: 20}
