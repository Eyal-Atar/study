"""The placement dump (S47 Task 20): the same code gives the same dump, and a change of one
block is caught by --compare."""

import importlib
import pickle
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from app.domain.planner.model import TaskKind

# Loaded by name, so mypy does not follow the import into eval/.
placement_dump: Any = importlib.import_module("eval.placement_dump")
plan_eval: Any = importlib.import_module("eval.plan_eval")
plan_module: Any = importlib.import_module("app.domain.planner.plan")

CASE_ID = "calculus_scanned"  # an id from eval/analysis_cases.json


def _runs() -> list[Any]:
    """One small analysis run, so the test needs no eval/results."""
    tasks = (
        plan_eval.RunTask(key="l1", kind=TaskKind.LEARN, minutes=60, focus=3, depends_on=None),
        plan_eval.RunTask(key="p1", kind=TaskKind.PRACTICE, minutes=45, focus=5, depends_on="l1"),
        plan_eval.RunTask(key="l2", kind=TaskKind.LEARN, minutes=90, focus=3, depends_on=None),
        plan_eval.RunTask(
            key="s1", kind=TaskKind.SIMULATION, minutes=180, focus=8, depends_on="p1"
        ),
    )
    return [plan_eval.Run(budget=600, tasks=tasks)]


def _dump(**keywords: int) -> Any:
    return placement_dump.dump(runs=_runs(), **keywords)


def test_the_same_code_gives_the_same_dump() -> None:
    first = _dump(boards=3, bank=1, student_periods=1)
    second = _dump(boards=3, bank=1, student_periods=1)
    assert any(key.startswith("plan_eval:") for key in first)
    assert any(key.startswith("bank:") for key in first)
    assert any(key.startswith("student:") for key in first)
    assert first == second
    assert placement_dump.first_difference(first, second) is None


def test_a_block_moved_by_a_minute_is_caught(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    before = tmp_path / "before.pickle"
    after = tmp_path / "after.pickle"
    before.write_bytes(pickle.dumps(_dump(boards=2, bank=0, student_periods=0)))

    real = plan_module.pack_day
    moved: list[bool] = []

    def shifted(*args: Any, **kwargs: Any) -> list[Any]:
        packed = list(real(*args, **kwargs))
        if packed and not moved:
            task_id, interval = packed[0]
            packed[0] = (task_id, replace(interval, end=interval.end - plan_eval.MINUTE))
            moved.append(True)
        return packed

    monkeypatch.setattr(plan_module, "pack_day", shifted)
    after.write_bytes(pickle.dumps(_dump(boards=2, bank=0, student_periods=0)))
    assert moved

    assert placement_dump.main(["--compare", str(before), str(before)]) == 0
    assert placement_dump.main(["--compare", str(before), str(after)]) == 1
    out = capsys.readouterr().out
    assert "different: plan_eval:" in out
    assert "/blocks/" in out
