"""Analysis latency eval: when does the stream start, when do the first tasks arrive (S61).

Usage, from api/:
    uv run python eval/latency_eval.py [--models a,b] [--cases x,y] [--efforts low,medium]
    uv run python eval/latency_eval.py --run --max-usd 1 [--parallel] [--efforts medium]
    uv run python eval/latency_eval.py analyze [--results-dir eval/results]

Without --run it makes no network call and needs no key: it prints the per-case estimate and
one summary line. With --run it needs ANTHROPIC_API_KEY in api/.env, runs each (model, effort,
case) once, and writes the full results, titles included, to eval/results/latency/
(git-ignored). The screen shows numbers and codes only: never a title, the material, the
prompt or the model's output. Times are seconds from the moment before run_analysis.
"""

import argparse
import dataclasses
import datetime as dt
import json
import sys
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

# Running a file puts its own folder on sys.path, not api/; add api/ so that `app` imports.
API_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(API_DIR))

import anthropic  # noqa: E402

from app.ai.client import AnthropicAnalysisClient, Usage  # noqa: E402
from app.services.analysis import AnalysisFailed, run_analysis  # noqa: E402
from eval import analysis_eval  # noqa: E402
from eval.analysis_eval import (  # noqa: E402
    RESULTS_DIR,
    SAFETY,
    Prepared,
    load_settings,
    prepare,
    usage_usd,
)
from eval.latency_metrics import (  # noqa: E402
    analyze_results,
    early_stability,
    field_shares,
    summarize,
    time_to_cumulative,
)
from eval.latency_stream import StreamObserver  # noqa: E402

EVAL_DIR = Path(__file__).resolve().parent
LATENCY_DIR = RESULTS_DIR / "latency"
EFFORTS = ("low", "medium", "high", "xhigh", "max")

# (model, effort, observer, response hook) -> a client that reports to the observer.
ClientFactory = Callable[[str, str, StreamObserver, Callable[[Any], None]], Any]


def _num(value: float | None, digits: int = 1) -> str:
    return "-" if value is None else f"{value:.{digits}f}"


def _pct(value: float | None) -> str:
    return "-" if value is None else f"{round(value * 100)}%"


def short_model(model: str) -> str:
    return model.removeprefix("claude-")


def make_client_factory(settings: Any, api_key: str) -> ClientFactory:
    def factory(
        model: str, effort: str, observer: StreamObserver, on_response: Callable[[Any], None]
    ) -> Any:
        return AnthropicAnalysisClient(
            api_key=api_key,
            model=model,
            effort=effort,
            max_tokens=settings.ai_analysis_max_tokens,
            timeout=settings.ai_timeout_seconds,
            http_client=anthropic.DefaultHttpxClient(event_hooks={"response": [on_response]}),
            max_retries=settings.ai_max_retries,
            on_event=observer,
        )

    return factory


def run_case(
    item: Prepared,
    model: str,
    effort: str,
    price: dict[str, float],
    client_factory: ClientFactory,
    *,
    stable_n: int = 5,
    first_days_minutes: int = 240,
) -> dict[str, Any]:
    """One analysis call, timed. Never raises: a failure becomes a record with ``ok`` False."""
    estimate = item.estimate_usd(price)
    record: dict[str, Any] = {
        "case": item.case_id,
        "model": model,
        "effort": effort,
        "estimate_usd": estimate,
        "budget": item.budget,
    }
    observer = StreamObserver()
    rate_limited = [0]

    def on_response(response: Any) -> None:
        if getattr(response, "status_code", None) == 429:
            rate_limited[0] += 1

    usage: tuple[Usage, ...] = ()
    final_tasks: list[dict[str, Any]] | None = None
    started = time.perf_counter()
    try:
        client = client_factory(model, effort, observer, on_response)
        observer.start()
        started = time.perf_counter()
        draft = run_analysis(client, item.request, materials=item.kinds, budget=item.budget)
        seconds = time.perf_counter() - started
        usage = draft.usage
        final_tasks = [t.model_dump() for t in draft.output.tasks]
        output = {
            "topics": [t.model_dump() for t in draft.output.topics],
            "tasks": final_tasks,
            "gaps": [g.model_dump() for g in draft.output.gaps],
        }
        record |= {
            "ok": True,
            **output,
            "dropped": list(draft.dropped),
            "minutes": draft.total_minutes,
            "shares": field_shares(output),
        }
    except AnalysisFailed as failed:
        usage = failed.usage
        record |= {"ok": False, "code": failed.code, "retry": failed.retry}
        seconds = time.perf_counter() - started
    except Exception as error:  # a bug in the eval or the core: the class name only
        record |= {"ok": False, "code": f"crash:{type(error).__name__}"}
        seconds = time.perf_counter() - started

    first = observer.attempts[0] if observer.attempts else None
    streamed = [dataclasses.asdict(t) for t in first.tasks] if first else []
    record |= {
        "attempts": len(usage),
        "retried": len(usage) > 1,
        "seconds": seconds,
        "usage": [u.__dict__ for u in usage],
        "cost_usd": sum(usage_usd(price, u) for u in usage),
        "output_tokens": sum(u.output_tokens for u in usage),
        "rate_limit_429": rate_limited[0],
        "t_first_event": first.t_first_event if first else None,
        "t_text_start": first.t_text_start if first else None,
        "t_end": first.t_end if first else None,
        "thinking_seen": first.thinking_seen if first else False,
        "tasks_stream": streamed,
        "t_first_task": streamed[0]["t"] if streamed else None,
        "t_first_days": time_to_cumulative(streamed, first_days_minutes),
        "stability": early_stability(streamed, final_tasks, stable_n),
    }
    return record


def case_line(record: dict[str, Any]) -> str:
    stability = record.get("stability")
    stable = "-" if not stability else f"{stability['kept']}/{stability['compared']}"
    shares = record.get("shares") or {}
    status = "ok" if record.get("ok") else f"failed:{record.get('code')}"
    tokens_in = sum(u["input_tokens"] for u in record["usage"])
    ok = record.get("ok")
    return (
        f"{short_model(record['model'])} {record['effort']} {record['case']}: {status} "
        f"attempts={record['attempts']} first_event={_num(record['t_first_event'])} "
        f"text_start={_num(record['t_text_start'])} first_task={_num(record['t_first_task'])} "
        f"first_days={_num(record['t_first_days'])} total={_num(record['seconds'])} "
        f"tasks={len(record['tasks']) if ok else '-'} "
        f"topics={len(record['topics']) if ok else '-'} "
        f"minutes={record['minutes'] if ok else '-'}/{record['budget']} stable={stable} "
        f"reason={_pct(shares.get('reason'))} evidence={_pct(shares.get('evidence'))} "
        f"429={record['rate_limit_429']} tokens={tokens_in}/{record['output_tokens']} "
        f"cost={record['cost_usd']:.2f}"
    )


def run_group(
    items: list[Prepared],
    model: str,
    effort: str,
    price: dict[str, float],
    client_factory: ClientFactory,
    *,
    parallel: bool,
    stable_n: int,
    first_days_minutes: int,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """The cases of one (model, effort), together or one after another, and the group's timing."""

    def one(item: Prepared) -> dict[str, Any]:
        return run_case(
            item,
            model,
            effort,
            price,
            client_factory,
            stable_n=stable_n,
            first_days_minutes=first_days_minutes,
        )

    started = time.perf_counter()
    if parallel and items:
        with ThreadPoolExecutor(max_workers=len(items)) as pool:
            records = list(pool.map(one, items))
    else:
        records = [one(item) for item in items]
    wall = time.perf_counter() - started
    individual = sum(r["seconds"] for r in records)
    if not parallel:
        wall = individual
    timing: dict[str, Any] = {
        "model": model,
        "effort": effort,
        "wall": wall,
        "sum_individual": individual,
        "speedup": individual / wall if parallel and wall > 0 else None,
        "rate_limit_429": sum(r["rate_limit_429"] for r in records),
    }
    return records, timing


def timing_line(timing: dict[str, Any]) -> str:
    speedup = "" if timing["speedup"] is None else f" speedup={timing['speedup']:.2f}"
    return (
        f"parallel effort={timing['effort']}: wall={timing['wall']:.1f} "
        f"sum_individual={timing['sum_individual']:.1f}{speedup} "
        f"rate_limit_429={timing['rate_limit_429']}"
    )


def _range(values: list[float]) -> str:
    if not values:
        return "-"
    s = summarize(values)
    return f"{s['median']:.1f} ({s['min']:.1f}-{s['max']:.1f})"


def _mean(values: list[float]) -> float:
    return summarize(values)["mean"]


def render_markdown(
    stamp: str,
    models: list[str],
    efforts: list[str],
    parallel: bool,
    results: list[dict[str, Any]],
    timings: list[dict[str, Any]],
) -> str:
    lines = [
        "# Analysis latency",
        "",
        f"- date: {stamp}",
        f"- models: {', '.join(models)}",
        f"- efforts: {', '.join(efforts)}",
        f"- parallel: {'yes' if parallel else 'no'}",
        "",
        "Times are seconds from the start of the call; cells are median (min-max) over the "
        "successful calls only; `-` means no successful call.",
        "",
        "| model | effort | cases | failed | first event | text start | first task | first days "
        "| total | topics | tasks | minutes/budget | second attempt | stable | reason | evidence "
        "| gaps | cost |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- "
        "| --- | --- | --- | --- |",
    ]
    for model in models:
        for effort in efforts:
            rows = [r for r in results if r["model"] == model and r["effort"] == effort]
            if not rows:
                continue
            ok = [r for r in rows if r.get("ok")]

            def vals(key: str, source: list[dict[str, Any]] = ok) -> list[float]:
                return [r[key] for r in source if r.get(key) is not None]

            def avg(values: list[float], fmt: str = "{:.1f}") -> str:
                return fmt.format(_mean(values)) if values else "-"

            def pct(values: list[float]) -> str:
                return _pct(_mean(values)) if values else "-"

            kept = sum(r["stability"]["kept"] for r in ok if r.get("stability"))
            compared = sum(r["stability"]["compared"] for r in ok if r.get("stability"))
            share = [r["shares"] for r in ok if r.get("shares")]
            ratio = [r["minutes"] / r["budget"] for r in ok if r["budget"]]
            lines.append(
                f"| {short_model(model)} | {effort} | {len(ok)}/{len(rows)} "
                f"| {len(rows) - len(ok)} "
                f"| {_range(vals('t_first_event'))} | {_range(vals('t_text_start'))} "
                f"| {_range(vals('t_first_task'))} | {_range(vals('t_first_days'))} "
                f"| {_range(vals('seconds'))} "
                f"| {avg([len(r['topics']) for r in ok])} "
                f"| {avg([len(r['tasks']) for r in ok])} "
                f"| {avg(ratio, '{:.2f}')} "
                f"| {_pct(_mean([1.0 if r['retried'] else 0.0 for r in rows]))} "
                f"| {kept}/{compared} "
                f"| {pct([s['reason'] for s in share])} "
                f"| {pct([s['evidence'] for s in share])} "
                f"| {pct([s['gaps'] for s in share])} "
                f"| {sum(r['cost_usd'] for r in rows):.2f} |"
            )
    if parallel:
        lines += [
            "",
            "| model | effort | wall | sum individual | speedup | 429 |",
            "| --- | --- | --- | --- | --- | --- |",
        ]
        for t in timings:
            lines.append(
                f"| {short_model(t['model'])} | {t['effort']} | {t['wall']:.1f} "
                f"| {t['sum_individual']:.1f} | {_num(t['speedup'], 2)} | {t['rate_limit_429']} |"
            )
    return "\n".join(lines) + "\n"


def write_reports(
    out_dir: Path,
    models: list[str],
    efforts: list[str],
    parallel: bool,
    results: list[dict[str, Any]],
    timings: list[dict[str, Any]],
    stamp: str | None = None,
) -> Path:
    """Write (or overwrite, when the same stamp is passed again) the JSON and markdown pair."""
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = stamp or dt.datetime.now(dt.UTC).strftime("%Y%m%dT%H%M%SZ")
    path = out_dir / f"{stamp}-latency.json"
    # `model` and `results` keep the shape that `analyze` reads.
    payload = {
        "model": models[0] if len(models) == 1 else ",".join(models),
        "models": models,
        "efforts": efforts,
        "parallel": parallel,
        "wall_seconds": {f"{t['model']}:{t['effort']}": t for t in timings},
        "results": results,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    path.with_suffix(".md").write_text(
        render_markdown(stamp, models, efforts, parallel, results, timings), encoding="utf-8"
    )
    return path


def print_analysis(rows: list[dict[str, Any]]) -> None:
    for row in rows:
        label = "summary" if row["kind"] == "summary" else row["case"]
        print(
            f"{row['file']} {row['model']} {label}: reason={_pct(row['reason'])} "
            f"evidence={_pct(row['evidence'])} gaps={_pct(row['gaps'])} "
            f"other={_pct(row['other'])} chars={int(row['chars'])}"
        )


def _csv(value: str) -> list[str]:
    return [part for part in value.split(",") if part]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--models", default="claude-sonnet-5-5")
    parser.add_argument("--cases", help="comma-separated case ids; default: all")
    parser.add_argument("--efforts", default="medium", help=",".join(EFFORTS))
    parser.add_argument("--run", action="store_true", help="make real calls (needs a key)")
    parser.add_argument("--parallel", action="store_true", help="the cases of an effort at once")
    parser.add_argument("--max-usd", type=float, default=1.0)
    parser.add_argument("--stable-n", type=int, default=5)
    parser.add_argument("--first-days-minutes", type=int, default=240)
    parser.add_argument("--materials-dir", default=str(analysis_eval.MATERIALS_DIR))
    parser.add_argument("--out-dir", default=str(LATENCY_DIR))
    sub = parser.add_subparsers(dest="command")
    analyze = sub.add_parser("analyze", help="field shares of saved results")
    analyze.add_argument("--results-dir", default=str(RESULTS_DIR))
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "analyze":
        print_analysis(analyze_results(Path(args.results_dir)))
        return 0

    prices: dict[str, dict[str, float]] = json.loads((EVAL_DIR / "models.json").read_text())
    models = _csv(args.models)
    unknown = [m for m in models if m not in prices]
    if unknown or not models:
        print(f"unknown model(s) {','.join(unknown)}: add a price to eval/models.json")
        return 2
    efforts = list(dict.fromkeys(_csv(args.efforts)))
    if not efforts or any(e not in EFFORTS for e in efforts):
        print(f"efforts must come from {','.join(EFFORTS)}")
        return 2
    cases: list[dict[str, Any]] = json.loads((EVAL_DIR / "analysis_cases.json").read_text())
    if args.cases:
        wanted = _csv(args.cases)
        cases = [c for c in cases if c["id"] in wanted]
        if len(cases) != len(wanted):
            print("unknown case id")
            return 2

    settings = load_settings()
    api_key = ""
    if args.run:
        if settings.anthropic_api_key is None:
            print("ANTHROPIC_API_KEY is not set in api/.env")
            return 2
        api_key = settings.anthropic_api_key.get_secret_value()

    analysis_eval.MATERIALS_DIR = Path(args.materials_dir)
    prepared = [prepare(case, settings) for case in cases]
    analysis_eval.print_estimate(prepared, {m: prices[m] for m in models})
    total = sum(item.estimate_usd(prices[m]) for m in models for item in prepared) * len(efforts)
    calls = len(prepared) * len(efforts) * len(models)
    print(
        f"latency estimate: cases={len(prepared)} efforts={len(efforts)} calls={calls} "
        f"total_usd={total:.3f} (with retry safety x{SAFETY}: {total * SAFETY:.3f}) "
        f"max_usd={args.max_usd:.2f}"
    )
    if not args.run:
        return 0
    if args.parallel and total * SAFETY > args.max_usd:
        print("parallel run refused: the estimate with safety passes max_usd")
        return 2
    return run_all(args, prepared, models, efforts, prices, make_client_factory(settings, api_key))


def run_all(
    args: argparse.Namespace,
    prepared: list[Prepared],
    models: list[str],
    efforts: list[str],
    prices: dict[str, dict[str, float]],
    client_factory: ClientFactory,
) -> int:
    results: list[dict[str, Any]] = []
    timings: list[dict[str, Any]] = []
    spent = 0.0
    stamp = dt.datetime.now(dt.UTC).strftime("%Y%m%dT%H%M%SZ")
    out_dir = Path(args.out_dir)

    def save() -> Path:
        return write_reports(out_dir, models, efforts, args.parallel, results, timings, stamp)

    try:
        for model in models:
            for effort in efforts:
                if not args.parallel:
                    # Sequential: stop before a case that could pass the ceiling.
                    group: list[dict[str, Any]] = []
                    for item in prepared:
                        estimate = item.estimate_usd(prices[model])
                        if spent + estimate * SAFETY > args.max_usd:
                            print(
                                f"{short_model(model)} {effort} {item.case_id}: skipped, "
                                f"spent={spent:.3f} estimate={estimate:.3f} "
                                f"max_usd={args.max_usd:.2f}"
                            )
                            continue
                        records, timing = run_group(
                            [item],
                            model,
                            effort,
                            prices[model],
                            client_factory,
                            parallel=False,
                            stable_n=args.stable_n,
                            first_days_minutes=args.first_days_minutes,
                        )
                        spent += records[0]["cost_usd"]
                        results.extend(records)
                        group.append(timing)
                        print(case_line(records[0]))
                    merged = _merge(model, effort, group)
                    timings.append(merged)
                    print(timing_line(merged))
                else:
                    records, timing = run_group(
                        prepared,
                        model,
                        effort,
                        prices[model],
                        client_factory,
                        parallel=True,
                        stable_n=args.stable_n,
                        first_days_minutes=args.first_days_minutes,
                    )
                    spent += sum(r["cost_usd"] for r in records)
                    results.extend(records)
                    timings.append(timing)
                    for record in records:
                        print(case_line(record))
                    print(timing_line(timing))
                save()  # paid results reach the disk after every effort group
    finally:
        # An interrupt or an unexpected error still writes what was collected.
        path = save() if results else None
    print(f"summary: spent_usd={spent:.3f} max_usd={args.max_usd:.2f}")
    if path:
        print(f"results written to {path.name} and {path.with_suffix('.md').name}")
    return 0


def _merge(model: str, effort: str, parts: list[dict[str, Any]]) -> dict[str, Any]:
    wall = sum(p["wall"] for p in parts)
    return {
        "model": model,
        "effort": effort,
        "wall": wall,
        "sum_individual": wall,
        "speedup": None,
        "rate_limit_429": sum(p["rate_limit_429"] for p in parts),
    }


if __name__ == "__main__":
    raise SystemExit(main())
