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
