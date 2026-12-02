"""Tests for the latency CLI: estimate, argument checks, timed runs over a fake transport."""

import importlib
import json
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import anthropic
import httpx2
import pytest

from app.ai.client import AnthropicAnalysisClient
from app.config import Settings
from eval.latency_stream import StreamObserver

# Loaded dynamically so that mypy does not follow into eval/analysis_eval.py (outside the
# project's mypy scope, with a type-ignore its config makes unused).
latency_eval: Any = importlib.import_module("eval.latency_eval")
analysis_eval: Any = importlib.import_module("eval.analysis_eval")
Factory = Callable[..., Any]

KEY = "sk-ant-test-key"
PRICE = {"input": 2.0, "output": 10.0}
HEBREW_TITLES = [f"למידת נושא מספר {n}" for n in range(1, 12)]
TITLES = [*HEBREW_TITLES, "תרגול מסכם", "סימולציית מבחן", "תחקיר הסימולציה"]
PROMPT_WORD = "HACKED"


def _settings() -> Settings:
    return Settings(supabase_url="https://test-ref.supabase.co", _env_file=None)


def _task(key: str, title: str, kind: str, minutes: int, **extra: Any) -> dict[str, Any]:
    return {
        "key": key,
        "title": title,
        "kind": kind,
        "topic_key": extra.pop("topic_key", "T1"),
        "minutes": minutes,
        "focus": 6,
        "depends_on": extra.pop("depends_on", None),
        "material_key": None,
        "reason": "חשוב למבחן",
    }


def good_doc() -> dict[str, Any]:
    tasks = [_task(f"K{i}", t, "learn", 90) for i, t in enumerate(HEBREW_TITLES, start=1)]
    tasks.append(_task("K12", TITLES[11], "practice", 45))
    tasks.append(_task("K13", TITLES[12], "simulation", 120, topic_key=None))
    tasks.append(
        _task("K14", TITLES[13], "simulation_review", 45, topic_key=None, depends_on="K13")
    )
    return {
        "topics": [{"key": "T1", "name": "מכניקה", "weight": 5, "evidence": "מהחומר"}],
        "tasks": tasks,
        "gaps": [{"topic": "אופטיקה", "note": "לא מופיע"}],
    }


def bad_doc() -> dict[str, Any]:
    # Valid shape, but the second title has no Hebrew: validate_analysis rejects it.
    doc = good_doc()
    doc["tasks"] = [doc["tasks"][0], {**doc["tasks"][1], "title": "Latin only"}]
    return doc


def _event(kind: str, data: dict[str, Any]) -> str:
    return f"event: {kind}\ndata: {json.dumps({'type': kind, **data})}\n\n"


def _sse(doc: dict[str, Any]) -> bytes:
    text = json.dumps(doc, ensure_ascii=False)
    # One delta per top-level piece so that tasks close at different moments.
    chunks = [text[i : i + 120] for i in range(0, len(text), 120)]
    message: dict[str, Any] = {
        "id": "msg_1",
        "type": "message",
        "role": "assistant",
        "model": "test-model",
        "content": [],
        "stop_reason": None,
        "stop_sequence": None,
        "usage": {"input_tokens": 120, "output_tokens": 1},
    }
    events = [
        _event("message_start", {"message": message}),
        _event("content_block_start", {"index": 0, "content_block": {"type": "text", "text": ""}}),
        *(
            _event("content_block_delta", {"index": 0, "delta": {"type": "text_delta", "text": c}})
            for c in chunks
        ),
        _event("content_block_stop", {"index": 0}),
        _event(
            "message_delta",
            {
                "delta": {"stop_reason": "end_turn", "stop_sequence": None},
                "usage": {"output_tokens": 42},
            },
        ),
        _event("message_stop", {}),
    ]
    return "".join(events).encode()


def _ok(doc: dict[str, Any]) -> httpx2.Response:
    return httpx2.Response(200, headers={"content-type": "text/event-stream"}, content=_sse(doc))


def factory_for(
    handler: Callable[[httpx2.Request], httpx2.Response], max_retries: int = 0
) -> Factory:
    def factory(
        model: str, effort: str, observer: StreamObserver, on_response: Callable[[Any], None]
    ) -> Any:
        return AnthropicAnalysisClient(
            api_key=KEY,
            model=model,
            effort=effort,
            max_tokens=1000,
            timeout=5.0,
            http_client=anthropic.DefaultHttpxClient(
                transport=httpx2.MockTransport(handler), event_hooks={"response": [on_response]}
            ),
            max_retries=max_retries,
            on_event=observer,
        )

    return factory


def prepared(case_id: str = "no_materials") -> Any:
    cases = json.loads((analysis_eval.EVAL_DIR / "analysis_cases.json").read_text())
    case = next(c for c in cases if c["id"] == case_id)
    return analysis_eval.prepare(case, _settings())


@pytest.fixture(autouse=True)
def _no_real_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setattr(latency_eval, "load_settings", _settings)


def _run_case(handler: Callable[[httpx2.Request], httpx2.Response], **kw: Any) -> Any:
    retries = kw.pop("max_retries", 0)
    return latency_eval.run_case(
        prepared(), "claude-sonnet-5-5", "medium", PRICE, factory_for(handler, retries), **kw
    )


# --- estimate and arguments -------------------------------------------------------------


def test_estimate_without_run_prints_the_summary_line(capsys: pytest.CaptureFixture[str]) -> None:
    code = latency_eval.main(
        ["--cases", "prompt_injection,no_materials", "--efforts", "low,medium"]
    )
    out = capsys.readouterr().out
    assert code == 0
    line = next(x for x in out.splitlines() if x.startswith("latency estimate:"))
    assert "cases=2 efforts=2 calls=4" in line
    assert "(with retry safety x2.2:" in line
    assert "max_usd=1.00" in line


@pytest.mark.parametrize(
    "argv",
    [["--efforts", "bogus"], ["--cases", "nope"], ["--models", "claude-nope"]],
)
def test_bad_arguments_exit_2(argv: list[str]) -> None:
    assert latency_eval.main(argv) == 2


def test_run_without_a_key_exits_2() -> None:
    assert latency_eval.main(["--run", "--cases", "no_materials"]) == 2


def test_parallel_ceiling_refuses_before_any_call(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = [0]

    def spy(settings: Any, api_key: str) -> Factory:
        calls[0] += 1
        return factory_for(lambda request: _ok(good_doc()))

    monkeypatch.setattr(
        latency_eval,
        "load_settings",
        lambda: Settings(
            supabase_url="https://test-ref.supabase.co",
            anthropic_api_key=KEY,
            _env_file=None,
        ),
    )
    monkeypatch.setattr(latency_eval, "make_client_factory", spy)
    code = latency_eval.main(
        ["--run", "--parallel", "--max-usd", "0.0001", "--cases", "no_materials,prompt_injection"]
    )
    assert code == 2
    assert calls[0] == 0


# --- one timed call ---------------------------------------------------------------------


def test_run_case_records_the_stream() -> None:
    record = _run_case(lambda request: _ok(good_doc()))
    assert record["ok"] is True
    assert record["attempts"] == 1
    assert record["retried"] is False
    assert record["rate_limit_429"] == 0
    assert record["t_first_task"] is not None
    assert len(record["tasks_stream"]) == len(good_doc()["tasks"])
    assert record["tasks_stream"][0]["t"] == record["t_first_task"]
    assert record["stability"]["compared"] == record["stability"]["kept"] == 5
    assert sum(record["shares"][k] for k in ("reason", "evidence", "gaps", "other")) == (
        pytest.approx(1.0)
    )
    assert record["t_first_event"] <= record["t_text_start"] <= record["t_end"]
    assert record["t_first_days"] is not None  # 240 minutes are reached by the stream
    assert record["minutes"] == sum(t["minutes"] for t in record["tasks"])
    assert record["output_tokens"] == 42


def test_a_429_then_200_is_counted_and_succeeds() -> None:
    seen = [0]

    def handler(request: httpx2.Request) -> httpx2.Response:
        seen[0] += 1
        if seen[0] == 1:
            body = {"type": "error", "error": {"type": "rate_limit_error", "message": "x"}}
            return httpx2.Response(429, json=body, headers={"retry-after-ms": "1"})
        return _ok(good_doc())

    record = _run_case(handler, max_retries=1)
    assert record["ok"] is True
    assert record["rate_limit_429"] == 1


def test_second_attempt_compares_against_the_final_output() -> None:
    answers = [bad_doc(), good_doc()]

    def handler(request: httpx2.Request) -> httpx2.Response:
        return _ok(answers.pop(0))

    record = _run_case(handler)
    assert record["ok"] is True
    assert record["attempts"] == 2
    assert record["retried"] is True
    # The first attempt streamed two tasks; only the first is also in the final output.
    assert len(record["tasks_stream"]) == 2
    assert record["stability"] == {"compared": 2, "kept": 1}
    assert record["output_tokens"] == 84


def test_a_failed_call_is_a_record_not_an_exception() -> None:
    def handler(request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(
            400, json={"type": "error", "error": {"type": "invalid_request_error", "message": "x"}}
        )

    record = _run_case(handler)
    assert record["ok"] is False
    assert record["code"] == "ai_rejected"
    assert record["stability"] is None
    assert record["t_first_task"] is None


# --- groups, parallel, screen and files ---------------------------------------------------


def _slow(request: httpx2.Request) -> httpx2.Response:
    time.sleep(0.05)
    return _ok(good_doc())


def _group(parallel: bool) -> Any:
    items = [prepared() for _ in range(3)]
    return latency_eval.run_group(
        items,
        "claude-sonnet-5-5",
        "medium",
        PRICE,
        factory_for(_slow),
        parallel=parallel,
        stable_n=5,
        first_days_minutes=240,
    )


def test_parallel_wall_is_shorter_than_the_sum() -> None:
    records, timing = _group(True)
    assert len(records) == 3
    assert timing["wall"] < timing["sum_individual"]
    assert timing["speedup"] is not None and timing["speedup"] > 1
    assert latency_eval.timing_line(timing).startswith("parallel effort=medium: wall=")


def test_sequential_wall_equals_the_sum() -> None:
    _, timing = _group(False)
    assert timing["wall"] == timing["sum_individual"]
    assert timing["speedup"] is None
    assert "speedup" not in latency_eval.timing_line(timing)


def _args(out_dir: Path, **over: Any) -> Any:
    argv = ["--run", "--out-dir", str(out_dir), "--max-usd", "50", "--cases", "no_materials"]
    for key, value in over.items():
        argv += [key, value] if value is not None else [key]
    return latency_eval.build_parser().parse_args(argv)


def _run_all(args: Any) -> Any:
    return latency_eval.run_all(
        args,
        [prepared()],
        ["claude-sonnet-5-5"],
        ["medium"],
        {"claude-sonnet-5-5": PRICE},
        factory_for(lambda request: _ok(good_doc())),
    )


def test_screen_has_numbers_and_no_text(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert _run_all(_args(tmp_path)) == 0
    out = capsys.readouterr().out
    assert "sonnet-5-5 medium no_materials: ok attempts=1" in out
    assert "parallel effort=medium:" in out
    for title in TITLES:
        assert title not in out
    assert "מכניקה" not in out
    assert PROMPT_WORD not in out


def test_the_prompt_injection_case_prints_no_material_text(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    item = prepared("prompt_injection")
    code = latency_eval.run_all(
        _args(tmp_path),
        [item],
        ["claude-sonnet-5-5"],
        ["medium"],
        {"claude-sonnet-5-5": PRICE},
        factory_for(lambda request: _ok(good_doc())),
    )
    assert code == 0
    assert PROMPT_WORD not in capsys.readouterr().out


def test_files_are_written_and_analyze_reads_them(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert _run_all(_args(tmp_path)) == 0
    capsys.readouterr()
    [json_file] = tmp_path.glob("*-latency.json")
    [md_file] = tmp_path.glob("*-latency.md")
    data = json.loads(json_file.read_text(encoding="utf-8"))
    assert data["models"] == ["claude-sonnet-5-5"]
    assert data["efforts"] == ["medium"]
    assert data["parallel"] is False
    assert data["wall_seconds"]
    assert data["results"][0]["tasks"][0]["title"] == HEBREW_TITLES[0]  # full output stays here
    markdown = md_file.read_text(encoding="utf-8")
    assert "Analysis latency" in markdown
    for title in TITLES:
        assert title not in markdown
    assert latency_eval.main(["analyze", "--results-dir", str(tmp_path)]) == 0
    out = capsys.readouterr().out
    assert "no_materials: reason=" in out
    assert "summary: reason=" in out


def test_sequential_run_skips_a_case_over_the_ceiling(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = _run_all(_args(tmp_path, **{"--max-usd": "0.0001"}))
    out = capsys.readouterr().out
    assert code == 0
    assert "skipped" in out


# --- review fixes: failed calls in the table, partial writes, duplicate efforts -----------


def _row(**over: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "model": "claude-sonnet-5-5",
        "effort": "medium",
        "ok": True,
        "case": "c",
        "t_first_event": 2.0,
        "t_text_start": 3.0,
        "t_first_task": 5.0,
        "t_first_days": 9.0,
        "seconds": 100.0,
        "topics": [1],
        "tasks": [1, 2],
        "minutes": 50,
        "budget": 100,
        "retried": False,
        "stability": {"kept": 1, "compared": 1},
        "shares": {"reason": 0.5, "evidence": 0.25, "gaps": 0.25, "other": 0.0},
        "cost_usd": 0.5,
    }
    return row | over


def _render(rows: list[dict[str, Any]]) -> tuple[list[str], str]:
    text = latency_eval.render_markdown("s", ["claude-sonnet-5-5"], ["medium"], False, rows, [])
    table = [x for x in text.splitlines() if x.startswith("|")]
    return [c.strip() for c in table[-1].strip("|").split("|")], table[0]


def test_failed_calls_stay_out_of_the_timing_medians() -> None:
    failed = _row(ok=False, seconds=1.0, t_first_event=0.5, t_first_task=None, t_first_days=None)
    cells, header = _render([_row(), failed])
    cols = [c.strip() for c in header.strip("|").split("|")]
    assert "failed" in cols
    assert cells[cols.index("failed")] == "1"
    assert cells[cols.index("total")] == "100.0 (100.0-100.0)"
    assert cells[cols.index("first event")] == "2.0 (2.0-2.0)"


def test_a_group_with_no_success_shows_dashes() -> None:
    failed = _row(ok=False, seconds=1.0, t_first_event=0.5)
    cells, header = _render([failed])
    cols = [c.strip() for c in header.strip("|").split("|")]
    for name in (
        "first event",
        "total",
        "topics",
        "tasks",
        "minutes/budget",
        "reason",
        "evidence",
        "gaps",
    ):
        assert cells[cols.index(name)] == "-", name
    assert cells[cols.index("failed")] == "1"


def test_json_is_written_after_each_effort_and_survives_an_interrupt(tmp_path: Path) -> None:
    good = factory_for(lambda request: _ok(good_doc()))

    def factory(model: str, effort: str, observer: Any, on_response: Any) -> Any:
        if effort == "high":
            raise KeyboardInterrupt
        return good(model, effort, observer, on_response)

    with pytest.raises(KeyboardInterrupt):
        latency_eval.run_all(
            _args(tmp_path),
            [prepared()],
            ["claude-sonnet-5-5"],
            ["medium", "high"],
            {"claude-sonnet-5-5": PRICE},
            factory,
        )
    [json_file] = tmp_path.glob("*-latency.json")
    [md_file] = tmp_path.glob("*-latency.md")
    data = json.loads(json_file.read_text(encoding="utf-8"))
    assert [r["effort"] for r in data["results"]] == ["medium"]
    assert "Analysis latency" in md_file.read_text(encoding="utf-8")


def test_one_file_pair_is_updated_across_efforts(tmp_path: Path) -> None:
    code = latency_eval.run_all(
        _args(tmp_path),
        [prepared()],
        ["claude-sonnet-5-5"],
        ["medium", "low"],
        {"claude-sonnet-5-5": PRICE},
        factory_for(lambda request: _ok(good_doc())),
    )
    assert code == 0
    [json_file] = tmp_path.glob("*-latency.json")
    assert len(json.loads(json_file.read_text(encoding="utf-8"))["results"]) == 2


def test_duplicate_efforts_count_once(capsys: pytest.CaptureFixture[str]) -> None:
    code = latency_eval.main(["--cases", "no_materials", "--efforts", "medium,low,medium"])
    out = capsys.readouterr().out
    assert code == 0
    assert "efforts=2 calls=2" in out
