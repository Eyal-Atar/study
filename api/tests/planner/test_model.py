from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

import pytest

from app.domain.planner import (
    BlockStatus,
    BlockWhy,
    DayItem,
    Exam,
    ExamShortfall,
    ExistingBlock,
    Interval,
    PlannedBlock,
    PlannerInputError,
    StudyWindow,
    Task,
    TaskKind,
    Unscheduled,
    UnscheduledReason,
    WhyCode,
    clip,
    merge,
    subtract,
)
from tests.planner.factories import make_exam, make_profile, make_task


def at(h: int, m: int = 0) -> datetime:
    return datetime(2026, 11, 2, h, m, tzinfo=UTC)


def iv(a: tuple[int, ...], b: tuple[int, ...]) -> Interval:
    return Interval(at(*a), at(*b))


def test_interval_minutes() -> None:
    assert iv((7,), (15,)).minutes == 480


@pytest.mark.parametrize(
    ("start", "end"),
    [
        (at(8), at(8)),
        (at(9), at(8)),
        (datetime(2026, 11, 2, 7), at(8)),
        (datetime(2026, 11, 2, 7, tzinfo=ZoneInfo("Asia/Jerusalem")), at(8)),
        (at(7).replace(second=30), at(8)),
    ],
    ids=["equal", "inverted", "naive", "non-utc", "seconds"],
)
def test_interval_rejects_bad_bounds(start: datetime, end: datetime) -> None:
    with pytest.raises(ValueError):
        Interval(start, end)


def test_merge_joins_overlapping_and_touching() -> None:
    intervals = [iv((9,), (10,)), iv((7,), (8,)), iv((8,), (8, 30)), iv((9, 30), (11,))]
    assert merge(intervals) == [iv((7,), (8, 30)), iv((9,), (11,))]


def test_subtract_cuts_a_hole() -> None:
    assert subtract([iv((7,), (15,))], iv((8,), (9,))) == [iv((7,), (8,)), iv((9,), (15,))]


def test_subtract_keeps_what_it_does_not_touch() -> None:
    intervals = [iv((7,), (8,)), iv((10,), (11,))]
    assert subtract(intervals, iv((8,), (10,))) == intervals


def test_subtract_removes_a_covered_interval() -> None:
    assert subtract([iv((8,), (9,))], iv((7,), (10,))) == []


def test_clip_to_bounds() -> None:
    intervals = [iv((7,), (9,)), iv((10,), (12,))]
    assert clip(intervals, start=at(8), end=at(11)) == [iv((8,), (9,)), iv((10,), (11,))]
    assert clip(intervals) == intervals


def test_profile_accepts_database_defaults() -> None:
    assert make_profile().study_start_delay == timedelta(hours=1)


@pytest.mark.parametrize(
    "overrides",
    [
        {"daily_study_minutes": 29},
        {"daily_study_minutes": 961},
        {"study_windows": frozenset()},
        {"rest_days_before_exam": -1},
        {"rest_days_before_exam": 15},
        {"wake_time": time(23, 0)},
        {"wake_time": time(8, 0, 30)},
        {"sleep_time": time(23, 0, tzinfo=UTC)},
        {"study_start_delay": timedelta(minutes=-1)},
        {"study_start_delay": timedelta(hours=6, minutes=1)},
    ],
)
def test_profile_rejects_out_of_range(overrides: dict[str, Any]) -> None:
    with pytest.raises(PlannerInputError):
        make_profile(**overrides)


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"timezone": "Asia/Jerusalem"}, id="timezone-str"),
        pytest.param({"study_windows": frozenset({"dawn"})}, id="unknown-window"),
        pytest.param({"study_windows": frozenset({"morning"})}, id="window-str"),
        pytest.param(
            {"study_windows": frozenset({StudyWindow.MORNING, "evening"})}, id="one-window-str"
        ),
    ],
)
def test_profile_rejects_wrong_types(overrides: dict[str, Any]) -> None:
    with pytest.raises(PlannerInputError):
        make_profile(**overrides)


@pytest.mark.parametrize("difficulty", [0, 6])
def test_exam_rejects_difficulty_out_of_range(difficulty: int) -> None:
    with pytest.raises(PlannerInputError):
        Exam(id=uuid4(), exam_date=date(2026, 12, 1), difficulty=difficulty)


def test_exam_rejects_an_id_that_is_not_a_uuid() -> None:
    fields: dict[str, Any] = {"id": str(uuid4()), "exam_date": date(2026, 12, 1), "difficulty": 3}
    with pytest.raises(PlannerInputError):
        Exam(**fields)


@pytest.mark.parametrize(
    "overrides",
    [
        {"estimated_minutes": 4},
        {"estimated_minutes": 601},
        {"focus": 0},
        {"focus": 11},
    ],
)
def test_task_rejects_out_of_range(overrides: dict[str, Any]) -> None:
    exam = make_exam(date(2026, 12, 1))
    with pytest.raises(PlannerInputError):
        make_task(exam, 60, **overrides)


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"kind": "learn"}, id="kind-str"),
        pytest.param({"status": "todo"}, id="status-str"),
        pytest.param({"id": str(uuid4())}, id="id-str"),
        pytest.param({"exam_id": str(uuid4())}, id="exam-id-str"),
        pytest.param({"depends_on": str(uuid4())}, id="depends-on-str"),
    ],
)
def test_task_rejects_wrong_types(overrides: dict[str, Any]) -> None:
    exam = make_exam(date(2026, 12, 1))
    with pytest.raises(PlannerInputError):
        make_task(exam, 60, **overrides)


def test_task_rejects_self_dependency() -> None:
    task_id = uuid4()
    with pytest.raises(PlannerInputError):
        Task(
            id=task_id,
            exam_id=uuid4(),
            kind=TaskKind.LEARN,
            estimated_minutes=60,
            depends_on=task_id,
        )


def test_profile_is_immutable() -> None:
    with pytest.raises(AttributeError):
        make_profile().daily_study_minutes = 100  # type: ignore[misc]
    assert replace(make_profile(), daily_study_minutes=100).daily_study_minutes == 100


def test_existing_block_accepts_valid_fields() -> None:
    block = ExistingBlock(
        id=uuid4(),
        task_id=uuid4(),
        interval=iv((7,), (8,)),
        status=BlockStatus.DONE,
        pinned=False,
    )
    assert block.status is BlockStatus.DONE


@pytest.mark.parametrize(
    "overrides",
    [
        {"id": "x"},
        {"task_id": "x"},
        {"interval": (at(7), at(8))},
        {"status": "done"},
        {"pinned": 1},
    ],
)
def test_existing_block_rejects_bad_types(overrides: dict[str, Any]) -> None:
    fields: dict[str, Any] = {
        "id": uuid4(),
        "task_id": uuid4(),
        "interval": iv((7,), (8,)),
        "status": BlockStatus.PLANNED,
        "pinned": True,
    }
    with pytest.raises(PlannerInputError):
        ExistingBlock(**{**fields, **overrides})


def test_existing_block_needs_a_uuid_id() -> None:
    with pytest.raises(PlannerInputError):
        ExistingBlock(
            id="x",  # type: ignore[arg-type]
            task_id=uuid4(),
            interval=iv((7,), (8,)),
            status=BlockStatus.PLANNED,
            pinned=False,
        )


def test_planned_block_id_is_a_uuid_or_none() -> None:
    fields: dict[str, Any] = {
        "task_id": uuid4(),
        "interval": iv((7,), (8,)),
        "part_index": 1,
        "part_count": 1,
    }
    with pytest.raises(PlannerInputError):
        PlannedBlock(**fields, block_id="x")  # type: ignore[arg-type]
    assert PlannedBlock(**fields).block_id is None
    assert PlannedBlock(**fields, block_id=None).block_id is None
    assert isinstance(PlannedBlock(**fields, block_id=uuid4()).block_id, UUID)


@pytest.mark.parametrize(
    ("part_index", "part_count", "valid"),
    [(1, 1, True), (2, 3, True), (0, 1, False), (2, 1, False), (1, 0, False)],
)
def test_planned_block_part_range(part_index: int, part_count: int, valid: bool) -> None:
    def build() -> PlannedBlock:
        return PlannedBlock(
            task_id=uuid4(),
            interval=iv((7,), (8,)),
            part_index=part_index,
            part_count=part_count,
        )

    if valid:
        build()
    else:
        with pytest.raises(PlannerInputError):
            build()


@pytest.mark.parametrize("overrides", [{"task_id": "x"}, {"interval": None}])
def test_planned_block_rejects_bad_types(overrides: dict[str, Any]) -> None:
    fields: dict[str, Any] = {
        "task_id": uuid4(),
        "interval": iv((7,), (8,)),
        "part_index": 1,
        "part_count": 1,
    }
    with pytest.raises(PlannerInputError):
        PlannedBlock(**{**fields, **overrides})


def test_exam_shortfall_needs_minutes() -> None:
    with pytest.raises(PlannerInputError):
        ExamShortfall(exam_id=uuid4(), minutes=0, daily_minutes=None)
    assert ExamShortfall(exam_id=uuid4(), minutes=1, daily_minutes=None).minutes == 1


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"study_windows": None}, id="windows-none"),
        pytest.param({"study_windows": ["morning"]}, id="windows-list"),
        pytest.param({"daily_study_minutes": True}, id="minutes-bool"),
        pytest.param({"daily_study_minutes": None}, id="minutes-none"),
        pytest.param({"daily_study_minutes": 240.0}, id="minutes-float"),
        pytest.param({"rest_days_before_exam": True}, id="rest-bool"),
        pytest.param({"rest_days_before_exam": "1"}, id="rest-str"),
        pytest.param({"wake_time": "08:00"}, id="wake-str"),
        pytest.param({"sleep_time": "23:00"}, id="sleep-str"),
        pytest.param({"study_start_delay": 3600}, id="delay-int"),
    ],
)
def test_profile_checks_types_before_comparing(overrides: dict[str, Any]) -> None:
    with pytest.raises(PlannerInputError):
        make_profile(**overrides)


def test_exam_date_must_be_a_date_not_a_datetime() -> None:
    with pytest.raises(PlannerInputError):
        Exam(id=uuid4(), exam_date=datetime(2026, 11, 20, 9), difficulty=3)


@pytest.mark.parametrize("difficulty", [2.0, True, None])
def test_exam_difficulty_must_be_an_int(difficulty: Any) -> None:
    with pytest.raises(PlannerInputError):
        Exam(id=uuid4(), exam_date=date(2026, 12, 1), difficulty=difficulty)


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"estimated_minutes": "60"}, id="minutes-str"),
        pytest.param({"estimated_minutes": None}, id="minutes-none"),
        pytest.param({"estimated_minutes": True}, id="minutes-bool"),
        pytest.param({"focus": True}, id="focus-bool"),
        pytest.param({"focus": 2.0}, id="focus-float"),
        pytest.param({"focus": None}, id="focus-none"),
    ],
)
def test_task_checks_int_fields_before_comparing(overrides: dict[str, Any]) -> None:
    exam = make_exam(date(2026, 12, 1))
    with pytest.raises(PlannerInputError):
        make_task(exam, 60, **overrides)


def test_unscheduled_minutes_must_be_an_int() -> None:
    with pytest.raises(PlannerInputError):
        Unscheduled(
            task_id=uuid4(),
            minutes="60",  # type: ignore[arg-type]
            reason=UnscheduledReason.NOT_ENOUGH_TIME,
        )
    with pytest.raises(PlannerInputError):
        Unscheduled(task_id=uuid4(), minutes=True, reason=UnscheduledReason.NOT_ENOUGH_TIME)


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"part_index": True}, id="index-bool"),
        pytest.param({"part_count": True}, id="count-bool"),
        pytest.param({"part_index": 1.0}, id="index-float"),
        pytest.param({"part_count": "1"}, id="count-str"),
    ],
)
def test_planned_block_part_fields_must_be_ints(overrides: dict[str, Any]) -> None:
    fields: dict[str, Any] = {
        "task_id": uuid4(),
        "interval": iv((7,), (8,)),
        "part_index": 1,
        "part_count": 1,
    }
    with pytest.raises(PlannerInputError):
        PlannedBlock(**{**fields, **overrides})


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"minutes": 1.5}, id="minutes-float"),
        pytest.param({"minutes": True}, id="minutes-bool"),
        pytest.param({"daily_minutes": True}, id="daily-bool"),
        pytest.param({"daily_minutes": 1.5}, id="daily-float"),
    ],
)
def test_exam_shortfall_minutes_must_be_ints(overrides: dict[str, Any]) -> None:
    fields: dict[str, Any] = {"exam_id": uuid4(), "minutes": 5, "daily_minutes": None}
    with pytest.raises(PlannerInputError):
        ExamShortfall(**{**fields, **overrides})
    assert ExamShortfall(exam_id=uuid4(), minutes=5, daily_minutes=30).daily_minutes == 30


def test_new_task_kinds_and_reason_exist() -> None:
    assert TaskKind("recall") is TaskKind.RECALL
    assert TaskKind("final_review") is TaskKind.FINAL_REVIEW
    assert UnscheduledReason("optional_no_time") is UnscheduledReason.OPTIONAL_NO_TIME


def test_task_layer_fields_default_and_accept_values() -> None:
    exam = make_exam(date(2026, 12, 1))
    plain = make_task(exam, 60)
    assert (plain.topic_id, plain.topic_weight, plain.gap_days, plain.optional) == (
        None,
        None,
        0,
        False,
    )
    topic = uuid4()
    full = make_task(exam, 60, topic_id=topic, topic_weight=5, gap_days=60, optional=True)
    assert (full.topic_id, full.topic_weight, full.gap_days, full.optional) == (topic, 5, 60, True)
    assert make_task(exam, 60, topic_weight=1, gap_days=0).topic_weight == 1


@pytest.mark.parametrize(
    "overrides",
    [
        pytest.param({"topic_id": str(uuid4())}, id="topic-id-str"),
        pytest.param({"topic_weight": 0}, id="weight-0"),
        pytest.param({"topic_weight": 6}, id="weight-6"),
        pytest.param({"topic_weight": True}, id="weight-bool"),
        pytest.param({"topic_weight": "3"}, id="weight-str"),
        pytest.param({"gap_days": -1}, id="gap-negative"),
        pytest.param({"gap_days": 61}, id="gap-61"),
        pytest.param({"gap_days": True}, id="gap-bool"),
        pytest.param({"gap_days": 1.0}, id="gap-float"),
        pytest.param({"optional": 1}, id="optional-int"),
    ],
)
def test_task_rejects_bad_layer_fields(overrides: dict[str, Any]) -> None:
    exam = make_exam(date(2026, 12, 1))
    with pytest.raises(PlannerInputError):
        make_task(exam, 60, **overrides)


def test_why_codes() -> None:
    assert [code.value for code in WhyCode] == [
        "phase_learn",
        "phase_practice",
        "phase_final",
        "recall_round",
        "simulation_spread",
        "after_simulation",
        "catch_up",
        "optional_layer",
    ]


def test_block_why_accepts_valid_fields() -> None:
    assert BlockWhy(WhyCode.PHASE_LEARN) == BlockWhy(
        code=WhyCode.PHASE_LEARN, round=None, days=None, layer=None
    )
    why = BlockWhy(WhyCode.RECALL_ROUND, round=4, days=0, layer=2)
    assert (why.round, why.days, why.layer) == (4, 0, 2)
    assert BlockWhy(WhyCode.OPTIONAL_LAYER, layer=4).layer == 4


@pytest.mark.parametrize(
    "fields",
    [
        pytest.param({"code": "phase_learn"}, id="code-str"),
        pytest.param({"code": WhyCode.CATCH_UP, "round": 0}, id="round-0"),
        pytest.param({"code": WhyCode.CATCH_UP, "round": 5}, id="round-5"),
        pytest.param({"code": WhyCode.CATCH_UP, "round": True}, id="round-bool"),
        pytest.param({"code": WhyCode.CATCH_UP, "round": 1.0}, id="round-float"),
        pytest.param({"code": WhyCode.CATCH_UP, "days": -1}, id="days-negative"),
        pytest.param({"code": WhyCode.CATCH_UP, "days": True}, id="days-bool"),
        pytest.param({"code": WhyCode.CATCH_UP, "layer": 1}, id="layer-1"),
        pytest.param({"code": WhyCode.CATCH_UP, "layer": 5}, id="layer-5"),
        pytest.param({"code": WhyCode.CATCH_UP, "layer": False}, id="layer-bool"),
    ],
)
def test_block_why_rejects_bad_fields(fields: dict[str, Any]) -> None:
    with pytest.raises(PlannerInputError):
        BlockWhy(**fields)


def test_block_why_is_frozen() -> None:
    why = BlockWhy(WhyCode.CATCH_UP)
    with pytest.raises(AttributeError):
        why.round = 2  # type: ignore[misc]


def test_day_item_and_planned_block_take_a_why() -> None:
    task_id = uuid4()
    why = BlockWhy(WhyCode.PHASE_FINAL)
    assert DayItem(task_id=task_id, minutes=30).why is None
    assert DayItem(task_id=task_id, minutes=30, why=why).why is why
    block: dict[str, Any] = {
        "task_id": task_id,
        "interval": iv((7,), (8,)),
        "part_index": 1,
        "part_count": 1,
    }
    assert PlannedBlock(**block).why is None
    assert PlannedBlock(**block, why=why).why is why
    with pytest.raises(PlannerInputError):
        PlannedBlock(**block, why="phase_final")  # type: ignore[arg-type]
    with pytest.raises(PlannerInputError):
        DayItem(task_id=task_id, minutes=30, why="phase_final")  # type: ignore[arg-type]
