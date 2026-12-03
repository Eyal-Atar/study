"""Pure metric functions of the analysis latency tool (S61). No network, no key, no cost."""

import json
import os
from pathlib import Path
from typing import Any

import pytest

from eval.latency_metrics import (
    analyze_results,
    early_stability,
    field_shares,
    summarize,
    time_to_cumulative,
)


def _task(title: str, minutes: int = 30, kind: str = "study") -> dict[str, Any]:
    return {"title": title, "kind": kind, "minutes": minutes}


def _five() -> list[dict[str, Any]]:
    return [_task(f"t{i}") for i in range(5)]


def test_early_stability_identical() -> None:
    assert early_stability(_five(), _five()) == {"compared": 5, "kept": 5}


def test_early_stability_one_title_differs() -> None:
    final = _five()
    final[2] = _task("other")
    assert early_stability(_five(), final) == {"compared": 5, "kept": 4}


def test_early_stability_minutes_differ() -> None:
    final = _five()
    final[0] = _task("t0", minutes=45)
    assert early_stability(_five(), final) == {"compared": 5, "kept": 4}


def test_early_stability_task_removed_by_trim() -> None:
    assert early_stability(_five(), _five()[:4]) == {"compared": 5, "kept": 4}


def test_early_stability_final_none_or_empty() -> None:
    assert early_stability(_five(), None) is None
    assert early_stability(_five(), []) is None


def test_early_stability_fewer_than_n_streamed() -> None:
    assert early_stability(_five()[:3], _five()) == {"compared": 3, "kept": 3}


def test_early_stability_only_first_n_compared() -> None:
    streamed = [_task(f"t{i}") for i in range(8)]
    assert early_stability(streamed, [_task("t0")], n=5) == {"compared": 5, "kept": 1}


def test_early_stability_duplicate_counted_by_final_multiplicity() -> None:
    streamed = [_task("a"), _task("a"), _task("b")]
    final = [_task("a"), _task("b")]
    assert early_stability(streamed, final) == {"compared": 3, "kept": 2}


def _dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def test_field_shares_matches_manual_computation() -> None:
    topics = [{"key": "T1", "name": "נושא", "weight": 3, "evidence": "ראיה בעברית"}]
    tasks = [
        {"key": "K1", "title": "משימה", "reason": "סיבה ראשונה"},
        {"key": "K2", "title": "עוד", "reason": "סיבה שנייה, ארוכה יותר"},
    ]
    gaps = [{"note": "פער"}]
    total = len(_dumps({"topics": topics, "tasks": tasks, "gaps": gaps}))
    reason = sum(len(_dumps("reason")) + 1 + len(_dumps(t["reason"])) for t in tasks)
    evidence = len(_dumps("evidence")) + 1 + len(_dumps(topics[0]["evidence"]))
    gaps_chars = len(_dumps(gaps))
    other = total - reason - evidence - gaps_chars

    shares = field_shares({"topics": topics, "tasks": tasks, "gaps": gaps, "extra": 1})

    assert shares["chars"] == total
    assert shares["reason"] == pytest.approx(reason / total)
    assert shares["evidence"] == pytest.approx(evidence / total)
    assert shares["gaps"] == pytest.approx(gaps_chars / total)
    assert shares["other"] == pytest.approx(other / total)
    parts = ("reason", "evidence", "gaps", "other")
    assert sum(shares[k] for k in parts) == pytest.approx(1.0)


def test_field_shares_empty_topics_and_gaps() -> None:
    tasks = [{"title": "x", "reason": "y"}]
    shares = field_shares({"topics": [], "tasks": tasks, "gaps": []})
    parts = ("reason", "evidence", "gaps", "other")
    assert sum(shares[k] for k in parts) == pytest.approx(1.0)
    assert shares["evidence"] == 0.0


def test_summarize() -> None:
    assert summarize([3.0, 1.0, 2.0, 10.0]) == {
        "median": 2.5,
        "mean": 4.0,
        "min": 1.0,
        "max": 10.0,
    }
    assert summarize([]) == {"median": 0.0, "mean": 0.0, "min": 0.0, "max": 0.0}


def test_time_to_cumulative_boundaries() -> None:
    tasks = [
        {"t": 1.0, "cumulative_minutes": 20},
        {"t": 2.5, "cumulative_minutes": 60},
        {"t": 4.0, "cumulative_minutes": 90},
    ]
    assert time_to_cumulative(tasks, 60) == 2.5  # exactly equal
    assert time_to_cumulative(tasks, 61) == 4.0  # exceeded by a later task
    assert time_to_cumulative(tasks, 91) is None  # never reached


def _case(name: str, **extra: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "case": name,
        "ok": True,
        "topics": [{"key": "T1", "name": "n", "weight": 1, "evidence": "e" * 20}],
        "tasks": [{"key": "K1", "title": "t", "reason": "r" * 40}],
        "gaps": [],
        "usage": [],
        "seconds": 1.0,
        "attempts": 1,
    }
    base.update(extra)
    return base


def test_analyze_results_skips_failed_skipped_and_junk(tmp_path: Path) -> None:
    good = {
        "model": "m",
        "results": [
            _case("a"),
            _case("b", ok=False),
            _case("c", skipped=True),
        ],
    }
    (tmp_path / "good.json").write_text(json.dumps(good), encoding="utf-8")
    (tmp_path / "junk.json").write_text(json.dumps({"x": 1}), encoding="utf-8")
    (tmp_path / "bad_results.json").write_text(json.dumps({"results": 5}), encoding="utf-8")

    rows = analyze_results(tmp_path)

    cases = [r for r in rows if r["kind"] == "case"]
    summaries = [r for r in rows if r["kind"] == "summary"]
    assert [r["case"] for r in cases] == ["a"]
    assert len(summaries) == 1
    assert summaries[0]["file"] == "good.json"
    assert summaries[0]["chars"] == cases[0]["chars"]
    assert summaries[0]["reason"] == pytest.approx(cases[0]["reason"])


def test_analyze_results_summary_is_weighted_by_chars(tmp_path: Path) -> None:
    small = _case("small")
    big = _case("big", tasks=[{"key": "K", "title": "t", "reason": "r" * 4000}])
    (tmp_path / "f.json").write_text(json.dumps({"results": [small, big]}), encoding="utf-8")

    rows = analyze_results(tmp_path)

    by_case = {r["case"]: r for r in rows if r["kind"] == "case"}
    summary = next(r for r in rows if r["kind"] == "summary")
    chars = by_case["small"]["chars"] + by_case["big"]["chars"]
    expected = (
        by_case["small"]["reason"] * by_case["small"]["chars"]
        + by_case["big"]["reason"] * by_case["big"]["chars"]
    ) / chars
    assert summary["chars"] == chars
    assert summary["reason"] == pytest.approx(expected)


_REAL = Path(os.environ.get("LATENCY_RESULTS_DIR", Path(__file__).parents[2] / "eval" / "results"))


@pytest.mark.skipif(
    not list(_REAL.glob("*-claude-sonnet-5-5.json")),
    reason="no saved sonnet runs in eval/results",
)
def test_real_saved_runs_have_sane_field_shares() -> None:
    rows = [r for r in analyze_results(_REAL) if r["kind"] == "case" and "sonnet-5-5" in r["file"]]
    assert rows
    for row in rows:
        assert 0.03 <= row["reason"] <= 0.25, row
        assert 0.02 <= row["evidence"] <= 0.25, row


# --- S59: job timing and first-days thresholds ------------------------------------------


def _iso(seconds: float) -> Any:
    import datetime as dt

    return dt.datetime(2026, 12, 3, 9, 0, 0, tzinfo=dt.UTC) + dt.timedelta(seconds=seconds)


def test_job_timing_with_and_without_preview() -> None:
    from eval.latency_metrics import job_timing

    row = {"created_at": _iso(0), "started_at": _iso(2.1), "finished_at": _iso(36.3)}
    assert job_timing(row) == pytest.approx({"queue_s": 2.1, "run_s": 34.2, "preview_s": None})
    assert job_timing(row)["preview_s"] is None
    with_preview = {**row, "preview": {"v": 1, "written_at": _iso(12.1).isoformat()}}
    assert job_timing(with_preview)["preview_s"] == pytest.approx(10.0)


def test_job_timing_unfinished_job() -> None:
    from eval.latency_metrics import job_timing

    row = {"created_at": _iso(0), "started_at": None, "finished_at": None}
    assert job_timing(row) == {"queue_s": None, "run_s": None, "preview_s": None}


def _saved() -> dict[str, Any]:
    def call(budget: int, seconds: float, stream: list[tuple[float, int]], **kw: Any) -> Any:
        tasks = [{"t": t, "cumulative_minutes": c} for t, c in stream]
        return {"ok": True, "budget": budget, "seconds": seconds, "tasks_stream": tasks, **kw}

    return {
        "results": [
            call(100, 12.0, [(5.0, 40), (10.0, 100)]),
            call(100, 9.0, [(7.0, 30)]),
            {"ok": False, "budget": 100, "seconds": 3.0, "tasks_stream": []},
            {"skipped": True},
        ]
    }


def test_first_days_times() -> None:
    from eval.latency_metrics import first_days_times

    out, below = first_days_times(_saved(), minutes=[60, 240], percents=[25, 50, 100])
    assert below == {"p25": 0, "p50": 1, "p100": 1}  # call B ended under 50% and 100%
    assert out["m60"] == [10.0, None]  # B never reached 60 minutes
    assert out["m240"] == [None, None]
    assert out["p25"] == [5.0, 7.0]
    assert out["p50"] == [10.0, 9.0]  # B ended below 50%: its end time counts
    assert out["p100"] == [10.0, 9.0]
    assert out["end"] == [12.0, 9.0]
    assert set(out) == {"m60", "m240", "p25", "p50", "p100", "end"}


def test_first_days_times_defaults() -> None:
    from eval.latency_metrics import first_days_times

    assert set(first_days_times(_saved())[0]) == {
        "m240", "m480", "m720", "p25", "p50", "p75", "p100", "end",
    }  # fmt: skip
