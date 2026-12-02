"""The parallel runner and the combined exams progress (no database, no Claude)."""

import logging
import threading
import time
from typing import Any

import pytest

from app.ai.client import AiError
from app.jobs.plan_parallel import (
    EXAMS_SPAN,
    EXAMS_START,
    STAGE_ORDER,
    ExamsProgress,
    NotStarted,
    Outcome,
    run_limited,
)
from app.jobs.worker import JobLost
from tests.ai.fake_client import KeyedFakeClient, reply

WAIT = 5.0  # an upper bound for every wait in these tests, so a bug fails instead of hanging


def test_constants() -> None:
    assert STAGE_ORDER == ("reading_materials", "analyzing", "validating", "saving")
    assert (EXAMS_START, EXAMS_SPAN) == (5, 80)


def test_runs_at_most_limit_at_once() -> None:
    lock = threading.Lock()
    gate = threading.Event()
    running = 0
    most = 0
    ran: list[int] = []

    def fn(index: int, item: int) -> Outcome[int]:
        nonlocal running, most
        with lock:
            running += 1
            most = max(most, running)
            if running == 3:
                gate.set()
        assert gate.wait(WAIT)
        time.sleep(0.01)
        with lock:
            running -= 1
            ran.append(item)
        return Outcome(item * 10)

    results = run_limited([1, 2, 3, 4, 5, 6], fn, limit=3)

    assert most == 3
    assert sorted(ran) == [1, 2, 3, 4, 5, 6]
    assert results == [Outcome(10), Outcome(20), Outcome(30), Outcome(40), Outcome(50), Outcome(60)]


def test_results_keep_the_input_order() -> None:
    def fn(index: int, item: str) -> Outcome[str]:
        time.sleep(0.02 * (4 - index))
        return Outcome(item.upper())

    results = run_limited(["a", "b", "c", "d"], fn, limit=4)

    assert results == [Outcome("A"), Outcome("B"), Outcome("C"), Outcome("D")]


def test_stop_cancels_what_has_not_started_one_at_a_time() -> None:
    started: list[int] = []

    def fn(index: int, item: int) -> Outcome[int]:
        started.append(index)
        return Outcome(item, stop=index == 0)

    results = run_limited([0, 1, 2], fn, limit=1)

    assert started == [0]
    assert results[0] == Outcome(0, stop=True)
    assert all(isinstance(result, NotStarted) for result in results[1:])


def test_stop_lets_the_running_ones_finish() -> None:
    together = threading.Barrier(3, timeout=WAIT)
    release = threading.Event()
    started: list[int] = []

    def fn(index: int, item: int) -> Outcome[int]:
        started.append(index)
        together.wait()  # 0, 1 and 2 all run before 0 stops
        if index == 0:
            return Outcome(item, stop=True)
        assert release.wait(WAIT)
        return Outcome(item * 10)

    # A long tick_seconds: the first wait ends only when 0 has finished; the tick after it
    # releases 1 and 2, so they cannot finish (and free a slot) before the stop is seen.
    results = run_limited([0, 1, 2, 3, 4], fn, limit=3, tick=release.set, tick_seconds=WAIT)

    assert sorted(started) == [0, 1, 2]
    assert results[:3] == [Outcome(0, stop=True), Outcome(10), Outcome(20)]
    assert all(isinstance(result, NotStarted) for result in results[3:])


def _failing_run(error: BaseException) -> tuple[list[int], list[int], BaseException]:
    together = threading.Barrier(3, timeout=WAIT)
    release = threading.Event()
    started: list[int] = []
    finished: list[int] = []

    def fn(index: int, item: int) -> Outcome[int]:
        started.append(index)
        together.wait()
        if index == 0:
            raise error
        assert release.wait(WAIT)
        time.sleep(0.02)
        finished.append(index)
        return Outcome(item)

    with pytest.raises(BaseException) as raised:
        run_limited([0, 1, 2, 3, 4], fn, limit=3, tick=release.set, tick_seconds=WAIT)
    return started, finished, raised.value


def test_job_lost_waits_then_raises() -> None:
    lost = JobLost("job")
    started, finished, raised = _failing_run(lost)

    assert raised is lost
    assert sorted(started) == [0, 1, 2]
    assert sorted(finished) == [1, 2]


def test_unexpected_exception_waits_then_raises() -> None:
    boom = RuntimeError("boom")
    started, finished, raised = _failing_run(boom)

    assert raised is boom
    assert sorted(started) == [0, 1, 2]
    assert sorted(finished) == [1, 2]


def test_job_lost_comes_before_other_exceptions(caplog: pytest.LogCaptureFixture) -> None:
    release = threading.Event()
    lost = JobLost("job")

    def fn(index: int, item: int) -> Outcome[int]:
        if index == 0:
            raise RuntimeError("first")
        # The tick after the wait that saw 0 fail releases 1: the RuntimeError is kept first.
        assert release.wait(WAIT)
        raise lost

    with caplog.at_level(logging.WARNING, logger="app.jobs.plan_parallel"):
        with pytest.raises(JobLost) as raised:
            run_limited([0, 1], fn, limit=2, tick=release.set, tick_seconds=WAIT)

    assert raised.value is lost
    assert [record.getMessage() for record in caplog.records] == [
        "run_limited: 1 more exceptions not raised: RuntimeError"
    ]
    assert "first" not in caplog.text


def test_one_exception_logs_nothing(caplog: pytest.LogCaptureFixture) -> None:
    def fn(index: int, item: int) -> Outcome[int]:
        raise RuntimeError("only")

    with caplog.at_level(logging.WARNING, logger="app.jobs.plan_parallel"):
        with pytest.raises(RuntimeError):
            run_limited([0], fn, limit=1)
    assert caplog.records == []


def test_tick_runs_in_the_calling_thread_while_waiting() -> None:
    caller = threading.get_ident()
    ticks: list[tuple[int, int]] = []  # (thread, how many items had finished)
    lock = threading.Lock()
    finished = 0

    def tick() -> None:
        with lock:
            ticks.append((threading.get_ident(), finished))

    def fn(index: int, item: int) -> Outcome[int]:
        nonlocal finished
        time.sleep(0.1)
        with lock:
            finished += 1
        return Outcome(item)

    results = run_limited([0, 1], fn, limit=2, tick=tick, tick_seconds=0.01)

    assert results == [Outcome(0), Outcome(1)]
    assert len(ticks) >= 3
    assert {thread for thread, _ in ticks} == {caller}
    assert ticks[-1][1] == 2


def test_tick_runs_once_more_after_everything_finished() -> None:
    order: list[str] = []

    def fn(index: int, item: int) -> Outcome[int]:
        order.append("item")
        return Outcome(item)

    run_limited([0], fn, limit=1, tick=lambda: order.append("tick"), tick_seconds=WAIT)

    # One tick after the wait that saw the item finish, and the final one.
    assert order == ["item", "tick", "tick"]


def test_job_lost_from_tick_waits_then_raises() -> None:
    lost = JobLost("job")
    release = threading.Event()
    started: list[int] = []
    finished: list[int] = []

    def tick() -> None:
        release.set()  # 0 and 1 can finish only after the tick raised
        raise lost

    def fn(index: int, item: int) -> Outcome[int]:
        started.append(index)
        assert release.wait(WAIT)
        finished.append(index)
        return Outcome(item)

    with pytest.raises(JobLost) as raised:
        run_limited([0, 1, 2, 3], fn, limit=2, tick=tick, tick_seconds=0.01)

    assert raised.value is lost
    assert sorted(started) == [0, 1]
    assert sorted(finished) == [0, 1]


def test_limit_must_be_positive() -> None:
    with pytest.raises(ValueError):
        run_limited([1], lambda index, item: Outcome(item), limit=0)


def test_no_items() -> None:
    assert run_limited([], lambda index, item: Outcome(item), limit=3) == []


def _recorder() -> tuple[list[tuple[str, int]], Any]:
    calls: list[tuple[str, int]] = []

    def report(stage: str, percent: int) -> None:
        calls.append((stage, percent))

    return calls, report


def test_progress_is_monotone() -> None:
    calls, report = _recorder()
    progress = ExamsProgress(report, count=3)

    progress.for_exam(0)("analyzing", 15)  # mean 5 -> 5 + 4; 1 and 2 not started yet
    assert calls == [("reading_materials", 9)]

    progress.for_exam(1)("reading_materials", 5)  # mean 20/3
    assert calls[-1] == ("reading_materials", 10)

    progress.for_exam(2)("saving", 90)  # mean 110/3 -> 34; exam 1 still reading
    assert calls[-1] == ("reading_materials", 34)

    progress.for_exam(2)("saving", 90)  # nothing changed: no report
    assert len(calls) == 3

    progress.for_exam(2)("analyzing", 15)  # exam 2 went back (a retry): the mean drops
    assert len(calls) == 3  # 5 + 80 * 35 / 300 = 14, kept at 34; stage stays: no report

    progress.for_exam(1)("validating", 80)  # 15 + 80 + 15 = 110 -> 34, stage: 0 and 2 analyzing
    assert calls[-1] == ("analyzing", 34)

    progress.done(0)  # 100 + 80 + 15 = 195 -> 57; earliest running: exam 2 analyzing
    assert calls[-1] == ("analyzing", 57)

    progress.done(2)  # 100 + 80 + 100 = 280 -> 79; only exam 1 left: validating
    assert calls[-1] == ("validating", 79)

    progress.for_exam(1)("saving", 90)  # 290 -> 82
    assert calls[-1] == ("saving", 82)

    progress.done(1)  # 300 -> 85; no exam left, the stage stays
    assert calls[-1] == ("saving", 85)

    percents = [percent for _, percent in calls]
    assert percents == sorted(percents)
    stages = [STAGE_ORDER.index(stage) for stage, _ in calls]
    assert stages == sorted(stages)


def test_progress_counts_exams_not_started_as_reading() -> None:
    """Three exams one at a time (limit 1): the stage stays reading_materials until the
    last exam has started, instead of jumping to the first exam's saving."""
    calls, report = _recorder()
    progress = ExamsProgress(report, count=3)

    for index in range(2):
        exam = progress.for_exam(index)
        for stage, percent in (
            ("reading_materials", 5),
            ("analyzing", 15),
            ("validating", 80),
            ("saving", 90),
        ):
            exam(stage, percent)
        progress.done(index)
    assert {stage for stage, _ in calls} == {"reading_materials"}

    progress.for_exam(2)("reading_materials", 5)
    progress.for_exam(2)("analyzing", 15)
    assert calls[-1][0] == "analyzing"


def test_progress_always_reports_an_exam_reaching_saving() -> None:
    """The report is the claim's last check before an exam's save (JobLost there writes
    nothing): an exam entering saving is reported even when neither value changed."""
    calls, report = _recorder()
    progress = ExamsProgress(report, count=9)
    progress.for_exam(1)("reading_materials", 5)
    progress.for_exam(2)("reading_materials", 5)
    progress.for_exam(0)("validating", 80)  # 90 -> 5 + 7200 // 900 = 13
    assert calls[-1] == ("reading_materials", 13)

    progress.for_exam(0)("saving", 90)  # 100 -> 13 again, the stage stays: reported anyway

    assert calls[-2:] == [("reading_materials", 13), ("reading_materials", 13)]
    progress.for_exam(0)("saving", 90)  # already saving: no report
    assert len(calls) == 3


def test_progress_with_one_exam_matches_today() -> None:
    calls, report = _recorder()
    progress = ExamsProgress(report, count=1)
    exam = progress.for_exam(0)

    exam("reading_materials", 5)
    exam("analyzing", 15)
    exam("validating", 80)
    exam("saving", 90)

    assert calls == [
        ("reading_materials", int(5 + 80 * 5 / 100)),
        ("analyzing", 17),
        ("validating", int(5 + 80 * 80 / 100)),
        ("saving", 77),
    ]


def test_progress_reports_again_after_a_report_that_raised() -> None:
    calls: list[tuple[str, int]] = []
    failures = [RuntimeError("database")]

    def report(stage: str, percent: int) -> None:
        if failures:
            raise failures.pop()
        calls.append((stage, percent))

    progress = ExamsProgress(report, count=1)
    with pytest.raises(RuntimeError):
        progress.for_exam(0)("analyzing", 15)
    progress.for_exam(0)("analyzing", 15)

    assert calls == [("analyzing", 17)]


def test_progress_done_before_any_report_uses_the_first_stage() -> None:
    calls, report = _recorder()
    progress = ExamsProgress(report, count=2)

    progress.done(1)  # 100 / 2 -> 45

    assert calls == [("reading_materials", 45)]


def test_progress_reports_from_many_threads() -> None:
    calls, report = _recorder()
    progress = ExamsProgress(report, count=4)

    def exam(index: int) -> None:
        for stage, percent in (("reading_materials", 5), ("analyzing", 15), ("saving", 90)):
            progress.for_exam(index)(stage, percent)
        progress.done(index)

    threads = [threading.Thread(target=exam, args=(index,)) for index in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(WAIT)

    percents = [percent for _, percent in calls]
    assert percents == sorted(percents)
    assert percents[-1] == 85
    stages = [STAGE_ORDER.index(stage) for stage, _ in calls]
    assert stages == sorted(stages)


def _messages(name: str) -> list[dict[str, Any]]:
    text = f"<exam>\nname: {name}\nexam date: 2026-12-20\n</exam>"
    return [{"role": "user", "content": [{"type": "text", "text": text}]}]


def test_keyed_fake_client_answers_per_exam_and_waits_on_the_barrier() -> None:
    error = AiError("ai_unavailable", retry=True)
    client = KeyedFakeClient(
        {"alpha": [reply("a1"), reply("a2")], "beta": [error]},
        barrier=threading.Barrier(2, timeout=WAIT),
    )
    answers: dict[str, Any] = {}

    def call(name: str) -> None:
        try:
            answers[name] = client.complete(system="s", messages=_messages(name), schema={}).text
        except AiError as raised:
            answers[name] = raised

    threads = [threading.Thread(target=call, args=(name,)) for name in ("alpha", "beta")]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(WAIT)

    assert answers == {"alpha": "a1", "beta": error}
    assert sorted(call["exam"] for call in client.calls) == ["alpha", "beta"]


def test_keyed_fake_client_runs_out_of_replies() -> None:
    client = KeyedFakeClient({"alpha": [reply("a1")]})
    kept: list[str] = []

    first = client.complete(
        system="s", messages=_messages("alpha"), schema={}, keepalive=lambda: kept.append("k")
    )
    assert first.text == "a1"
    assert kept == ["k"]
    with pytest.raises(AssertionError):
        client.complete(system="s", messages=_messages("alpha"), schema={})
    with pytest.raises(AssertionError):
        client.complete(system="s", messages=_messages("gamma"), schema={})
