"""Tests for the draft's quality gate on the case bank (S59 Task 10)."""

import datetime as dt
import json
from collections.abc import Sequence
from dataclasses import replace
from pathlib import Path
from uuid import UUID, uuid4

import pytest

from app.domain.first_days import PREVIEW_READY_PERCENT, preview_allowed
from app.domain.planner import (
    Exam,
    ExistingBlock,
    Interval,
    PlannedBlock,
    PlanResult,
    Profile,
    Task,
    TaskKind,
    Unscheduled,
    UnscheduledReason,
    replan,
    study_date,
)
from eval import preview_eval
from eval.bank import report
from eval.bank.boards import Board, build_board, planner_tasks
from eval.bank.profiles import load_profiles, profile_by_id
from eval.bank.tasklists import ListTask, ListTopic, TaskList

MAX_MINUTES = 6000


def _list(index: int, count: int = 8) -> TaskList:
    topics = tuple(ListTopic(key=f"t{n:02d}", weight=3) for n in range(1, count // 2 + 1))
    tasks: list[ListTask] = []
    for n in range(1, count + 1):
        topic = f"t{(n - 1) // 2 + 1:02d}"
        learn = n % 2 == 1
        tasks.append(
            ListTask(
                key=f"k{n:03d}",
                kind=TaskKind.LEARN if learn else TaskKind.PRACTICE,
                minutes=60,
                focus=7,
                depends_on=None if learn else f"k{n - 1:03d}",
                topic=topic,
            )
        )
    return TaskList(
        id=f"saved:demo{index}:model",
        source="saved",
        course_type="problem_solving",
        topics=topics,
        tasks=tuple(tasks),
        exam_minutes=None,
        budget=1500,
    )


def _boards() -> tuple[Board, ...]:
    profiles = load_profiles()
    return tuple(
        build_board(_list(index), profile_by_id(profiles, profile_id), fill=None)
        for index, profile_id in ((1, "full_time"), (2, "worker"), (3, "early_8w"))
    )


def _block(start: dt.datetime, minutes: int, task_id: UUID | None = None) -> PlannedBlock:
    return PlannedBlock(
        task_id=task_id or uuid4(),
        interval=Interval(start, start + dt.timedelta(minutes=minutes)),
        part_index=1,
        part_count=1,
    )


# --- the prefix -----------------------------------------------------------------------


def test_the_prefix_stops_once_it_reaches_the_ready_minutes() -> None:
    board = _boards()[0]
    exam = board.exams[0]
    own = [task for task in board.tasks if task.exam_id == exam.id]
    ready = own[0].estimated_minutes + 1

    prefix = preview_eval.prefix_tasks(board, {exam.id: ready})

    # The first task is below the bar, the second reaches it.
    assert [task.id for task in prefix] == [task.id for task in own[:2]]


def test_the_prefix_drops_a_task_whose_dependency_is_left_out() -> None:
    board = _boards()[0]
    exam = board.exams[0]
    own = [task for task in board.tasks if task.exam_id == exam.id]
    dependent = next(task for task in own if task.depends_on is not None)
    board = replace(board, tasks=tuple(t for t in board.tasks if t.id != dependent.depends_on))

    prefix = preview_eval.prefix_tasks(board, {exam.id: 10**6})

    assert dependent.id not in {task.id for task in prefix}


# --- the metrics ----------------------------------------------------------------------


def test_kept_is_one_when_the_prefix_is_every_task() -> None:
    for board in _boards():
        sim = preview_eval.simulate(board, 10_000, MAX_MINUTES)
        assert {t.id for t in sim.prefix} == {t.id for t in board.tasks}
        assert sim.preview
        row = preview_eval.measure(board, sim)
        assert row["kept"] == 1.0
        assert row["churn_blocks"] == 0


def test_the_deltas_are_zero_when_pinned_and_free_are_the_same() -> None:
    board = _boards()[0]
    sim = preview_eval.simulate(board, 50, MAX_MINUTES)
    same = replace(sim, pinned=sim.free)

    row = preview_eval.measure(board, same)

    assert row["core_unscheduled_delta"] == 0
    deltas = row["delta"]
    assert isinstance(deltas, dict)
    assert set(deltas) == set(preview_eval.DELTA_METRIC_IDS)
    assert all(value in (0, 0.0, None) for value in deltas.values())


def test_fill_is_the_drafts_minutes_over_the_free_boards_minutes_on_the_days() -> None:
    profile = _boards()[0].profile
    day = dt.datetime(2026, 12, 1, 8, 0, tzinfo=dt.UTC)
    later = day + dt.timedelta(days=5)
    days = (study_date(profile, day),)
    preview = (_block(day, 60),)
    free = PlanResult(
        blocks=(_block(day, 60), _block(day + dt.timedelta(hours=2), 60), _block(later, 90)),
        removed=(),
        unscheduled=(),
        warnings=(),
        shortfalls=(),
    )

    assert preview_eval.minutes_on(profile, preview, days) == 60
    assert preview_eval.fill_share(profile, preview, free, days) == 0.5
    empty = replace(free, blocks=(_block(later, 90),))
    assert preview_eval.fill_share(profile, preview, empty, days) is None


def test_the_distance_buckets() -> None:
    assert [preview_eval.distance_bucket(d) for d in (0, 7, 8, 14, 15, 30, 31)] == [
        "le7",
        "le7",
        "d8_14",
        "d8_14",
        "d15_30",
        "d15_30",
        "gt30",
    ]


def test_the_final_boards_get_the_rounds_and_the_draft_does_not() -> None:
    board = next(b for b in _boards() if b.rounds)
    calls: list[tuple[set[UUID], int]] = []

    def recording(
        profile: Profile,
        exams: Sequence[Exam],
        tasks: Sequence[Task],
        existing: Sequence[ExistingBlock],
        now: dt.datetime,
    ) -> PlanResult:
        calls.append(({task.id for task in tasks}, len(existing)))
        return replan(profile, exams, tasks, existing, now)

    sim = preview_eval.simulate(board, 50, MAX_MINUTES, replan_fn=recording)

    every = {task.id for task in planner_tasks(board)}
    rounds = {task.id for task in board.rounds}
    # The free board (without pins), then the pinned one (with them).
    assert calls == [(every, 0), (every, len(sim.preview))]
    assert sim.preview
    assert not rounds & {task.id for task in sim.prefix}


def test_no_draft_and_no_pins_when_the_exam_is_near() -> None:
    profiles = load_profiles()
    near = build_board(_list(4), profile_by_id(profiles, "late_starter_4d"), fill=None)
    assert not preview_allowed(near.profile, near.exams, near.now)
    calls: list[int] = []

    def recording(
        profile: Profile,
        exams: Sequence[Exam],
        tasks: Sequence[Task],
        existing: Sequence[ExistingBlock],
        now: dt.datetime,
    ) -> PlanResult:
        calls.append(len(existing))
        return replan(profile, exams, tasks, existing, now)

    sim = preview_eval.simulate(near, 75, MAX_MINUTES, replan_fn=recording)

    assert sim.allowed is False
    assert sim.preview == ()
    assert sim.prefix == ()
    assert sim.pinned is sim.free
    assert calls == [0]
    row = preview_eval.measure(near, sim)
    assert row["allowed"] is False
    assert row["empty"] is True
    assert row["core_unscheduled_delta"] == 0
    assert row["fill"] is None
    assert row["fill_final"] is None
    assert all(preview_eval.simulate(b, 75, MAX_MINUTES).allowed for b in _boards())


@pytest.mark.parametrize("board_id", sorted(preview_eval.CORE_MAX_EXEMPT))
def test_the_exemption_waives_the_cap_only_for_its_boards(board_id: str) -> None:
    ok = [{"board_id": f"b{n}", "kept": 1.0, "core_unscheduled_delta": 0} for n in range(40)]
    listed = {"board_id": board_id, "kept": 1.0, "core_unscheduled_delta": 75}
    other = {"board_id": board_id + "x", "kept": 1.0, "core_unscheduled_delta": 75}

    passed = preview_eval.gate([*ok, listed])
    assert passed["passed"] is True
    assert passed["core_delta_max"] == 0
    assert passed["core_delta_max_all"] == 75
    assert passed["exempt"] == [board_id]
    failed = preview_eval.gate([*ok, other])
    assert failed["passed"] is False
    assert failed["checks"]["core_max"] is False


def test_the_exempt_boards_are_on_the_bank() -> None:
    ids = {board.id for board in preview_eval.default_boards()}
    assert preview_eval.CORE_MAX_EXEMPT <= ids


# --- the gate and the run -------------------------------------------------------------


def _leaves_core_out(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing: Sequence[ExistingBlock],
    now: dt.datetime,
) -> PlanResult:
    """replan, but with pins (the final board) 90 core minutes are left out."""
    result = replan(profile, exams, tasks, existing, now)
    if not existing:
        return result
    left = Unscheduled(task_id=tasks[0].id, minutes=90, reason=UnscheduledReason.NOT_ENOUGH_TIME)
    return replace(result, unscheduled=(*result.unscheduled, left))


def test_the_run_passes_and_writes_codes_only(tmp_path: Path) -> None:
    code = preview_eval.main(["--percent", "25,50"], boards=_boards(), results_dir=tmp_path)

    assert code == 0
    written = sorted(tmp_path.iterdir())
    assert [p.suffix for p in written] == [".json", ".md"]
    assert all(p.name.startswith("preview-") for p in written)
    summary = json.loads(written[0].read_text(encoding="utf-8"))
    report.check_codes_only(summary)
    assert summary["ready_percent"] == PREVIEW_READY_PERCENT
    # PREVIEW_READY_PERCENT is always measured, since the exit code follows it.
    assert set(summary["by_percent"]) == {"p25", "p50", f"p{PREVIEW_READY_PERCENT}"}
    assert summary["by_percent"][f"p{PREVIEW_READY_PERCENT}"]["gate"]["passed"] is True


def test_the_run_fails_when_the_pins_leave_core_work_out(tmp_path: Path) -> None:
    code = preview_eval.main(
        ["--percent", str(PREVIEW_READY_PERCENT)],
        boards=_boards(),
        results_dir=tmp_path,
        replan_fn=_leaves_core_out,
    )

    assert code == 3
    summary = json.loads(next(tmp_path.glob("*.json")).read_text(encoding="utf-8"))
    gate = summary["by_percent"][f"p{PREVIEW_READY_PERCENT}"]["gate"]
    assert gate["passed"] is False
    assert gate["core_delta_max"] == 90


def test_the_exit_code_follows_the_ready_percent_only(tmp_path: Path) -> None:
    """A percent other than PREVIEW_READY_PERCENT that fails does not fail the run."""
    other = next(p for p in (25, 75) if p != PREVIEW_READY_PERCENT)

    summary = preview_eval.summarize(
        {
            other: [{"kept": 0.1, "core_unscheduled_delta": 90}],
            PREVIEW_READY_PERCENT: [{"kept": 1.0, "core_unscheduled_delta": 0}],
        }
    )
    assert summary["by_percent"][f"p{other}"]["gate"]["passed"] is False
    assert summary["by_percent"][f"p{PREVIEW_READY_PERCENT}"]["gate"]["passed"] is True
    assert preview_eval.exit_code(summary) == 0


def test_the_s47_gate_reads_the_reports_thresholds_and_directions() -> None:
    metric = "days_filled_share"
    assert report.DIRECTION[metric] == "up"
    step = report.threshold(metric)
    row = {"kept": 1.0, "core_unscheduled_delta": 0, "delta": {metric: -step * 2}}
    summary = preview_eval.summarize({50: [row]})
    gate = summary["by_percent"]["p50"]["gate"]
    assert gate["passed"] is False
    assert metric in gate["s47_worse"]
    within = {"kept": 1.0, "core_unscheduled_delta": 0, "delta": {metric: -step / 2}}
    assert preview_eval.summarize({50: [within]})["by_percent"]["p50"]["gate"]["passed"]


@pytest.mark.parametrize("kept", [0.89, None])
def test_the_kept_gate(kept: float | None) -> None:
    summary = preview_eval.summarize({50: [{"kept": kept, "core_unscheduled_delta": 0}]})
    assert summary["by_percent"]["p50"]["gate"]["passed"] is False
