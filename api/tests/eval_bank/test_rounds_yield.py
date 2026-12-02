"""S47 Task 19, test 1: on a bank board where the guard of plan() took the plain fill
(K14(a), phase A of Task 18), the rounds yield and the list spreads as without rounds."""

import datetime as dt
import importlib
from collections import defaultdict
from uuid import UUID

import pytest

from app.domain.planner import FillFallback, PlanResult, Profile, plan, study_date
from app.domain.planner.dependencies import optional_layer
from eval.bank.boards import build_board, planner_tasks
from eval.bank.cases import load_cases
from eval.bank.profiles import load_profiles, profile_by_id

# The module, not the function the package exports under the same name.
_PLAN_MODULE = importlib.import_module("app.domain.planner.plan")


def _days(profile: Profile, result: PlanResult) -> dict[UUID, list[dt.date]]:
    days: dict[UUID, list[dt.date]] = defaultdict(list)
    for block in result.blocks:
        days[block.task_id].append(study_date(profile, block.interval.start))
    return {task_id: sorted(dates) for task_id, dates in days.items()}


def test_the_rounds_yield_on_a_board_the_guard_took() -> None:
    """s03_mcq_psychology_he:f100:full_time (k14_table.md of Task 18): without the yield
    the guard takes the plain fill (base_reports_none); with it, plan() takes the spread in
    which the rounds yield, reports no core work, and every task of the list is on the
    same days as in plan() of the list alone."""
    case = next(c for c in load_cases() if c.id == "s03_mcq_psychology_he")
    board = build_board(case, profile_by_id(load_profiles(), "full_time"), fill=1.0)
    assert board.id == "s03_mcq_psychology_he:f100:full_time"
    tasks = planner_tasks(board)
    args = (board.profile, board.exams)
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(_PLAN_MODULE, "_has_round_work", lambda *_: False)
        assert plan(*args, tasks, (), board.now).fallback is FillFallback.BASE_REPORTS_NONE
    result = plan(*args, tasks, (), board.now)
    assert result.fallback is FillFallback.ROUNDS_YIELD
    layer = optional_layer(tasks)
    assert [item for item in result.unscheduled if item.task_id not in layer] == []
    alone = plan(*args, board.tasks, (), board.now)
    assert alone.fallback is None
    days, alone_days = _days(board.profile, result), _days(board.profile, alone)
    assert {task.id: days.get(task.id) for task in board.tasks} == {
        task.id: alone_days.get(task.id) for task in board.tasks
    }


def test_under_the_yield_the_list_settles_before_the_rounds() -> None:
    """Fix round 1 of Task 19: s06_language_french_he:f100:worker. The list alone settles
    with no report: six practices of 75 that no day holds whole go in parts into the
    days' leftovers in the settling rounds. The yield settles the list first and offers
    the round work after it, so the round work placed in the first assignment no longer
    takes those leftovers, and the yield reports no list task either."""
    case = next(c for c in load_cases() if c.id == "s06_language_french_he")
    board = build_board(case, profile_by_id(load_profiles(), "worker"), fill=1.0)
    tasks = planner_tasks(board)
    layer = optional_layer(tasks)
    args = (board.profile, board.exams)
    alone = plan(*args, board.tasks, (), board.now)
    assert [item for item in alone.unscheduled if item.task_id not in layer] == []
    yielded, _, _ = _PLAN_MODULE._settled(
        *args, tasks, (), board.now, False, True, layer, spread=True, rounds_yield=True
    )
    listed = {task.id for task in board.tasks}
    assert [item for item in yielded.unscheduled if item.task_id in listed] == []
    days, alone_days = _days(board.profile, yielded), _days(board.profile, alone)
    assert {task.id: days.get(task.id) for task in board.tasks} == {
        task.id: alone_days.get(task.id) for task in board.tasks
    }
