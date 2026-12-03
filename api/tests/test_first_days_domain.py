"""The draft of the first study days (S59 Task 9): pure functions, no database.

The draft is planned by the same planner (replan) from the tasks that already closed in
the analysis stream, without the study rounds; its blocks are pinned into the final
replan as candidate blocks, which the planner keeps while they stay valid.
"""

import datetime as dt
import json
from collections.abc import Sequence
from itertools import pairwise
from typing import Any
from uuid import UUID, uuid4, uuid5

import pytest
from hypothesis import event, given, settings
from hypothesis import strategies as st

from app.ai.schema import TaskOut
from app.domain import first_days
from app.domain.first_days import (
    MAX_PREVIEW_BLOCKS,
    PREVIEW_DAYS,
    PREVIEW_MIN_DAYS_TO_EXAM,
    PREVIEW_READY_PERCENT,
    Pin,
    PreviewBlock,
    drop_dangling,
    first_study_days,
    pin_blocks,
    pins_for,
    preview_allowed,
    preview_blocks,
    preview_json,
    preview_task_id,
    preview_tasks,
    ready_minutes,
    release_pins,
)
from app.domain.planner import (
    BlockStatus,
    BlockWhy,
    Exam,
    Interval,
    PlannedBlock,
    PlanResult,
    Profile,
    Task,
    TaskKind,
    TaskStatus,
    WhyCode,
    exam_budgets,
    exam_study_dates,
    replan,
    study_date,
)
from app.domain.rounds import RoundSource, RoundTopic, round_tasks, study_rounds
from app.domain.time import local_day_bounds
from app.services.plan_writes import why_json
from tests.planner.factories import JLM, NOW, make_exam, make_profile, make_task
from tests.planner.strategies import PROPERTY_SETTINGS, plan_inputs

JOB = UUID("00000000-0000-4000-8000-000000000001")
ONE_DAY = dt.timedelta(days=1)


def out(
    key: str,
    *,
    minutes: int = 60,
    kind: str = "learn",
    topic: str | None = "T1",
    depends: str | None = None,
    title: str | None = None,
    focus: int = 5,
    reason: str = "",
) -> TaskOut:
    return TaskOut.model_validate(
        {
            "key": key,
            "title": title if title is not None else f"Task {key}",
            "kind": kind,
            "topic_key": topic,
            "minutes": minutes,
            "focus": focus,
            "depends_on": depends,
            "material_key": None,
            "reason": reason,
        }
    )


def keys_of(tasks: Sequence[Task], exam: Exam) -> list[str]:
    """The answer keys of preview tasks (K1..K99), from their deterministic ids."""
    by_id = {preview_task_id(JOB, exam.id, f"K{n}"): f"K{n}" for n in range(1, 100)}
    return [by_id[task.id] for task in tasks]


# --- first_study_days -------------------------------------------------------------


def test_the_first_days_skip_a_rest_day() -> None:
    today = NOW.astimezone(JLM).date()
    tomorrow_start, tomorrow_end = local_day_bounds(today + ONE_DAY, JLM)
    profile = make_profile(busy=(Interval(tomorrow_start, tomorrow_end),))
    exam = make_exam(today + 10 * ONE_DAY)

    assert first_study_days(profile, [exam], NOW) == (today, today + 2 * ONE_DAY)


def test_the_first_days_are_the_union_of_the_exams_days() -> None:
    today = NOW.astimezone(JLM).date()
    profile = make_profile()
    soon, later = make_exam(today + 3 * ONE_DAY), make_exam(today + 20 * ONE_DAY)
    dates = exam_study_dates(profile, [soon, later], NOW)
    union = tuple(sorted(set(dates[soon.id]) | set(dates[later.id])))

    assert first_study_days(profile, [soon, later], NOW, count=len(union) + 5) == union
    assert first_study_days(profile, [soon, later], NOW) == union[:PREVIEW_DAYS]


def test_one_first_day() -> None:
    today = NOW.astimezone(JLM).date()
    exam = make_exam(today + 10 * ONE_DAY)

    assert first_study_days(make_profile(), [exam], NOW, count=1) == (today,)


def test_no_exams_no_first_days() -> None:
    assert first_study_days(make_profile(), [], NOW) == ()


# --- preview_allowed --------------------------------------------------------------


def test_no_draft_when_the_exam_is_in_seven_days() -> None:
    assert PREVIEW_MIN_DAYS_TO_EXAM == 8
    today = NOW.astimezone(JLM).date()

    assert not preview_allowed(make_profile(), [make_exam(today + 7 * ONE_DAY)], NOW)
    assert not preview_allowed(make_profile(), [make_exam(today)], NOW)


def test_a_draft_when_the_exam_is_in_eight_days() -> None:
    today = NOW.astimezone(JLM).date()

    assert preview_allowed(make_profile(), [make_exam(today + 8 * ONE_DAY)], NOW)


def test_the_nearest_exam_decides() -> None:
    today = NOW.astimezone(JLM).date()
    far = make_exam(today + 30 * ONE_DAY)

    assert preview_allowed(make_profile(), [far, make_exam(today + 9 * ONE_DAY)], NOW)
    assert not preview_allowed(make_profile(), [far, make_exam(today + 5 * ONE_DAY)], NOW)


def test_no_exams_no_draft() -> None:
    assert not preview_allowed(make_profile(), [], NOW)


def test_the_days_are_counted_in_the_profiles_time_zone() -> None:
    # 22:30 UTC on 1.11 is 00:30 on 2.11 in Jerusalem: the exam on 9.11 is 7 days away
    # there, though 8 by the UTC date.
    now = dt.datetime(2026, 11, 1, 22, 30, tzinfo=dt.UTC)
    exam = make_exam(dt.date(2026, 11, 9))

    assert not preview_allowed(make_profile(), [exam], now)
    # A minute before midnight in Jerusalem (21:59 UTC) it is still 1.11: 8 days.
    assert preview_allowed(make_profile(), [exam], now - dt.timedelta(minutes=31))


# --- ready_minutes ----------------------------------------------------------------


def test_ready_minutes_is_a_share_of_the_analysis_budget() -> None:
    assert PREVIEW_READY_PERCENT == 75
    # 80% of 3000 is 2400; three quarters of it.
    assert ready_minutes(3000, 6000) == 1800


def test_ready_minutes_is_capped_by_the_analysis_ceiling() -> None:
    assert ready_minutes(3000, 1000) == 750


def test_ready_minutes_at_100_percent_is_the_whole_analysis_budget() -> None:
    assert ready_minutes(3000, 6000, percent=100) == 2400


def test_ready_minutes_rounds_up() -> None:
    # 80% of 101 is 81 (101 - 20); three quarters of 81 is 60.75.
    assert ready_minutes(101, 6000) == 61


def test_ready_minutes_of_no_budget_is_zero() -> None:
    assert ready_minutes(0, 6000) == 0


# --- preview_tasks and drop_dangling ----------------------------------------------


def test_preview_tasks_map_the_fields_load_board_maps() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [
        out("K1", minutes=90, focus=7),
        out("K2", kind="practice", depends="K1", topic="T2"),
        out("K3", kind="review", topic=None),
    ]

    tasks = preview_tasks(JOB, exam, answer, {"T1": 3, "T2": 5})

    k1, k2, k3 = (preview_task_id(JOB, exam.id, key) for key in ("K1", "K2", "K3"))
    assert tasks == (
        Task(
            id=k1,
            exam_id=exam.id,
            kind=TaskKind.LEARN,
            estimated_minutes=90,
            focus=7,
            depends_on=None,
            status=TaskStatus.TODO,
            bite_minutes=None,
            topic_id=preview_task_id(JOB, exam.id, "T1"),
            topic_weight=3,
            gap_days=0,
            optional=False,
        ),
        Task(
            id=k2,
            exam_id=exam.id,
            kind=TaskKind.PRACTICE,
            estimated_minutes=60,
            focus=5,
            depends_on=k1,
            topic_id=preview_task_id(JOB, exam.id, "T2"),
            topic_weight=5,
        ),
        Task(
            id=k3,
            exam_id=exam.id,
            kind=TaskKind.REVIEW,
            estimated_minutes=60,
            focus=5,
            topic_id=None,
            topic_weight=None,
        ),
    )


def test_preview_tasks_keep_the_answers_order() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K3"), out("K1"), out("K7"), out("K2")]

    assert keys_of(preview_tasks(JOB, exam, answer, {"T1": 2}), exam) == ["K3", "K1", "K7", "K2"]


def test_a_dependency_outside_the_prefix_drops_the_task_and_its_dependents() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1"), out("K2", depends="K9"), out("K3", depends="K2"), out("K4")]

    assert keys_of(preview_tasks(JOB, exam, answer, {"T1": 2}), exam) == ["K1", "K4"]


def test_a_topic_not_closed_yet_drops_the_task_and_its_dependents() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1", topic="T9"), out("K2", depends="K1"), out("K3")]

    assert keys_of(preview_tasks(JOB, exam, answer, {"T1": 2}), exam) == ["K3"]


def test_a_repeated_key_is_dropped_and_the_first_stays() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1", minutes=30), out("K1", minutes=90), out("K2", depends="K1")]

    tasks = preview_tasks(JOB, exam, answer, {"T1": 2})

    assert keys_of(tasks, exam) == ["K1", "K2"]
    assert tasks[0].estimated_minutes == 30


def test_a_repeated_key_whose_first_was_dropped_stays_dropped() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1", topic="T9"), out("K1"), out("K2", depends="K1")]

    assert preview_tasks(JOB, exam, answer, {"T1": 2}) == ()


def test_a_self_dependency_drops_the_task_and_its_dependents() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1"), out("K2", depends="K2"), out("K3", depends="K2")]

    assert keys_of(preview_tasks(JOB, exam, answer, {"T1": 2}), exam) == ["K1"]


def test_a_forward_dependency_drops_the_task_and_its_dependents() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1", depends="K3"), out("K2", depends="K1"), out("K3")]

    assert keys_of(preview_tasks(JOB, exam, answer, {"T1": 2}), exam) == ["K3"]


def test_a_dependency_cycle_drops_its_tasks_and_their_dependents() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1", depends="K2"), out("K2", depends="K1"), out("K3", depends="K2"), out("K4")]

    assert keys_of(preview_tasks(JOB, exam, answer, {"T1": 2}), exam) == ["K4"]


def test_preview_ids_are_stable_and_belong_to_the_job_and_exam() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    answer = [out("K1"), out("K2", depends="K1")]

    first = preview_tasks(JOB, exam, answer, {"T1": 2})
    again = preview_tasks(JOB, exam, answer, {"T1": 2})
    other_job = preview_tasks(uuid4(), exam, answer, {"T1": 2})

    assert first == again
    assert {t.id for t in first}.isdisjoint({t.id for t in other_job})
    assert preview_task_id(JOB, exam.id, "K1") != preview_task_id(JOB, uuid4(), "K1")
    assert preview_task_id(JOB, exam.id, "K1") != preview_task_id(JOB, exam.id, "T1")


def test_drop_dangling_drops_a_chain_whose_head_is_missing() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    head = make_task(exam, 60)
    second = make_task(exam, 60, depends_on=head.id)
    third = make_task(exam, 60, depends_on=second.id)
    other = make_task(exam, 60)

    assert drop_dangling([second, third, other]) == (other,)


def test_drop_dangling_keeps_dependencies_on_earlier_tasks() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    first = make_task(exam, 60)
    second = make_task(exam, 60, depends_on=first.id)
    third = make_task(exam, 60, depends_on=first.id)

    assert drop_dangling([first, second, third]) == (first, second, third)


def test_drop_dangling_drops_a_forward_dependency_and_its_dependents() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    later = make_task(exam, 60)
    early = make_task(exam, 60, depends_on=later.id)
    after_early = make_task(exam, 60, depends_on=early.id)

    assert drop_dangling([early, after_early, later]) == (later,)


def test_drop_dangling_drops_a_cycle_and_its_dependents() -> None:
    exam = make_exam(NOW.date() + 20 * ONE_DAY)
    a_id, b_id = uuid4(), uuid4()
    a = make_task(exam, 60, id=a_id, depends_on=b_id)
    b = make_task(exam, 60, id=b_id, depends_on=a_id)
    c = make_task(exam, 60, depends_on=b_id)
    free = make_task(exam, 60)

    assert drop_dangling([a, b, c, free]) == (free,)


# --- preview_blocks ---------------------------------------------------------------


def _board(
    days_to_exam: int = 30, count: int = 10
) -> tuple[Profile, Exam, list[TaskOut], dict[str, int]]:
    profile = make_profile(rest_days_before_exam=0)
    exam = make_exam(NOW.astimezone(JLM).date() + days_to_exam * ONE_DAY)
    answer = [out(f"K{n}", minutes=90, topic=f"T{(n - 1) // 3 + 1}") for n in range(1, count + 1)]
    weights = {f"T{n}": 3 for n in range(1, count // 3 + 2)}
    return profile, exam, answer, weights


def test_preview_blocks_are_new_blocks_of_the_first_days_sorted_with_a_why() -> None:
    profile, exam, answer, weights = _board()
    tasks = preview_tasks(JOB, exam, answer, weights)
    days = first_study_days(profile, [exam], NOW)
    left_out = tasks[0].id
    preview_ids = {task.id for task in tasks} - {left_out}

    blocks = preview_blocks(profile, [exam], tasks, (), NOW, days, preview_ids)

    assert blocks
    assert all(block.block_id is None for block in blocks)
    assert all(study_date(profile, block.interval.start) in days for block in blocks)
    assert [b.interval.start for b in blocks] == sorted(b.interval.start for b in blocks)
    assert all(block.why is not None for block in blocks)
    assert all(block.task_id in preview_ids for block in blocks)
    # The left-out task would be placed in the first days: it is the first of the list.
    full = preview_blocks(profile, [exam], tasks, (), NOW, days, {task.id for task in tasks})
    assert left_out in {block.task_id for block in full}


def test_preview_blocks_skip_existing_blocks_and_later_days() -> None:
    profile, exam, answer, weights = _board()
    tasks = preview_tasks(JOB, exam, answer, weights)
    days = first_study_days(profile, [exam], NOW, count=1)
    ids = {task.id for task in tasks}

    blocks = preview_blocks(profile, [exam], tasks, (), NOW, days, ids)

    assert blocks
    assert all(study_date(profile, block.interval.start) == days[0] for block in blocks)


def test_preview_blocks_stop_at_the_maximum(monkeypatch: pytest.MonkeyPatch) -> None:
    assert MAX_PREVIEW_BLOCKS == 40
    profile, exam, answer, weights = _board(days_to_exam=5, count=30)
    tasks = preview_tasks(JOB, exam, answer, weights)
    days = first_study_days(profile, [exam], NOW)
    ids = {task.id for task in tasks}
    every = preview_blocks(profile, [exam], tasks, (), NOW, days, ids)
    assert len(every) > 2
    monkeypatch.setattr(first_days, "MAX_PREVIEW_BLOCKS", 2)

    assert preview_blocks(profile, [exam], tasks, (), NOW, days, ids) == every[:2]


# --- preview_json -----------------------------------------------------------------

EXAM_ID = UUID("00000000-0000-4000-8000-0000000000e1")
WRITTEN = dt.datetime(2026, 11, 1, 5, 0, 30, tzinfo=dt.UTC)
SLOT = Interval(WRITTEN.replace(second=0), WRITTEN.replace(second=0) + dt.timedelta(hours=1))
DAY_1, DAY_2 = dt.date(2026, 11, 1), dt.date(2026, 11, 2)


def _preview_block(
    key: str,
    hour: int,
    why: BlockWhy | None,
    *,
    title: str = "Limits",
    part: tuple[int, int] = (1, 1),
) -> PreviewBlock:
    start = dt.datetime(2026, 11, 1, hour, 0, tzinfo=dt.UTC)
    return PreviewBlock(
        exam_id=EXAM_ID,
        key=key,
        task=out(key, title=title),
        interval=Interval(start, start + dt.timedelta(minutes=60)),
        part_index=part[0],
        part_count=part[1],
        why=why,
    )


def test_preview_json_has_the_shape_of_the_global_constraints() -> None:
    blocks = [
        _preview_block("K1", 7, BlockWhy(WhyCode.PHASE_LEARN), part=(1, 2)),
        _preview_block("K2", 9, BlockWhy(WhyCode.RECALL_ROUND, round=2, days=3), title="גבולות"),
        _preview_block("K3", 11, None),
    ]

    data = preview_json(WRITTEN, [DAY_1, DAY_2], blocks, 28_000)

    assert data == {
        "v": 1,
        "written_at": "2026-11-01T05:00:30+00:00",
        "days": ["2026-11-01", "2026-11-02"],
        "blocks": [
            {
                "exam_id": str(EXAM_ID),
                "key": "K1",
                "title": "Limits",
                "kind": "learn",
                "starts_at": "2026-11-01T07:00:00+00:00",
                "ends_at": "2026-11-01T08:00:00+00:00",
                "part_index": 1,
                "part_count": 2,
                "why": {"code": "phase_learn"},
            },
            {
                "exam_id": str(EXAM_ID),
                "key": "K2",
                "title": "גבולות",
                "kind": "learn",
                "starts_at": "2026-11-01T09:00:00+00:00",
                "ends_at": "2026-11-01T10:00:00+00:00",
                "part_index": 1,
                "part_count": 1,
                "why": {"code": "recall_round", "round": 2, "days": 3},
            },
            {
                "exam_id": str(EXAM_ID),
                "key": "K3",
                "title": "Limits",
                "kind": "learn",
                "starts_at": "2026-11-01T11:00:00+00:00",
                "ends_at": "2026-11-01T12:00:00+00:00",
                "part_index": 1,
                "part_count": 1,
                "why": None,
            },
        ],
    }
    # Round-trips through JSON as is.
    assert json.loads(json.dumps(data)) == data


@pytest.mark.parametrize(
    "why",
    [
        None,
        BlockWhy(WhyCode.PHASE_LEARN),
        BlockWhy(WhyCode.RECALL_ROUND, round=1, days=2),
        BlockWhy(WhyCode.OPTIONAL_LAYER, layer=3),
        BlockWhy(WhyCode.CATCH_UP, round=4, days=0, layer=2),
    ],
)
def test_preview_json_writes_why_as_why_json_does(why: BlockWhy | None) -> None:
    data = preview_json(WRITTEN, [DAY_1], [_preview_block("K1", 7, why)], 28_000)

    stored = why_json(why)
    assert data["blocks"][0]["why"] == (None if stored is None else stored.obj)


def _size(data: dict[str, Any]) -> int:
    return len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())


def test_preview_json_is_cut_from_the_end_to_fit() -> None:
    blocks = [_preview_block(f"K{n}", 6 + n, BlockWhy(WhyCode.PHASE_LEARN)) for n in range(1, 6)]
    whole = preview_json(WRITTEN, [DAY_1], blocks, 28_000)
    two = preview_json(WRITTEN, [DAY_1], blocks[:2], 28_000)

    cut = preview_json(WRITTEN, [DAY_1], blocks, _size(two))

    assert _size(whole) > _size(two)
    assert cut == two
    assert preview_json(WRITTEN, [DAY_1], blocks, _size(two) - 1)["blocks"] == two["blocks"][:1]
    assert preview_json(WRITTEN, [DAY_1], blocks, 10)["blocks"] == []


# --- pins_for, pin_blocks, release_pins -------------------------------------------

FINAL_ID = UUID("00000000-0000-4000-8000-0000000000f1")


def test_a_matching_final_task_pins_the_block() -> None:
    why = BlockWhy(WhyCode.PHASE_LEARN)
    block = _preview_block("K1", 7, why)
    final = {(EXAM_ID, "K1"): (FINAL_ID, out("K1", title="Limits", reason="another reason"))}

    pins = pins_for([block], final, WRITTEN)

    start = block.interval.start
    assert pins == (
        Pin(
            block_id=uuid5(first_days.PREVIEW_NAMESPACE, f"pin:{FINAL_ID}:{start.isoformat()}"),
            task_id=FINAL_ID,
            interval=block.interval,
            why=why,
        ),
    )


@pytest.mark.parametrize(
    "changed",
    [
        {"title": "Limits, again"},
        {"kind": "practice"},
        {"minutes": 61},
        {"focus": 6},
        {"topic": "T2"},
        {"depends": "K9"},
    ],
)
def test_a_changed_final_task_pins_nothing(changed: dict[str, Any]) -> None:
    block = _preview_block("K1", 7, None)
    final = {(EXAM_ID, "K1"): (FINAL_ID, out("K1", **{"title": "Limits", **changed}))}

    assert pins_for([block], final, WRITTEN) == ()


def test_a_dropped_final_task_pins_nothing() -> None:
    block = _preview_block("K1", 7, None)

    assert pins_for([block], {(EXAM_ID, "K2"): (FINAL_ID, out("K1"))}, WRITTEN) == ()
    assert pins_for([block], {(uuid4(), "K1"): (FINAL_ID, out("K1"))}, WRITTEN) == ()


def test_a_block_that_already_started_pins_nothing() -> None:
    block = _preview_block("K1", 7, None)
    final = {(EXAM_ID, "K1"): (FINAL_ID, out("K1", title="Limits"))}
    start = block.interval.start

    assert pins_for([block], final, start + dt.timedelta(seconds=1)) == ()
    assert len(pins_for([block], final, start)) == 1
    assert len(pins_for([block], final, start - dt.timedelta(seconds=59))) == 1


def test_pin_blocks_are_planned_candidates() -> None:
    interval = SLOT
    pin = Pin(block_id=uuid4(), task_id=FINAL_ID, interval=interval, why=None)

    [block] = pin_blocks([pin])

    assert block.id == pin.block_id
    assert block.task_id == FINAL_ID
    assert block.interval == interval
    assert block.status is BlockStatus.PLANNED
    assert block.pinned is False


def test_release_pins_makes_kept_pins_new_blocks_with_their_why() -> None:
    why = BlockWhy(WhyCode.PHASE_LEARN)
    interval = SLOT
    kept = Pin(block_id=uuid4(), task_id=FINAL_ID, interval=interval, why=why)
    moved = Pin(block_id=uuid4(), task_id=uuid4(), interval=interval, why=None)
    stored, other_removed = uuid4(), uuid4()
    later = Interval(SLOT.start + dt.timedelta(hours=2), SLOT.start + dt.timedelta(hours=3))
    result = PlanResult(
        blocks=(
            PlannedBlock(
                task_id=FINAL_ID,
                interval=interval,
                part_index=1,
                part_count=1,
                block_id=kept.block_id,
            ),
            PlannedBlock(
                task_id=FINAL_ID,
                interval=later,
                part_index=1,
                part_count=1,
                block_id=stored,
                why=BlockWhy(WhyCode.CATCH_UP),
            ),
            PlannedBlock(task_id=moved.task_id, interval=later, part_index=1, part_count=1),
        ),
        removed=(moved.block_id, other_removed),
        unscheduled=(),
        warnings=(),
        shortfalls=(),
    )

    released = release_pins(result, [kept, moved])

    assert released.blocks == (
        PlannedBlock(task_id=FINAL_ID, interval=interval, part_index=1, part_count=1, why=why),
        result.blocks[1],
        result.blocks[2],
    )
    assert released.removed == (other_removed,)
    assert released.unscheduled is result.unscheduled
    assert released.fallback is result.fallback


# --- the pins hold against the final board with its rounds -------------------------


def _full_answer() -> tuple[list[TaskOut], dict[str, int]]:
    """Eight topics of learn, learn, practice and review, then two simulations."""
    answer: list[TaskOut] = []
    weights: dict[str, int] = {}
    for topic in range(1, 9):
        weights[f"T{topic}"] = topic % 5 + 1
        base = len(answer)
        answer += [
            out(f"K{base + 1}", minutes=180, topic=f"T{topic}"),
            out(f"K{base + 2}", minutes=150, topic=f"T{topic}", depends=f"K{base + 1}"),
            out(
                f"K{base + 3}",
                minutes=180,
                kind="practice",
                topic=f"T{topic}",
                depends=f"K{base + 2}",
            ),
            out(f"K{base + 4}", minutes=90, kind="review", topic=f"T{topic}"),
        ]
    base = len(answer)
    answer += [
        out(f"K{base + 1}", minutes=180, kind="simulation", topic=None),
        out(
            f"K{base + 2}", minutes=60, kind="simulation_review", topic=None, depends=f"K{base + 1}"
        ),
        out(f"K{base + 3}", minutes=180, kind="simulation", topic=None),
    ]
    return answer, weights


def _final_rounds(
    profile: Profile,
    exam: Exam,
    final: Sequence[Task],
    topic_ids: dict[str, UUID],
    weights: dict[str, int],
) -> tuple[Task, ...]:
    """The rounds as eval/bank/boards.py::_rounds builds them (and insert_rounds)."""
    used = {task.topic_id for task in final if task.topic_id is not None}
    topics = [
        RoundTopic(id=topic_ids[key], weight=weight, position=i)
        for i, (key, weight) in enumerate(weights.items())
        if topic_ids[key] in used
    ]
    sources = [
        RoundSource(id=t.id, kind=t.kind, topic_id=t.topic_id, position=i)
        for i, t in enumerate(final)
    ]
    budget = exam_budgets(profile, [exam], NOW)[exam.id]
    window = exam_study_dates(profile, [exam], NOW)[exam.id]
    minutes = max(0, budget - sum(t.estimated_minutes for t in final))
    made = study_rounds(topics, sources, window, minutes)
    return round_tasks(exam, topics, made, lambda _key: uuid4())


def test_the_pins_hold_against_the_final_board_with_its_rounds() -> None:
    profile = make_profile(rest_days_before_exam=0)
    exam = make_exam(NOW.astimezone(JLM).date() + 32 * ONE_DAY)
    answer, weights = _full_answer()

    # The draft: the first half of the answer by minutes, in order.
    half = sum(task.minutes for task in answer) // 2
    prefix: list[TaskOut] = []
    for task in answer:
        if sum(t.minutes for t in prefix) >= half:
            break
        prefix.append(task)
    draft_tasks = preview_tasks(JOB, exam, prefix, weights)
    days = first_study_days(profile, [exam], NOW)
    draft_ids = {task.id for task in draft_tasks}
    planned = preview_blocks(profile, [exam], draft_tasks, (), NOW, days, draft_ids)
    by_id = {preview_task_id(JOB, exam.id, t.key): t for t in prefix}
    preview = [
        PreviewBlock(
            exam_id=exam.id,
            key=by_id[block.task_id].key,
            task=by_id[block.task_id],
            interval=block.interval,
            part_index=block.part_index,
            part_count=block.part_count,
            why=block.why,
        )
        for block in planned
    ]
    assert preview

    # The final board: every task under the ids the database gives, and the rounds.
    final_ids = {task.key: uuid4() for task in answer}
    topic_ids = {key: uuid4() for key in weights}
    final = [
        Task(
            id=final_ids[t.key],
            exam_id=exam.id,
            kind=TaskKind(t.kind),
            estimated_minutes=t.minutes,
            focus=t.focus,
            depends_on=None if t.depends_on is None else final_ids[t.depends_on],
            topic_id=None if t.topic_key is None else topic_ids[t.topic_key],
            topic_weight=None if t.topic_key is None else weights[t.topic_key],
        )
        for t in answer
    ]
    rounds = _final_rounds(profile, exam, final, topic_ids, weights)
    assert any(r.kind is TaskKind.RECALL for r in rounds)
    assert any(r.kind is TaskKind.FINAL_REVIEW for r in rounds)

    pins = pins_for(preview, {(exam.id, t.key): (final_ids[t.key], t) for t in answer}, NOW)
    assert len(pins) == len(preview)
    result = release_pins(replan(profile, [exam], [*final, *rounds], pin_blocks(pins), NOW), pins)

    placed = {(b.task_id, b.interval): b for b in result.blocks}
    for pin in pins:
        block = placed[(pin.task_id, pin.interval)]
        assert block.block_id is None
        assert block.why == pin.why
    assert not result.removed
    round_ids = {r.id for r in rounds}
    assert not [
        b
        for b in result.blocks
        if b.task_id in round_ids and study_date(profile, b.interval.start) in days
    ]


@settings(PROPERTY_SETTINGS, max_examples=50)
@given(inputs=plan_inputs(), share=st.integers(0, 100))
def test_released_pins_leave_no_pin_id_and_no_overlap(inputs: Any, share: int) -> None:
    # The existing blocks of the strategy are busy time that may overlap each other; a
    # first plan has none, so only the draft's pins come in.
    profile, exams, tasks, _existing, now = inputs
    prefix = drop_dangling(tasks[: len(tasks) * share // 100])
    days = first_study_days(profile, exams, now)
    preview = preview_blocks(profile, exams, prefix, (), now, days, {t.id for t in prefix})
    # pins_for compares the draft's TaskOut with the final one: the same placeholder
    # stands for both, since every task of the strategy comes back unchanged.
    keys = {task.id: f"K{index + 1}" for index, task in enumerate(tasks)}
    exam_of = {task.id: task.exam_id for task in tasks}
    answer = {task.id: out(keys[task.id]) for task in tasks}
    draft = [
        PreviewBlock(
            exam_id=exam_of[b.task_id],
            key=keys[b.task_id],
            task=answer[b.task_id],
            interval=b.interval,
            part_index=b.part_index,
            part_count=b.part_count,
            why=b.why,
        )
        for b in preview
    ]
    final = {(task.exam_id, keys[task.id]): (task.id, answer[task.id]) for task in tasks}
    pins = pins_for(draft, final, now)
    assert len(pins) == len(draft)
    event("with pins" if pins else "without pins")

    result = release_pins(replan(profile, exams, tasks, pin_blocks(pins), now), pins)

    pin_ids = {pin.block_id for pin in pins}
    assert not [b for b in result.blocks if b.block_id in pin_ids]
    assert not pin_ids & set(result.removed)
    ordered = sorted(result.blocks, key=lambda b: b.interval.start)
    for earlier, later in pairwise(ordered):
        assert earlier.interval.end <= later.interval.start
