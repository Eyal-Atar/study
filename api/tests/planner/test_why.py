"""Why each block is where it is (S47 Task 10): every block the planner places gets a
BlockWhy, a code and the numbers it speaks of; a block that stays comes back with None.

The rule, the first that applies: catch_up for a task with a history block that was not
done; optional_layer for the optional layer (layer 3 for a recall, else 2);
simulation_spread and after_simulation; recall_round for a recall (its round and the
days since its direct prerequisite); and the phase of the task's kind, None for custom.
"""

from collections.abc import Sequence
from datetime import UTC, date, datetime
from uuid import UUID

from hypothesis import given

from app.domain.planner import (
    BlockRole,
    BlockStatus,
    BlockWhy,
    Exam,
    PlannedBlock,
    PlanResult,
    Task,
    TaskKind,
    TaskStatus,
    WhyCode,
    block_role,
    free_time,
    place_task,
    plan,
    replan,
    start_minute,
    study_date,
)
from app.domain.planner.dependencies import optional_layer
from tests.planner.factories import (
    NOW,
    as_existing,
    make_block,
    make_exam,
    make_profile,
    make_task,
)
from tests.planner.strategies import PROPERTY_SETTINGS, PlanInputs, plan_inputs
from tests.planner.test_phases import _worked_example
from tests.planner.test_plan import _wide


def Z(d: int, h: int, mi: int = 0) -> datetime:
    return datetime(2026, 11, d, h, mi, tzinfo=UTC)


def nov(day: int) -> date:
    return date(2026, 11, day)


def _whys(result: PlanResult, task: Task) -> list[BlockWhy | None]:
    return [block.why for block in result.blocks if block.task_id == task.id]


def _new(result: PlanResult, task: Task) -> list[PlannedBlock]:
    return [b for b in result.blocks if b.task_id == task.id and b.block_id is None]


# 1. The worked example of chapter 4.


def test_the_worked_example() -> None:
    profile, exam, tasks, now = _worked_example()
    result = plan(profile, [exam], list(tasks.values()), [], now)
    assert result.unscheduled == ()
    why = {name: _whys(result, task) for name, task in tasks.items()}
    phase_learn = BlockWhy(code=WhyCode.PHASE_LEARN)
    for name in ("rev", "L1", "L2", "L3"):
        assert why[name] == [phase_learn], name
    for name in ("P1a", "P1b", "P2", "P3"):
        assert why[name] == [BlockWhy(code=WhyCode.PHASE_PRACTICE)], name
    for name in ("F1", "F2", "F3"):
        assert why[name] == [BlockWhy(code=WhyCode.PHASE_FINAL)], name
    assert why["S1"] == [BlockWhy(code=WhyCode.SIMULATION_SPREAD)]
    assert why["SR1"] == [BlockWhy(code=WhyCode.AFTER_SIMULATION)]
    # L1 on December 7, R11 on December 9 (chapter 4).
    assert why["R11"] == [BlockWhy(code=WhyCode.RECALL_ROUND, round=1, days=2)]
    # Every recall counts the days since its own learn.
    for name, learn in (("R12", "L2"), ("R13", "L3")):
        (recall_block,) = [b for b in result.blocks if b.task_id == tasks[name].id]
        (learn_block,) = [b for b in result.blocks if b.task_id == tasks[learn].id]
        days = (
            study_date(profile, recall_block.interval.start)
            - study_date(profile, learn_block.interval.start)
        ).days
        assert why[name] == [BlockWhy(code=WhyCode.RECALL_ROUND, round=1, days=days)], name


# 2. A second round.


def _rounds(*, third_optional: bool = False) -> tuple[Exam, list[Task], Task, Task, Task, Task]:
    """A learn and a chain of three recalls (gaps 2, 5 and 12), on an exam November 30."""
    exam = make_exam(nov(30))
    learn = make_task(exam, 60, topic_weight=3)
    first = make_task(
        exam, 20, TaskKind.RECALL, topic_weight=3, depends_on=learn.id, gap_days=2, focus=6
    )
    second = make_task(
        exam, 20, TaskKind.RECALL, topic_weight=3, depends_on=first.id, gap_days=5, focus=6
    )
    third = make_task(
        exam,
        20,
        TaskKind.RECALL,
        topic_weight=3,
        depends_on=second.id,
        gap_days=12,
        focus=6,
        optional=third_optional,
    )
    return exam, [learn, first, second, third], learn, first, second, third


def _day_of(result: PlanResult, task: Task) -> date:
    (block,) = [b for b in result.blocks if b.task_id == task.id]
    return study_date(make_profile(), block.interval.start)


def test_a_second_round_counts_the_days_since_the_first() -> None:
    exam, tasks, learn, first, second, third = _rounds()
    result = plan(make_profile(), [exam], tasks, [], NOW)
    assert result.unscheduled == ()
    gap_1 = (_day_of(result, first) - _day_of(result, learn)).days
    gap_2 = (_day_of(result, second) - _day_of(result, first)).days
    gap_3 = (_day_of(result, third) - _day_of(result, second)).days
    assert (gap_1 >= 2, gap_2 >= 5, gap_3 >= 12) == (True, True, True)
    assert _whys(result, first) == [BlockWhy(code=WhyCode.RECALL_ROUND, round=1, days=gap_1)]
    assert _whys(result, second) == [BlockWhy(code=WhyCode.RECALL_ROUND, round=2, days=gap_2)]
    assert _whys(result, third) == [BlockWhy(code=WhyCode.RECALL_ROUND, round=3, days=gap_3)]


def test_a_round_counts_recalls_of_any_status_in_its_chain() -> None:
    """The first round is done: the second is still round 2, and with no block of the
    first and no gap to wait past, it has no days."""
    exam, _, learn, first, second, _ = _rounds()
    done_first = Task(
        id=first.id,
        exam_id=first.exam_id,
        kind=first.kind,
        estimated_minutes=first.estimated_minutes,
        depends_on=first.depends_on,
        status=TaskStatus.DONE,
    )
    second_now = Task(
        id=second.id,
        exam_id=second.exam_id,
        kind=second.kind,
        estimated_minutes=second.estimated_minutes,
        depends_on=second.depends_on,
    )
    result = plan(make_profile(), [exam], [learn, done_first, second_now], [], NOW)
    assert _whys(result, second_now) == [BlockWhy(code=WhyCode.RECALL_ROUND, round=2, days=None)]


# 3. The optional layer.


def test_the_optional_layer() -> None:
    exam = make_exam(nov(30))
    learn = make_task(exam, 60)
    recall = make_task(exam, 20, TaskKind.RECALL, depends_on=learn.id, optional=True)
    practice = make_task(exam, 60, TaskKind.PRACTICE, depends_on=learn.id, optional=True)
    result = plan(make_profile(), [exam], [learn, recall, practice], [], NOW)
    assert result.unscheduled == ()
    assert _whys(result, recall) == [BlockWhy(code=WhyCode.OPTIONAL_LAYER, layer=3)]
    assert _whys(result, practice) == [BlockWhy(code=WhyCode.OPTIONAL_LAYER, layer=2)]
    assert _whys(result, learn) == [BlockWhy(code=WhyCode.PHASE_LEARN)]


def test_an_optional_task_a_core_task_waits_for_is_core() -> None:
    exam = make_exam(nov(30))
    extra = make_task(exam, 60, TaskKind.PRACTICE, optional=True)
    core = make_task(exam, 60, TaskKind.PRACTICE, depends_on=extra.id)
    result = plan(make_profile(), [exam], [extra, core], [], NOW)
    assert _whys(result, extra) == [BlockWhy(code=WhyCode.PHASE_PRACTICE)]


# 4. A replan after a missed day.


def test_a_replan_after_a_missed_day() -> None:
    profile = make_profile()
    exam = make_exam(nov(4))  # study days November 1-2
    missed = make_task(exam, 90)
    a = make_task(exam, 120, TaskKind.PRACTICE)
    gone = make_block(missed, Z(1, 7), Z(1, 8, 30), status=BlockStatus.MISSED)
    a_block = make_block(a, Z(2, 7), Z(2, 9))
    now = Z(2, 5)  # 07:00 in Israel on November 2
    result = replan(profile, [exam], [missed, a], [gone, a_block], now)
    assert [b.why for b in _new(result, missed)] == [BlockWhy(code=WhyCode.CATCH_UP)]
    (stays,) = [b for b in result.blocks if b.task_id == a.id]
    assert (stays.block_id, stays.why) == (a_block.id, None)


def test_a_planned_block_that_ended_unrun_is_a_catch_up_too() -> None:
    profile = make_profile()
    exam = make_exam(nov(4))
    late = make_task(exam, 60, TaskKind.PRACTICE)
    old = make_block(late, Z(1, 7), Z(1, 8))  # still planned, ended before now
    result = plan(profile, [exam], [late], [old], Z(2, 5))
    assert [b.why for b in _new(result, late)] == [BlockWhy(code=WhyCode.CATCH_UP)]


def test_a_skipped_block_is_no_catch_up() -> None:
    profile = make_profile()
    exam = make_exam(nov(4))
    task = make_task(exam, 60, TaskKind.PRACTICE)
    skipped = make_block(task, Z(1, 7), Z(1, 8), status=BlockStatus.SKIPPED)
    result = plan(profile, [exam], [task], [skipped], Z(2, 5))
    assert [b.why for b in _new(result, task)] == [BlockWhy(code=WhyCode.PHASE_PRACTICE)]


# 5. place_task.


def test_place_task_on_a_missed_task_is_a_catch_up() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 60)
    missed = make_block(a, Z(1, 7), Z(1, 8), status=BlockStatus.MISSED)
    result = place_task(profile, [exam], [a], [missed], a.id, Z(2, 6))
    assert [b.why for b in result.blocks] == [BlockWhy(code=WhyCode.CATCH_UP)]


def test_place_task_on_a_new_custom_task_has_no_why() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    custom = make_task(exam, 60, TaskKind.CUSTOM)
    result = place_task(profile, [exam], [custom], [], custom.id, NOW)
    assert len(result.blocks) == 1
    assert result.blocks[0].why is None


def test_place_task_keeps_the_round_of_a_recall() -> None:
    """The chain is read from every input task, so a second round placed alone is still
    round 2, and its days count from its prerequisite's block."""
    profile = make_profile()
    exam, tasks, learn, first, second, _ = _rounds()
    first_block = make_block(first, Z(3, 7), Z(3, 7, 20))
    learn_block = make_block(learn, Z(1, 7), Z(1, 8))
    result = place_task(profile, [exam], tasks[:3], [learn_block, first_block], second.id, NOW)
    new = [b for b in result.blocks if b.block_id is None]
    assert len(new) == 1
    days = (study_date(profile, new[0].interval.start) - nov(3)).days
    assert days >= 5
    assert new[0].why == BlockWhy(code=WhyCode.RECALL_ROUND, round=2, days=days)


def test_place_task_keeps_a_stayed_block_without_why() -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    a = make_task(exam, 120)
    done = make_block(a, Z(1, 7), Z(1, 8), status=BlockStatus.DONE)
    result = place_task(profile, [exam], [a], [done], a.id, NOW)
    assert [(b.block_id, b.why) for b in result.blocks] == [
        (done.id, None),
        (None, BlockWhy(code=WhyCode.PHASE_LEARN)),
    ]


def test_free_time_session_blocks_have_no_why() -> None:
    """The user chose the session's time, so its blocks carry no why; a remainder placed
    after it goes through place_task and gets one."""
    profile = make_profile()
    exam = make_exam(nov(5))
    long = make_task(exam, 150, TaskKind.PRACTICE)
    result = free_time(profile, [exam], [long], [], datetime(2026, 11, 1, 17, tzinfo=UTC), 60)
    session = [b for b in result.blocks if b.pinned]
    rest = [b for b in result.blocks if not b.pinned]
    assert session and all(b.why is None for b in session)
    assert rest and all(b.why == BlockWhy(code=WhyCode.PHASE_PRACTICE) for b in rest)


# 7. Settling keeps the why of a block placed in an earlier round.


def test_settling_keeps_the_why_of_earlier_rounds() -> None:
    """The board of test 6 of Task 8: the practices go in the first round (the last in
    two parts, by settling), the optional recalls in the round that offers them. A later
    round sees the earlier blocks on its board, and they keep their why."""
    exam = make_exam(nov(6))
    profile = _wide(300)
    extras = [make_task(exam, 20, TaskKind.RECALL, optional=True) for _ in range(4)]
    practice = [make_task(exam, 85, TaskKind.PRACTICE) for _ in range(13)]
    result = plan(profile, [exam], [*extras, *practice], [], NOW)
    assert result.unscheduled == ()
    for task in practice:
        assert _whys(result, task) and all(
            why == BlockWhy(code=WhyCode.PHASE_PRACTICE) for why in _whys(result, task)
        )
    for task in extras:
        assert _whys(result, task) == [BlockWhy(code=WhyCode.OPTIONAL_LAYER, layer=3)]
    # A replan right after it keeps every block, each with None.
    again = replan(profile, [exam], [*extras, *practice], as_existing(result), NOW)
    assert all(b.block_id is not None and b.why is None for b in again.blocks)


# 6. The property.


def _missed(inputs: PlanInputs) -> frozenset[UUID]:
    start = start_minute(inputs.now)
    return frozenset(
        block.task_id
        for block in inputs.existing_blocks
        if block.status is BlockStatus.MISSED
        or (block.status is BlockStatus.PLANNED and block_role(block, start) is BlockRole.HISTORY)
    )


def _round(tasks: Sequence[Task], task: Task) -> int:
    by_id = {t.id: t for t in tasks}
    count = 1
    seen = {task.id}
    node = by_id.get(task.depends_on) if task.depends_on is not None else None
    while node is not None and node.kind is TaskKind.RECALL and node.id not in seen and count < 4:
        count += 1
        seen.add(node.id)
        node = by_id.get(node.depends_on) if node.depends_on is not None else None
    return count


_PHASE = {
    TaskKind.REVIEW: WhyCode.PHASE_LEARN,
    TaskKind.LEARN: WhyCode.PHASE_LEARN,
    TaskKind.PRACTICE: WhyCode.PHASE_PRACTICE,
    TaskKind.FINAL_REVIEW: WhyCode.PHASE_FINAL,
    TaskKind.SIMULATION: WhyCode.SIMULATION_SPREAD,
    TaskKind.SIMULATION_REVIEW: WhyCode.AFTER_SIMULATION,
}


def _check_whys(inputs: PlanInputs, result: PlanResult) -> None:
    by_id = {task.id: task for task in inputs.tasks}
    missed = _missed(inputs)
    layer = optional_layer(inputs.tasks)
    for block in result.blocks:
        if block.block_id is not None:
            assert block.why is None
            continue
        task = by_id[block.task_id]
        why = block.why
        if task.id in missed:
            assert why == BlockWhy(code=WhyCode.CATCH_UP)
        elif task.id in layer:
            layer_no = 3 if task.kind is TaskKind.RECALL else 2
            assert why == BlockWhy(code=WhyCode.OPTIONAL_LAYER, layer=layer_no)
        elif task.kind is TaskKind.RECALL:
            assert why is not None
            assert (why.code, why.round, why.layer) == (
                WhyCode.RECALL_ROUND,
                _round(inputs.tasks, task),
                None,
            )
            assert why.days is None or why.days >= 0
        elif task.kind is TaskKind.CUSTOM:
            assert why is None
        else:
            assert why == BlockWhy(code=_PHASE[task.kind])


@PROPERTY_SETTINGS
@given(plan_inputs())
def test_every_new_block_has_its_why(inputs: PlanInputs) -> None:
    first = plan(*inputs)
    _check_whys(inputs, first)
    assert plan(*inputs) == first
    _check_whys(inputs, replan(*inputs))
