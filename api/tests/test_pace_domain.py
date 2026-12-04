import datetime as dt
from zoneinfo import ZoneInfo

from app.domain.pace import (
    PACE_JUMP_PERCENT,
    PaceBlock,
    PaceMeasure,
    measure_pace,
    next_pace,
    window_of,
)
from app.domain.planner.intervals import Interval
from app.domain.planner.model import BlockStatus, Profile, StudyWindow

UTC = dt.UTC
NOW = dt.datetime(2026, 12, 20, 12, 0, tzinfo=UTC)
TODAY = NOW.date()


def make_profile(sleep: dt.time = dt.time(23)) -> Profile:
    return Profile(
        timezone=ZoneInfo("UTC"),
        wake_time=dt.time(7),
        sleep_time=sleep,
        daily_study_minutes=240,
        study_windows=frozenset(StudyWindow),
        rest_days_before_exam=1,
    )


def block(
    days_ago: int, status: BlockStatus, *, hour: int = 10, minute: int = 0, minutes: int = 60
) -> PaceBlock:
    start = dt.datetime.combine(TODAY - dt.timedelta(days=days_ago), dt.time(hour, minute), UTC)
    return PaceBlock(interval=Interval(start, start + dt.timedelta(minutes=minutes)), status=status)


def days_of(count: int, status: BlockStatus = BlockStatus.DONE) -> list[PaceBlock]:
    return [block(d, status) for d in range(1, count + 1)]


def test_no_history_gives_none() -> None:
    result = measure_pace(make_profile(), [], NOW)
    assert result.percent is None
    assert result.study_days == 0
    assert result.preferred_window is None
    assert result.done_blocks == 0


def test_four_days_is_not_enough() -> None:
    profile = make_profile()
    four = measure_pace(profile, days_of(4), NOW)
    assert four.percent is None
    assert four.study_days == 4
    five = measure_pace(profile, days_of(5), NOW)
    assert five.percent == 100
    assert five.study_days == 5


def _minutes(done: int, ended: int) -> list[PaceBlock]:
    history = [block(d, BlockStatus.DONE, minutes=1) for d in range(2, 6)]
    # Four one-minute done blocks on days 2-5, so the rest sits on day 1.
    done_left = done - 4
    missed_left = (ended - 4) - done_left
    if done_left > 0:
        history.append(block(1, BlockStatus.DONE, hour=8, minutes=done_left))
    if missed_left > 0:
        history.append(block(1, BlockStatus.MISSED, hour=12, minutes=missed_left))
    return history


def test_percent_rounds_to_five_and_clamps() -> None:
    profile = make_profile()
    for done, expected in [(70, 70), (72, 70), (73, 75), (30, 50), (100, 100)]:
        assert measure_pace(profile, _minutes(done, 100), NOW).percent == expected, done


def test_only_last_14_study_days() -> None:
    history = [block(d, BlockStatus.MISSED) for d in range(15, 21)]
    history += [block(d, BlockStatus.DONE) for d in range(1, 15)]
    result = measure_pace(make_profile(), history, NOW)
    assert result.study_days == 14
    assert result.percent == 100


def test_today_and_unfinished_blocks_do_not_count() -> None:
    profile = make_profile()
    base = days_of(5)
    today_missed = block(0, BlockStatus.MISSED, hour=8)
    unfinished = block(0, BlockStatus.PLANNED, hour=11, minute=30)  # ends 12:30 > NOW
    result = measure_pace(profile, [*base, today_missed, unfinished], NOW)
    assert result == measure_pace(profile, base, NOW)
    assert result.percent == 100


def test_planned_past_counts_as_not_done() -> None:
    history = [*days_of(4), block(5, BlockStatus.PLANNED)]
    result = measure_pace(make_profile(), history, NOW)
    assert result.study_days == 5
    assert result.done_blocks == 4
    assert result.percent == 80


def test_late_sleeper_block_after_midnight_belongs_to_the_evening() -> None:
    profile = make_profile(sleep=dt.time(2))
    history = [block(d, BlockStatus.DONE) for d in range(2, 6)]
    # 00:30 on day -1 belongs to the study date of day -2, already counted.
    late = block(1, BlockStatus.DONE, hour=0, minute=30)
    assert measure_pace(profile, [*history, late], NOW).study_days == 4
    # 00:30 today belongs to yesterday's study date, which is over: a fifth day.
    today_late = block(0, BlockStatus.DONE, hour=0, minute=30)
    assert measure_pace(profile, [*history, today_late], NOW).study_days == 5


def test_preferred_window_needs_ten_done() -> None:
    profile = make_profile()

    def spread(morning_done: int, evening_done: int) -> list[PaceBlock]:
        out: list[PaceBlock] = []
        for i in range(morning_done):
            out.append(
                block(1 + i % 6, BlockStatus.DONE, hour=7 + i % 2, minute=(i // 2) * 15, minutes=10)
            )
        for i in range(evening_done):
            out.append(block(1 + i % 6, BlockStatus.DONE, hour=18, minute=i * 5, minutes=5))
        return out

    nine = measure_pace(profile, spread(5, 4), NOW)
    assert nine.done_blocks == 9
    assert nine.preferred_window is None
    # Morning: 5 done, plus a missed morning block -> rate below 1; evening is all done.
    history = [*spread(5, 5), block(1, BlockStatus.MISSED, hour=9, minute=30)]
    ten = measure_pace(profile, history, NOW)
    assert ten.done_blocks == 10
    assert ten.preferred_window == StudyWindow.EVENING
    tie = measure_pace(profile, spread(5, 5), NOW)
    assert tie.preferred_window == StudyWindow.MORNING


def test_window_of_follows_study_window_hours() -> None:
    profile = make_profile()

    def at(hour: int, minute: int = 0) -> dt.datetime:
        return dt.datetime(2026, 12, 1, hour, minute, tzinfo=UTC)

    assert window_of(profile, at(6)) == StudyWindow.MORNING
    assert window_of(profile, at(12)) == StudyWindow.AFTERNOON
    assert window_of(profile, at(20, 59)) == StudyWindow.EVENING
    assert window_of(profile, at(21)) == StudyWindow.NIGHT
    assert window_of(profile, at(1, 59)) == StudyWindow.NIGHT
    assert window_of(profile, at(2)) is None
    assert window_of(profile, at(5, 59)) is None


def test_next_pace_rules() -> None:
    measured = PaceMeasure(percent=60, study_days=10, preferred_window=None, done_blocks=3)
    none = PaceMeasure(percent=None, study_days=2, preferred_window=None, done_blocks=0)
    assert next_pace(85, None, none, NOW) == (85, False)
    assert next_pace(85, None, measured, NOW) == (60, True)
    six = NOW - dt.timedelta(days=6)
    seven = NOW - dt.timedelta(days=7)
    assert next_pace(70, six, measured, NOW) == (70, False)  # diff 10, not above the jump
    assert PACE_JUMP_PERCENT == 10
    assert next_pace(75, six, measured, NOW) == (60, True)  # diff 15
    assert next_pace(65, seven, measured, NOW) == (60, True)  # a week passed


def test_current_pace() -> None:
    from app.domain.pace import current_pace

    assert current_pace(None, None, NOW) is None
    assert current_pace(70, None, NOW) is None
    assert current_pace(None, NOW, NOW) is None
    assert current_pace(70, NOW - dt.timedelta(days=29), NOW) == 70
    assert current_pace(70, NOW - dt.timedelta(days=30), NOW) == 70
    assert current_pace(70, NOW - dt.timedelta(days=31), NOW) is None
