"""plan_eval.py loads only the analysis runs and skips other files in eval/results (S47 Task 1)."""

import importlib
import json
from pathlib import Path
from typing import Any

import pytest

# Loaded by name, so mypy does not follow the import into eval/plan_eval.py.
plan_eval: Any = importlib.import_module("eval.plan_eval")

CASE_ID = "calculus_scanned"  # an id from eval/analysis_cases.json


def _valid_run() -> dict[str, object]:
    return {
        "model": "claude-sonnet-5-5",
        "results": [
            {
                "case": CASE_ID,
                "ok": True,
                "tasks": [
                    {"key": "t1", "kind": "learn", "minutes": 60, "focus": 3, "depends_on": []},
                ],
            }
        ],
    }


def test_load_runs_skips_files_without_results(tmp_path: Path) -> None:
    (tmp_path / "20261115T000000Z-claude-sonnet-5-5.json").write_text(
        json.dumps(_valid_run()), encoding="utf-8"
    )
    (tmp_path / "other-schema.json").write_text(json.dumps({"schema": 1}), encoding="utf-8")
    (tmp_path / "list.json").write_text(json.dumps([1, 2, 3]), encoding="utf-8")
    (tmp_path / "not-json.json").write_text("{ this is not json", encoding="utf-8")

    runs = plan_eval.load_runs(tmp_path)

    assert len(runs) == 1
    assert runs[0].budget == 3000


def test_results_dir_argument(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    code = plan_eval.main(["--boards", "1", "--results-dir", str(tmp_path)])

    assert code != 0
    assert f"no valid runs in {tmp_path}" in capsys.readouterr().err


def test_each_board_has_its_own_rng_and_the_measurements_another(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """S47 Task 18: board n is built from random.Random(seed * 100_000 + n) whatever came
    before it, and measure() gets a separate rng, so a version of the code that draws more
    (or fewer) numbers while measuring is still measured on the same boards."""
    run = _valid_run()
    run["results"][0]["tasks"] = [  # type: ignore[index]
        {"key": "t1", "kind": "learn", "minutes": 60, "focus": 3, "depends_on": None},
        {"key": "t2", "kind": "practice", "minutes": 45, "focus": 5, "depends_on": "t1"},
    ]
    (tmp_path / "20261115T000000Z-claude-sonnet-5-5.json").write_text(
        json.dumps(run), encoding="utf-8"
    )
    seen: list[tuple[int, object]] = []
    draws = iter((0, 7, 3, 11))

    def fake_measure(board_no: int, board: Any, rng: Any, stats: Any) -> None:
        seen.append((board_no, board))
        for _ in range(next(draws)):
            rng.random()

    monkeypatch.setattr(plan_eval, "measure", fake_measure)
    monkeypatch.setattr(plan_eval, "report", lambda stats, seconds: None)
    assert plan_eval.main(["--seed", "3", "--boards", "4", "--results-dir", str(tmp_path)]) == 0

    runs = plan_eval.load_runs(tmp_path)
    for board_no, board in seen:
        rng = plan_eval.random.Random(3 * 100_000 + board_no)
        assert board == plan_eval.make_board(board_no, rng, runs)
    assert len(seen) == 4

    board_rng, measure_rng = plan_eval.board_rngs(3, 2)
    assert board_rng.random() == plan_eval.random.Random(300_002).random()
    assert measure_rng.random() != plan_eval.random.Random(300_002).random()
