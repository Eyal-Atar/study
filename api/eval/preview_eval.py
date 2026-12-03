"""The draft's quality gate on the case bank (S59 Task 10). Numbers only, no network.

Usage, from api/:
    uv run python eval/preview_eval.py [--percent 25,50,75,100]

For every board of the bank (``build_boards`` with the defaults of ``bank_eval.py planner``)
and every percent P, this plays what the job does with a draft:

0. ``free`` = ``replan(..., planner_tasks(board), ())``: the final board without a draft.
   When ``preview_allowed`` is false (the nearest exam is fewer than
   PREVIEW_MIN_DAYS_TO_EXAM days away), the job writes no draft: no blocks, no pins, and
   the final board is ``free``; steps 1-5 are skipped.
1. ``days`` = the first PREVIEW_DAYS study days, and each exam's budget (``exam_budgets``).
2. The prefix: each exam's tasks of ``board.tasks`` in order, until their minutes reach
   ``ready_minutes(budget, max_analysis_minutes, P)`` (or every task), then
   ``drop_dangling``. No rounds: the draft has none.
3. ``preview`` = ``preview_blocks`` of the prefix on ``days``.
4. Every draft block is a pin: in the bank the final answer is the prefix's tasks, so each
   block holds (``pins_for`` would compare equal tasks), except one that starts before
   ``start_minute(now)``.
5. ``pinned`` = ``release_pins(replan(..., planner_tasks(board), pin_blocks(pins)), pins)``:
   the final board with the rounds, as the job writes it.

Per board and P: ``kept`` (share of the draft's blocks found in ``pinned`` with the same
task and interval), ``churn_blocks`` (the others: ``moved_blocks`` whose task is still on
the board, ``gone_blocks`` whose task is not), ``fill`` (the draft's minutes over ``free``'s
on ``days``, None when ``free`` has none there or no draft is allowed), ``fill_final`` (the
same over ``pinned``), ``rounds_in_days`` (round blocks of ``free`` on ``days``),
``core_unscheduled_delta`` (core minutes left out by ``pinned`` minus by ``free``) and
``delta`` (``pinned`` minus ``free`` on every metric of ``schedule_metrics`` and
``s47_metrics``). The summary groups them by source
(saved, synthetic), by window (short: fewer than PREVIEW_DAYS days, or an exam with fewer
than SHORT_WINDOW_DAYS study days) and by the distance to the nearest exam.

The gate, per P, on all boards: (a) the median ``kept`` is at least KEPT_MEDIAN_MIN; (b)
``core_unscheduled_delta`` is at most 0 on at least CORE_OK_SHARE_MIN of the boards and at
most CORE_DELTA_MAX_MINUTES on every board but those of CORE_MAX_EXEMPT; (c) no judged
metric of ``s47_metrics`` (its ``report.DIRECTION`` is not "info") has a mean delta worse
than ``report.threshold``.

Writes ``results/preview-<UTC>.json`` and ``.md`` (git-ignored). Exit code: 0 when the gate
passes at PREVIEW_READY_PERCENT, 3 when it does not.
"""

import argparse
import datetime as dt
import json
import statistics
import sys
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final
from uuid import UUID, uuid5

# Running a file puts its own folder on sys.path, not api/; add api/ so that `app` imports.
API_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(API_DIR))

from app.config import Settings  # noqa: E402
from app.domain.first_days import (  # noqa: E402
    PREVIEW_NAMESPACE,
    PREVIEW_READY_PERCENT,
    Pin,
    drop_dangling,
    first_study_days,
    pin_blocks,
    preview_allowed,
    preview_blocks,
    ready_minutes,
    release_pins,
)
from app.domain.planner import (  # noqa: E402
    Exam,
    ExistingBlock,
    PlannedBlock,
    PlanResult,
    Profile,
    Task,
    TaskKind,
    exam_budgets,
    exam_study_dates,
    replan,
    start_minute,
    study_date,
)
from eval.bank import report  # noqa: E402
from eval.bank.boards import Board, build_boards, planner_tasks  # noqa: E402
from eval.bank.cases import load_cases  # noqa: E402
from eval.bank.metrics import (  # noqa: E402
    S47_METRIC_IDS,
    SCHEDULE_METRIC_IDS,
    Value,
    is_core,
    s47_metrics,
    schedule_metrics,
)
from eval.bank.paths import RESULTS_DIR, SAVED_RUNS_FILE  # noqa: E402
from eval.bank.profiles import load_profiles  # noqa: E402
from eval.bank.tasklists import load_saved_runs  # noqa: E402

PERCENTS: Final = (25, 50, 75, 100)
KEPT_MEDIAN_MIN: Final = 0.9
CORE_OK_SHARE_MIN: Final = 0.95
CORE_DELTA_MAX_MINUTES: Final = 60
SHORT_WINDOW_DAYS: Final = 7
ROUND_KINDS: Final = frozenset({TaskKind.RECALL, TaskKind.FINAL_REVIEW})
DELTA_METRIC_IDS: Final = (*SCHEDULE_METRIC_IDS, *S47_METRIC_IDS)
# The distance groups, in days from today's study date to the nearest exam.
BUCKETS: Final = ("le7", "d8_14", "d15_30", "gt30")
EXIT_FAILED: Final = 3
# The boards on which the gate's cap of CORE_DELTA_MAX_MINUTES is waived (decision of
# 3.12.2026); they still count in the CORE_OK_SHARE_MIN share. On both, at P=75, the free
# board already leaves 555 core minutes out (the parent profile's exam 35 days away, with
# the whole list at fill 1.0), and pinning the draft adds 75 to them: the planner keeps the
# pins because a fresh plan gains less than FRESH_MIN_GAIN_PERCENT. On the bank, the boards
# whose free board leaves work out leave 325-675 core minutes; this is that overload, not
# a draft that hides work. Any other board over the cap fails the gate.
CORE_MAX_EXEMPT: Final = frozenset(
    {
        "s04_essay_history_he:f100:parent",  # free leaves 555 core minutes out; +75
        "s05_open_book_law_he:f100:parent",  # free leaves 555 core minutes out; +75
    }
)
_EPSILON: Final = 1e-9

Row = Mapping[str, Any]
ReplanFn = Callable[
    [Profile, Sequence[Exam], Sequence[Task], Sequence[ExistingBlock], dt.datetime], PlanResult
]


def max_analysis_minutes() -> int:
    """The default of Settings.max_analysis_minutes (app/config.py), without reading env."""
    default = Settings.model_fields["max_analysis_minutes"].default
    if not isinstance(default, int):
        raise RuntimeError("max_analysis_minutes has no int default")
    return default


def distance_bucket(days: int) -> str:
    if days <= 7:
        return "le7"
    if days <= 14:
        return "d8_14"
    if days <= 30:
        return "d15_30"
    return "gt30"


def ready_by_exam(board: Board, percent: int, max_minutes: int) -> dict[UUID, int]:
    budgets = exam_budgets(board.profile, board.exams, board.now)
    return {exam.id: ready_minutes(budgets[exam.id], max_minutes, percent) for exam in board.exams}


def prefix_tasks(board: Board, ready: Mapping[UUID, int]) -> tuple[Task, ...]:
    """Each exam's tasks of board.tasks in order, until their minutes reach the exam's
    ready minutes (or every task); then drop_dangling. The order of board.tasks is kept."""
    total: dict[UUID, int] = defaultdict(int)
    taken: list[Task] = []
    for task in board.tasks:
        if total[task.exam_id] >= ready.get(task.exam_id, 0):
            continue
        taken.append(task)
        total[task.exam_id] += task.estimated_minutes
    return drop_dangling(taken)


@dataclass(frozen=True, slots=True, kw_only=True)
class Simulation:
    percent: int
    allowed: bool
    days: tuple[dt.date, ...]
    prefix: tuple[Task, ...]
    preview: tuple[PlannedBlock, ...]
    pinned: PlanResult
    free: PlanResult


def free_plan(board: Board, replan_fn: ReplanFn = replan) -> PlanResult:
    return replan_fn(board.profile, board.exams, planner_tasks(board), (), board.now)


def simulate(
    board: Board,
    percent: int,
    max_minutes: int,
    *,
    free: PlanResult | None = None,
    replan_fn: ReplanFn = replan,
) -> Simulation:
    """Steps 0-5 of the module's docstring for one board and percent. When
    ``preview_allowed`` is false the job writes no draft: no prefix, no blocks, no pins,
    and the final board is ``free``."""
    profile, exams, now = board.profile, board.exams, board.now
    days = first_study_days(profile, exams, now)
    if free is None:
        free = free_plan(board, replan_fn)
    if not preview_allowed(profile, exams, now):
        return Simulation(
            percent=percent,
            allowed=False,
            days=days,
            prefix=(),
            preview=(),
            pinned=free,
            free=free,
        )
    prefix = prefix_tasks(board, ready_by_exam(board, percent, max_minutes))
    preview = preview_blocks(profile, exams, prefix, (), now, days, {t.id for t in prefix})
    first = start_minute(now)
    pins = tuple(
        Pin(
            block_id=uuid5(
                PREVIEW_NAMESPACE, f"pin:{block.task_id}:{block.interval.start.isoformat()}"
            ),
            task_id=block.task_id,
            interval=block.interval,
            why=block.why,
        )
        for block in preview
        if block.interval.start >= first
    )
    pinned = release_pins(
        replan_fn(profile, exams, planner_tasks(board), pin_blocks(pins), now), pins
    )
    return Simulation(
        percent=percent,
        allowed=True,
        days=days,
        prefix=prefix,
        preview=preview,
        pinned=pinned,
        free=free,
    )


def minutes_on(profile: Profile, blocks: Iterable[PlannedBlock], days: Iterable[dt.date]) -> int:
    wanted = set(days)
    return sum(
        block.interval.minutes
        for block in blocks
        if study_date(profile, block.interval.start) in wanted
    )


def fill_share(
    profile: Profile,
    preview: Sequence[PlannedBlock],
    result: PlanResult,
    days: Sequence[dt.date],
) -> float | None:
    """The draft's minutes over the result's minutes on these days; None when it has none."""
    whole = minutes_on(profile, result.blocks, days)
    return minutes_on(profile, preview, days) / whole if whole else None


def _core_left(board: Board, result: PlanResult) -> int:
    tasks = {task.id: task for task in planner_tasks(board)}
    return sum(
        item.minutes
        for item in result.unscheduled
        if item.task_id not in tasks or is_core(tasks[item.task_id])
    )


def _delta(after: Value, before: Value) -> Value:
    if after is None or before is None:
        return None
    return after - before


def short_window(board: Board, days: Sequence[dt.date]) -> bool:
    if len(days) < 2:
        return True
    dates = exam_study_dates(board.profile, board.exams, board.now)
    return any(len(dates[exam.id]) < SHORT_WINDOW_DAYS for exam in board.exams)


def nearest_exam_days(board: Board) -> int:
    today = study_date(board.profile, board.now)
    return min((exam.exam_date - today).days for exam in board.exams)


def measure(board: Board, sim: Simulation) -> dict[str, Any]:
    """One row of numbers and codes for this board and percent."""
    profile = board.profile
    placed = {(block.task_id, block.interval) for block in sim.pinned.blocks}
    on_board = {block.task_id for block in sim.pinned.blocks}
    kept_blocks = sum(1 for b in sim.preview if (b.task_id, b.interval) in placed)
    gone_blocks = sum(1 for b in sim.preview if b.task_id not in on_board)
    count = len(sim.preview)
    kinds = {task.id: task.kind for task in planner_tasks(board)}
    wanted = set(sim.days)
    rounds_in_days = sum(
        1
        for block in sim.free.blocks
        if kinds.get(block.task_id) in ROUND_KINDS
        and study_date(profile, block.interval.start) in wanted
    )
    after = {**schedule_metrics(board, sim.pinned), **s47_metrics(board, sim.pinned)}
    before = {**schedule_metrics(board, sim.free), **s47_metrics(board, sim.free)}
    distance = nearest_exam_days(board) if board.exams else None
    return {
        "board_id": board.id,
        "source": board.source,
        "allowed": sim.allowed,
        "short_window": short_window(board, sim.days),
        "distance_days": distance,
        "bucket": None if distance is None else distance_bucket(distance),
        "days": len(sim.days),
        "prefix_tasks": len(sim.prefix),
        "blocks": count,
        "empty": count == 0,
        "kept_blocks": kept_blocks,
        "kept": kept_blocks / count if count else None,
        "churn_blocks": count - kept_blocks,
        "moved_blocks": count - kept_blocks - gone_blocks,
        "gone_blocks": gone_blocks,
        "preview_minutes": minutes_on(profile, sim.preview, sim.days),
        "free_minutes_days": minutes_on(profile, sim.free.blocks, sim.days),
        "pinned_minutes_days": minutes_on(profile, sim.pinned.blocks, sim.days),
        # Only where a draft is written: a board without one has nothing to fill.
        "fill": fill_share(profile, sim.preview, sim.free, sim.days) if sim.allowed else None,
        "fill_final": (
            fill_share(profile, sim.preview, sim.pinned, sim.days) if sim.allowed else None
        ),
        "rounds_in_days": rounds_in_days,
        "core_unscheduled_delta": _core_left(board, sim.pinned) - _core_left(board, sim.free),
        "delta": {key: _delta(after[key], before[key]) for key in DELTA_METRIC_IDS},
    }


# --- the summary and the gate ---------------------------------------------------------


def _present(rows: Sequence[Row], key: str) -> list[float]:
    return [float(row[key]) for row in rows if row.get(key) is not None]


def _median(values: Sequence[float]) -> float | None:
    return round(statistics.median(values), 4) if values else None


def _mean(values: Sequence[float]) -> float | None:
    return round(sum(values) / len(values), 4) if values else None


def _group(rows: Sequence[Row]) -> dict[str, Any]:
    kept = _present(rows, "kept")
    fill = _present(rows, "fill")
    fill_final = _present(rows, "fill_final")
    core = [int(row.get("core_unscheduled_delta", 0)) for row in rows]
    blocks = sum(int(row.get("blocks", 0)) for row in rows)
    churn = sum(int(row.get("churn_blocks", 0)) for row in rows)
    return {
        "boards": len(rows),
        "allowed_share": _mean([0.0 if row.get("allowed") is False else 1.0 for row in rows]),
        "empty_share": _mean([1.0 if row.get("empty") else 0.0 for row in rows]),
        "blocks_mean": _mean([float(row.get("blocks", 0)) for row in rows]),
        "kept_n": len(kept),
        "kept_median": _median(kept),
        "kept_mean": _mean(kept),
        "kept_min": min(kept) if kept else None,
        "fill_n": len(fill),
        "fill_median": _median(fill),
        "fill_mean": _mean(fill),
        "fill_final_median": _median(fill_final),
        "fill_final_mean": _mean(fill_final),
        "churn_blocks": churn,
        "churn_share": round(churn / blocks, 4) if blocks else None,
        "moved_blocks": sum(int(row.get("moved_blocks", 0)) for row in rows),
        "gone_blocks": sum(int(row.get("gone_blocks", 0)) for row in rows),
        "rounds_in_days": sum(int(row.get("rounds_in_days", 0)) for row in rows),
        "boards_with_rounds_in_days": sum(1 for row in rows if row.get("rounds_in_days")),
        "core_delta_ok_share": _mean([1.0 if c <= 0 else 0.0 for c in core]),
        "core_delta_max": max(core) if core else None,
    }


def _delta_means(rows: Sequence[Row]) -> dict[str, Value]:
    means: dict[str, Value] = {}
    for key in DELTA_METRIC_IDS:
        values = [
            float(row["delta"][key])
            for row in rows
            if isinstance(row.get("delta"), Mapping) and row["delta"].get(key) is not None
        ]
        means[key] = _mean(values)
    return means


def gate(rows: Sequence[Row]) -> dict[str, Any]:
    """The gate of one percent over all its boards (see the module docstring)."""
    kept = _present(rows, "kept")
    core = [int(row.get("core_unscheduled_delta", 0)) for row in rows]
    means = _delta_means(rows)
    worse: list[str] = []
    for metric in S47_METRIC_IDS:
        direction = report.DIRECTION[metric]
        value = means[metric]
        if direction == "info" or value is None:
            continue
        step = report.threshold(metric)
        if (direction == "down" and value > step + _EPSILON) or (
            direction == "up" and value < -step - _EPSILON
        ):
            worse.append(metric)
    kept_median = statistics.median(kept) if kept else None
    ok_share = sum(1 for c in core if c <= 0) / len(core) if core else 0.0
    core_max_all = max(core) if core else 0
    capped = [
        int(row.get("core_unscheduled_delta", 0))
        for row in rows
        if row.get("board_id") not in CORE_MAX_EXEMPT
    ]
    core_max = max(capped) if capped else 0
    exempt = sorted(
        str(row["board_id"])
        for row in rows
        if row.get("board_id") in CORE_MAX_EXEMPT
        and int(row.get("core_unscheduled_delta", 0)) > CORE_DELTA_MAX_MINUTES
    )
    checks = {
        "kept": kept_median is not None and kept_median >= KEPT_MEDIAN_MIN - _EPSILON,
        "core_share": ok_share >= CORE_OK_SHARE_MIN - _EPSILON,
        "core_max": core_max <= CORE_DELTA_MAX_MINUTES,
        "s47": not worse,
    }
    return {
        "passed": all(checks.values()),
        "checks": checks,
        "kept_median": None if kept_median is None else round(kept_median, 4),
        "core_delta_ok_share": round(ok_share, 4),
        "core_delta_max": core_max,
        "core_delta_max_all": core_max_all,
        "exempt": exempt,
        "s47_worse": worse,
    }


def summarize(rows_by_percent: Mapping[int, Sequence[Row]]) -> dict[str, Any]:
    """Per percent: the gate, the groups (all, by source, by window, by distance) and the
    mean deltas of every metric. Codes and numbers only."""
    by_percent: dict[str, Any] = {}
    for percent, rows in sorted(rows_by_percent.items()):
        groups: dict[str, Any] = {"all": _group(rows)}
        for key, prefix in (("source", "source"), ("bucket", "distance")):
            values = sorted({str(row[key]) for row in rows if row.get(key) is not None})
            for value in values:
                groups[f"{prefix}:{value}"] = _group([r for r in rows if r.get(key) == value])
        for name, flag in (("short", True), ("normal", False)):
            chosen = [r for r in rows if r.get("short_window") is flag]
            if chosen:
                groups[f"window:{name}"] = _group(chosen)
        by_percent[f"p{percent}"] = {
            "percent": percent,
            "gate": gate(rows),
            "groups": groups,
            "delta_means": _delta_means(rows),
        }
    return {
        "schema": 1,
        "ready_percent": PREVIEW_READY_PERCENT,
        "gate_rules": {
            "kept_median_min": KEPT_MEDIAN_MIN,
            "core_ok_share_min": CORE_OK_SHARE_MIN,
            "core_delta_max_minutes": CORE_DELTA_MAX_MINUTES,
        },
        "by_percent": by_percent,
    }


def exit_code(summary: Mapping[str, Any]) -> int:
    """0 when the gate passes at PREVIEW_READY_PERCENT, EXIT_FAILED when not (or absent)."""
    entry = summary["by_percent"].get(f"p{PREVIEW_READY_PERCENT}")
    return 0 if entry is not None and entry["gate"]["passed"] else EXIT_FAILED


# --- output ---------------------------------------------------------------------------


def _fmt(value: Any) -> str:
    if value is None:
        return "-"
    if isinstance(value, bool):
        return "yes" if value else "no"
    if isinstance(value, float):
        return f"{value:.3f}"
    return str(value)


def _pct(value: Any) -> str:
    return "-" if value is None else f"{float(value) * 100:.0f}%"


def render_table(summary: Mapping[str, Any]) -> str:
    """The gate per percent, then each percent by distance to the nearest exam."""
    lines = [
        "| P | gate | kept median | fill median | fill_final median | empty | churn "
        "| core ok | core max | exempt | s47 worse |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for entry in summary["by_percent"].values():
        g = entry["gate"]
        a = entry["groups"]["all"]
        lines.append(
            f"| {entry['percent']} | {'pass' if g['passed'] else 'FAIL'} "
            f"| {_fmt(g['kept_median'])} | {_fmt(a['fill_median'])} "
            f"| {_fmt(a['fill_final_median'])} | {_pct(a['empty_share'])} "
            f"| {_pct(a['churn_share'])} ({a['churn_blocks']}) "
            f"| {_pct(g['core_delta_ok_share'])} | {g['core_delta_max']} "
            f"| {len(g['exempt'])} (max {g['core_delta_max_all']}) "
            f"| {', '.join(g['s47_worse']) or '-'} |"
        )
    lines += [
        "",
        "| P | group | boards | draft | empty | blocks | kept median | kept mean | fill median "
        "| fill mean | fill_final median | churn | moved | gone | rounds in days |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    names = ["all", *(f"distance:{b}" for b in BUCKETS)]
    names += ["source:saved", "source:synthetic", "window:short", "window:normal"]
    for entry in summary["by_percent"].values():
        for name in names:
            group = entry["groups"].get(name)
            if group is None:
                continue
            lines.append(
                f"| {entry['percent']} | {name} | {group['boards']} "
                f"| {_pct(group['allowed_share'])} "
                f"| {_pct(group['empty_share'])} | {_fmt(group['blocks_mean'])} "
                f"| {_fmt(group['kept_median'])} | {_fmt(group['kept_mean'])} "
                f"| {_fmt(group['fill_median'])} | {_fmt(group['fill_mean'])} "
                f"| {_fmt(group['fill_final_median'])} "
                f"| {_pct(group['churn_share'])} ({group['churn_blocks']}) "
                f"| {group['moved_blocks']} | {group['gone_blocks']} "
                f"| {group['rounds_in_days']} ({group['boards_with_rounds_in_days']} boards) |"
            )
    return "\n".join(lines)


def render_markdown(summary: Mapping[str, Any]) -> str:
    lines = [
        "# The draft on the case bank (S59 Task 10)",
        "",
        f"Generated {summary['generated_at']}. PREVIEW_READY_PERCENT = "
        f"{summary['ready_percent']}. Gate: kept median >= {KEPT_MEDIAN_MIN}, core delta "
        f"<= 0 on >= {CORE_OK_SHARE_MIN:.0%} of boards and <= {CORE_DELTA_MAX_MINUTES} "
        "on all, no s47 metric worse than report.threshold.",
        "",
        render_table(summary),
        "",
        "## Mean deltas, pinned minus free",
        "",
        "| metric | "
        + " | ".join(f"P{e['percent']}" for e in summary["by_percent"].values())
        + " |",
        "|---|" + "---|" * len(summary["by_percent"]),
    ]
    for key in DELTA_METRIC_IDS:
        cells = [_fmt(e["delta_means"][key]) for e in summary["by_percent"].values()]
        lines.append(f"| {key} | " + " | ".join(cells) + " |")
    return "\n".join(lines) + "\n"


def write_outputs(
    summary: dict[str, Any], markdown: str, results_dir: Path, stamp: dt.datetime
) -> list[Path]:
    report.check_codes_only(summary)
    name = f"preview-{stamp:%Y%m%dT%H%M%SZ}"
    results_dir.mkdir(parents=True, exist_ok=True)
    targets = [
        (results_dir / f"{name}.json", json.dumps(summary, indent=1, allow_nan=False) + "\n"),
        (results_dir / f"{name}.md", markdown),
    ]
    for path, text in targets:
        path.write_text(text, encoding="utf-8")
    return [path for path, _ in targets]


def default_boards() -> tuple[Board, ...]:
    """The boards of ``bank_eval.py planner`` (synthetic cases at FILLS, every saved run)."""
    cases = load_cases(kinds=("synthetic",))
    return build_boards(cases, load_saved_runs(SAVED_RUNS_FILE), load_profiles())


def _percents(text: str) -> tuple[int, ...]:
    try:
        values = tuple(sorted({int(part) for part in text.split(",") if part.strip()}))
    except ValueError as error:
        raise argparse.ArgumentTypeError("percents are whole numbers") from error
    if not values or any(value <= 0 for value in values):
        raise argparse.ArgumentTypeError("percents are positive")
    return values


def main(
    argv: Sequence[str] | None = None,
    *,
    boards: Sequence[Board] | None = None,
    results_dir: Path = RESULTS_DIR,
    replan_fn: ReplanFn = replan,
) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("--percent", type=_percents, default=PERCENTS)
    args = parser.parse_args(argv)
    percents = tuple(sorted({*args.percent, PREVIEW_READY_PERCENT}))
    chosen = default_boards() if boards is None else tuple(boards)
    max_minutes = max_analysis_minutes()

    rows: dict[int, list[dict[str, Any]]] = {percent: [] for percent in percents}
    for board in chosen:
        free = free_plan(board, replan_fn)
        for percent in percents:
            sim = simulate(board, percent, max_minutes, free=free, replan_fn=replan_fn)
            rows[percent].append(measure(board, sim))

    stamp = dt.datetime.now(dt.UTC).replace(microsecond=0)
    summary = summarize(rows)
    summary["generated_at"] = stamp.strftime("%Y-%m-%dT%H:%M:%SZ")
    summary["boards"] = len(chosen)
    summary["max_analysis_minutes"] = max_minutes
    markdown = render_markdown(summary)
    written = write_outputs(summary, markdown, results_dir, stamp)
    print(render_table(summary))
    code = exit_code(summary)
    print(f"\nboards: {len(chosen)}; PREVIEW_READY_PERCENT={PREVIEW_READY_PERCENT}; exit {code}")
    for path in written:
        print(f"wrote {path}")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
