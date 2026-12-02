"""Pure metrics for the analysis latency tool (S61).

Two numbers are derived from data rather than from the network: how stable the first
streamed tasks are against the final output, and how much of the output each field takes.
Only ``analyze_results`` touches the disk; everything else is a pure function.
"""

import json
import statistics
from collections import Counter
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

_PARTS = ("reason", "evidence", "gaps", "other")


def _identity(task: Mapping[str, Any]) -> tuple[Any, Any, Any]:
    return (task.get("title"), task.get("kind"), task.get("minutes"))


def early_stability(
    streamed: Sequence[Mapping[str, Any]],
    final: Sequence[Mapping[str, Any]] | None,
    n: int = 5,
) -> dict[str, int] | None:
    """How many of the first ``n`` streamed tasks survive into the final output.

    A task is the triple (title, kind, minutes). The comparison is a multiset one: a task
    streamed twice counts twice only if it is also in ``final`` twice. ``final`` is None
    (or empty) when the run failed; then there is nothing to compare and the result is None.
    """
    if not final:
        return None
    head = [_identity(t) for t in streamed[:n]]
    kept = sum((Counter(head) & Counter(_identity(t) for t in final)).values())
    return {"compared": len(head), "kept": kept}


def _dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _field_chars(items: Sequence[Mapping[str, Any]], field: str) -> int:
    key_chars = len(_dumps(field)) + 1  # the key and its colon
    return sum(key_chars + len(_dumps(item[field])) for item in items if field in item)


def field_shares(output: Mapping[str, Any]) -> dict[str, float]:
    """Share of the serialized output taken by each field, as fractions of 0..1.

    Keys: ``reason`` (tasks), ``evidence`` (topics), ``gaps``, ``other`` (the rest), plus
    ``chars``, the total length. Characters approximate tokens; they are not tokens.
    """
    topics = list(output.get("topics") or [])
    tasks = list(output.get("tasks") or [])
    gaps = list(output.get("gaps") or [])
    total = len(_dumps({"topics": topics, "tasks": tasks, "gaps": gaps}))
    reason = _field_chars(tasks, "reason")
    evidence = _field_chars(topics, "evidence")
    gaps_chars = len(_dumps(gaps))
    other = total - reason - evidence - gaps_chars
    return {
        "reason": reason / total,
        "evidence": evidence / total,
        "gaps": gaps_chars / total,
        "other": other / total,
        "chars": float(total),
    }


def summarize(values: Sequence[float]) -> dict[str, float]:
    if not values:
        return {"median": 0.0, "mean": 0.0, "min": 0.0, "max": 0.0}
    return {
        "median": float(statistics.median(values)),
        "mean": float(statistics.fmean(values)),
        "min": float(min(values)),
        "max": float(max(values)),
    }


def time_to_cumulative(tasks: Sequence[Mapping[str, Any]], minutes: int) -> float | None:
    """The ``t`` of the first task whose cumulative minutes reach ``minutes``, else None."""
    for task in tasks:
        if task["cumulative_minutes"] >= minutes:
            return float(task["t"])
    return None


def analyze_results(results_dir: Path) -> list[dict[str, Any]]:
    """One row per successful case plus one weighted summary row per file.

    Reads every ``*.json`` directly in ``results_dir`` (not recursive) shaped like the
    output of ``analysis_eval.py``. Files of another shape are skipped silently; so are
    cases that failed or were skipped. Summary rows weight each case by its ``chars``.
    """
    rows: list[dict[str, Any]] = []
    for path in sorted(Path(results_dir).glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except OSError, ValueError:
            continue
        results = data.get("results") if isinstance(data, dict) else None
        if not isinstance(results, list):
            continue
        model = data.get("model")
        file_rows: list[dict[str, Any]] = []
        for case in results:
            if not isinstance(case, dict) or case.get("ok") is not True or case.get("skipped"):
                continue
            shares = field_shares(case)
            file_rows.append(
                {
                    "kind": "case",
                    "file": path.name,
                    "model": model,
                    "case": case.get("case"),
                    **shares,
                }
            )
        rows.extend(file_rows)
        total_chars = sum(r["chars"] for r in file_rows)
        if file_rows and total_chars:
            summary = {
                part: sum(r[part] * r["chars"] for r in file_rows) / total_chars for part in _PARTS
            }
            rows.append(
                {
                    "kind": "summary",
                    "file": path.name,
                    "model": model,
                    "case": None,
                    **summary,
                    "chars": total_chars,
                }
            )
    return rows
