"""Placement dump: every PlanResult the planner gives on a fixed set of boards, to compare two
versions of the code (S47 Task 20: speed with no change in the result).

Usage, from api/:
    uv run python eval/placement_dump.py [--boards 200] [--bank 120] [--students 12] OUT.pickle
    uv run python eval/placement_dump.py --compare A.pickle B.pickle

The plan_eval boards (``board_rngs(seed, no)``): ``plan``; ``replan`` of its result; ``replan``
two days later with the first day's blocks missed; ``place_task`` of the first missed task; and
``free_time`` of 120 minutes. With ``--bank N``, every second board of the case bank up to N
boards: ``plan`` and the two missed-day probes as the bank runs them. With ``--students N``
(12 by default with ``--bank``), N fixed student periods (behaviours ``typical`` and
``struggling``), every ``plan``, ``replan`` and ``place_task`` they make, in order.

Each result is kept whole and in its order: the blocks (task, start, end, part_index,
part_count, block_id, pinned, why), removed, the report (task, minutes, reason, blocked_by),
the shortfalls and the fallback. ``--compare`` prints the first board that differs and the
field, and exits 1; 0 when the dumps are the same. The output holds ids and numbers only, and
belongs outside git.
"""

import argparse
import datetime as dt
import importlib
import pickle
import sys
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import replace
from pathlib import Path
from typing import Any

# Running a file puts its own folder on sys.path, not api/; add api/ so that `app` imports.
API_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(API_DIR))

from app.domain.planner import (  # noqa: E402
    BlockStatus,
    ExistingBlock,
    FreeTimeResult,
    PlannedBlock,
    PlanResult,
    free_time,
    place_task,
)
from eval import plan_eval  # noqa: E402
from eval.bank import report, students  # noqa: E402
from eval.bank.boards import planner_tasks  # noqa: E402
from eval.bank.paths import SAVED_RUNS_FILE  # noqa: E402

# The module, not the function the package exports under the same name.
planner: Any = importlib.import_module("app.domain.planner.plan")

Dump = dict[str, tuple[Any, ...]]
STUDENT_BEHAVIORS = ("typical", "struggling")
FIELDS = ("blocks", "removed", "unscheduled", "shortfalls", "fallback")


def _why_key(block: PlannedBlock) -> tuple[Any, ...] | None:
    if block.why is None:
        return None
    return (str(block.why.code), block.why.round, block.why.days, block.why.layer)


def result_key(result: PlanResult) -> tuple[Any, ...]:
    """The whole result, in its order: ids as text, the why as a tuple."""
    return (
        tuple(
            (
                str(block.task_id),
                block.interval.start.isoformat(),
                block.interval.end.isoformat(),
                block.part_index,
                block.part_count,
                None if block.block_id is None else str(block.block_id),
                block.pinned,
                _why_key(block),
            )
            for block in result.blocks
        ),
        tuple(str(block_id) for block_id in result.removed),
        tuple(
            (
                str(item.task_id),
                item.minutes,
                str(item.reason),
                None if item.blocked_by is None else str(item.blocked_by),
            )
            for item in result.unscheduled
        ),
        tuple((str(item.exam_id), item.minutes, item.daily_minutes) for item in result.shortfalls),
        None if result.fallback is None else str(result.fallback),
    )


def _free_key(result: FreeTimeResult) -> tuple[Any, ...]:
    return (
        tuple(
            (
                str(block.task_id),
                block.interval.start.isoformat(),
                block.interval.end.isoformat(),
                block.part_index,
                block.part_count,
                None if block.block_id is None else str(block.block_id),
                block.pinned,
                _why_key(block),
            )
            for block in result.blocks
        ),
        tuple(str(block_id) for block_id in result.removed),
        tuple(str(task_id) for task_id in result.placed),
        (result.session.start.isoformat(), result.session.end.isoformat()),
        None if result.failure is None else str(result.failure),
    )


def _plan_eval_board(board: plan_eval.Board, no: int) -> tuple[Any, ...]:
    r1 = planner.plan(board.profile, board.exams, board.tasks, (), plan_eval.NOW)
    e1 = plan_eval._existing(r1.blocks, no)
    r2 = planner.replan(board.profile, board.exams, board.tasks, e1, plan_eval.NOW)
    later = plan_eval.NOW + dt.timedelta(days=2)
    first = min((block.interval.start for block in e1), default=None)
    e3: list[ExistingBlock] = [
        replace(block, status=BlockStatus.MISSED)
        if first is not None and block.interval.start.date() == first.date()
        else block
        for block in e1
    ]
    r3 = planner.replan(board.profile, board.exams, board.tasks, e3, later)
    missed = [block for block in e3 if block.status is BlockStatus.MISSED]
    p3 = (
        result_key(
            place_task(board.profile, board.exams, board.tasks, e3, missed[0].task_id, later)
        )
        if missed
        else None
    )
    free = free_time(
        board.profile, board.exams, board.tasks, e1, plan_eval.NOW + dt.timedelta(hours=3), 120
    )
    return (result_key(r1), result_key(r2), result_key(r3), p3, _free_key(free))


@contextmanager
def _recording(calls: list[tuple[Any, ...]]) -> Iterator[None]:
    """Every plan, replan and place_task the students module makes goes to calls."""
    originals = {name: getattr(students, name) for name in ("plan", "replan", "place_task")}

    def recorder(name: str, call: Callable[..., PlanResult]) -> Callable[..., PlanResult]:
        def wrapped(*args: Any, **kwargs: Any) -> PlanResult:
            result = call(*args, **kwargs)
            calls.append((name, result_key(result)))
            return result

        return wrapped

    for name, call in originals.items():
        setattr(students, name, recorder(name, call))
    try:
        yield
    finally:
        for name, call in originals.items():
            setattr(students, name, call)


def dump(
    *,
    boards: int,
    bank: int,
    student_periods: int,
    seed: int = 1,
    runs: Sequence[plan_eval.Run] | None = None,
    results_dir: Path = plan_eval.RESULTS_DIR,
) -> Dump:
    """The dump: board key -> what the planner gave on it (see the module docstring)."""
    out: Dump = {}
    loaded = plan_eval.load_runs(results_dir) if runs is None and boards else (runs or [])
    for no in range(boards):
        board_rng, _ = plan_eval.board_rngs(seed, no)
        board = plan_eval.make_board(no, board_rng, loaded)
        if board.tasks:
            out[f"plan_eval:{no}"] = _plan_eval_board(board, no)
    if not bank and not student_periods:
        return out
    from eval.bank_eval import _inputs, _student_boards  # the bank only when asked

    _, _, _, all_boards = _inputs(quick=False, saved_path=SAVED_RUNS_FILE)
    for board in all_boards[::2][:bank]:
        result = planner.plan(board.profile, board.exams, planner_tasks(board), (), board.now)
        probes: list[tuple[Any, ...]] = []
        with _recording(probes):
            for which in ("first", "mid"):
                students.missed_day_probe(board, result, which)
        out[f"bank:{board.id}"] = (result_key(result), tuple(probes))
    if student_periods:
        behaviors = [b for b in students.BEHAVIORS if b.id in STUDENT_BEHAVIORS]
        pairs = sorted(
            ((board, behavior) for board in _student_boards(all_boards) for behavior in behaviors),
            key=lambda pair: (pair[0].id, pair[1].id),
        )
        for index in report.sample_indexes(len(pairs), student_periods):
            board, behavior = pairs[index]
            calls: list[tuple[Any, ...]] = []
            with _recording(calls):
                try:
                    students.simulate_period(
                        board, behavior, seed=f"{seed}/{board.id}/{behavior.id}/0"
                    )
                    calls.append(("ok",))
                except ValueError:
                    calls.append(("value_error",))
            out[f"student:{board.id}:{behavior.id}"] = tuple(calls)
    return out


def first_difference(a: Dump, b: Dump) -> str | None:
    """None when the dumps are the same; else the first board that differs, and where."""
    if a.keys() != b.keys():
        only_a = sorted(a.keys() - b.keys())[:3]
        only_b = sorted(b.keys() - a.keys())[:3]
        return f"boards differ: only in A {only_a}, only in B {only_b}"
    for key in a:
        if a[key] == b[key]:
            continue
        return f"{key}: {_where(a[key], b[key])}"
    return None


def _where(a: Any, b: Any, path: str = "") -> str:
    """The path of the first difference inside two nested tuples, named by field when the
    level is a result."""
    if isinstance(a, tuple) and isinstance(b, tuple):
        is_result = len(a) == len(FIELDS) == len(b) and all(
            isinstance(x, tuple | str | type(None)) for x in a
        )
        if len(a) != len(b):
            return f"{path or 'value'}: length {len(a)} != {len(b)}"
        for index, (x, y) in enumerate(zip(a, b, strict=True)):
            if x != y:
                name = FIELDS[index] if is_result else str(index)
                return _where(x, y, f"{path}/{name}")
    return f"{path or 'value'}: {a!r} != {b!r}"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Placement dump (S47 Task 20).")
    parser.add_argument("--boards", type=int, default=200)
    parser.add_argument("--bank", type=int, default=0)
    parser.add_argument(
        "--students", type=int, default=None, help="student periods (12 with --bank, else 0)"
    )
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--results-dir", type=Path, default=plan_eval.RESULTS_DIR)
    parser.add_argument("--compare", nargs=2, type=Path, metavar=("A", "B"))
    parser.add_argument("out", nargs="?", type=Path)
    args = parser.parse_args(argv)
    if args.compare is not None:
        a, b = (pickle.loads(path.read_bytes()) for path in args.compare)  # noqa: S301 - our own dumps
        difference = first_difference(a, b)
        if difference is None:
            print(f"same: {len(a)} boards")
            return 0
        print(f"different: {difference}")
        return 1
    if args.out is None:
        parser.error("give the output file, or --compare A B")
    periods = args.students if args.students is not None else (12 if args.bank else 0)
    out = dump(
        boards=args.boards,
        bank=args.bank,
        student_periods=periods,
        seed=args.seed,
        results_dir=args.results_dir,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(pickle.dumps(out))
    print(f"{len(out)} boards dumped to {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
