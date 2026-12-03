"""The generate_plan and reanalyze_exam jobs: analyze each new exam, then plan the board."""

import contextlib
import datetime as dt
import json
import threading
import time
from collections.abc import Callable, Iterator, Mapping, Sequence
from typing import Any
from uuid import UUID, uuid4

import psycopg
import pytest
from psycopg.conninfo import make_conninfo
from psycopg.pq import TransactionStatus
from psycopg.rows import DictRow, dict_row

import app.jobs.plan_jobs as plan_jobs
import app.services.analysis as analysis_module
from app.ai.client import AiError, AnalysisReply
from app.ai.schema import MAX_TITLE_CHARS, TaskOut
from app.config import Settings
from app.db.session import user_transaction
from app.domain.first_days import MAX_PREVIEW_BLOCKS, PreviewBlock, preview_json
from app.domain.materials import JOB_GENERATE_PLAN, JOB_REANALYZE_EXAM
from app.domain.planner import (
    BlockWhy,
    Exam,
    Interval,
    PlanResult,
    Unscheduled,
    UnscheduledReason,
    WhyCode,
    exam_budgets,
    replan,
)
from app.domain.rounds import analysis_budget
from app.jobs.ingest import HANDLERS, ON_CRASHED
from app.jobs.plan_parallel import ExamsProgress
from app.jobs.queue import JobRow, write_preview
from app.jobs.worker import JobContext, JobFailed, Worker
from app.services.gamification import award_first_plan
from app.services.plan_writes import apply_result
from app.services.profiles import complete_onboarding, ensure_profile, to_planner_profile
from tests.ai.fake_client import FakeAnalysisClient, KeyedFakeClient, StreamingFakeClient, reply
from tests.ai.samples import valid_output_dict
from tests.api.factories import NOW, TEST_PROFILE, insert_exam, scalar, set_profile
from tests.fixtures_db import FrozenClock
from tests.jobs.conftest import MakeJob
from tests.jobs.test_analysis import AddMaterial

type MakeWorker = Callable[..., Worker]
type ReadJob = Callable[[UUID], JobRow]

EXAM_A = dt.date(2027, 1, 10)
EXAM_B = dt.date(2027, 1, 20)


def valid() -> AnalysisReply:
    return reply(json.dumps(valid_output_dict(), ensure_ascii=False))


def invalid() -> AnalysisReply:
    return reply("not json")


class HookedClient(FakeAnalysisClient):
    """A fake that runs a side effect inside complete, before it answers."""

    def __init__(
        self,
        replies: Sequence[AnalysisReply | AiError],
        hook: Callable[[Callable[[], None] | None], None],
    ) -> None:
        super().__init__(replies)
        self._hook = hook

    def complete(self, **kwargs: Any) -> AnalysisReply:
        self._hook(kwargs.get("keepalive"))
        return super().complete(**kwargs)


class QuietClient(HookedClient):
    """A hooked fake that never calls keepalive: a call with no streamed events."""

    def complete(self, **kwargs: Any) -> AnalysisReply:
        return super().complete(**(kwargs | {"keepalive": None}))


@pytest.fixture
def user(make_user: Callable[[], Any], db: psycopg.Connection, clock: FrozenClock) -> Any:
    clock.set(NOW)
    created = make_user()
    set_profile(db, created.id, **TEST_PROFILE)
    return created


@pytest.fixture
def add_material(db: psycopg.Connection, storage: Any) -> AddMaterial:
    return AddMaterial(db, storage)


@pytest.fixture
def new_exam(db: psycopg.Connection, user: Any, add_material: AddMaterial) -> Callable[..., UUID]:
    """An exam with a syllabus and a past exam, ready: M1 and M2 of the sample output."""

    def make(exam_date: dt.date = EXAM_A, *, difficulty: int = 3, name: str = "מבחן") -> UUID:
        exam_id = insert_exam(db, user.id, name=name, exam_date=exam_date, difficulty=difficulty)
        add_material(user, exam_id, kind="past_exam")
        add_material(user, exam_id, kind="syllabus")
        return exam_id

    return make


@pytest.fixture
def run(
    make_worker: MakeWorker,
    make_job: MakeJob,
    read_job: ReadJob,
    user: Any,
    worker_settings: Settings,
) -> Callable[..., JobRow]:
    """Queue a job and run it once with this fake client; the job as it ended.

    `parallel` sets ai_parallel_analyses (the default of the settings otherwise), and
    `update` any other setting. A test
    whose FakeAnalysisClient answers in a fixed order across exams passes parallel=1: its
    replies follow the order of the calls, which only the serial run keeps.
    """

    def go(
        client: Any,
        payload: Mapping[str, Any],
        *,
        kind: str = JOB_GENERATE_PLAN,
        factory: Callable[[Settings], Any] | None = None,
        job_id: UUID | None = None,
        parallel: int | None = None,
        update: Mapping[str, Any] | None = None,
    ) -> JobRow:
        if job_id is None:
            job_id = make_job(user, kind, payload)
        changes = dict(update or {})
        if parallel is not None:
            changes["ai_parallel_analyses"] = parallel
        settings = worker_settings.model_copy(update=changes) if changes else worker_settings
        worker = make_worker(
            HANDLERS,
            settings=settings,
            on_crashed=ON_CRASHED,
            ai_client_factory=factory if factory is not None else (lambda _settings: client),
        )
        assert worker.run_once()
        return read_job(job_id)

    return go


def _generate(*exams: UUID) -> dict[str, Any]:
    return {"exam_ids": [str(exam) for exam in exams]}


def _count(db: psycopg.Connection, query: str, *params: object) -> int:
    value: int = scalar(db, query, *params)
    return value


def _ai_tasks(db: psycopg.Connection, exam: UUID) -> int:
    return _count(
        db,
        "SELECT count(*) FROM app.tasks WHERE exam_id = %s AND source = 'ai' "
        "AND deleted_at IS NULL",
        exam,
    )


def _usage(db: psycopg.Connection, job_id: UUID) -> int:
    return _count(db, "SELECT count(*) FROM app.ai_usage WHERE job_id = %s", job_id)


def _insert_ai_task(db: psycopg.Connection, user: Any, exam: UUID) -> None:
    db.execute(
        "INSERT INTO app.tasks (user_id, exam_id, title, kind, estimated_minutes, source) "
        "VALUES (%s, %s, 'משימה', 'learn', 60, 'ai')",
        (user.id, exam),
    )


def _retry(clock: FrozenClock) -> None:
    clock.advance(minutes=10)  # past any backoff


# --- the happy path ----------------------------------------------------------------------


def test_generate_analyzes_and_plans(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    client = FakeAnalysisClient([valid(), valid()])

    job = run(client, _generate(a, b))

    assert job.status == "done", job.error
    assert job.result is not None
    exams = job.result["exams"]
    assert [e["exam_id"] for e in exams] == [str(a), str(b)]
    assert [e["status"] for e in exams] == ["analyzed", "analyzed"]
    assert exams[0]["tasks"] == 7
    assert exams[0]["topics"] == 3
    assert exams[0]["gaps"] == [{"topic": "טורים", "note": "לא מופיע בחומרים"}]
    assert UUID(exams[0]["analysis_id"])
    assert _count(db, "SELECT count(*) FROM app.blocks") > 0
    plan = job.result["plan"]
    assert plan["blocks"] == _count(db, "SELECT count(*) FROM app.blocks")
    version = db.execute(
        "SELECT reason FROM app.plan_versions WHERE id = %s", (plan["version_id"],)
    ).fetchone()
    assert version == ("plan_generated",)
    assert _count(db, "SELECT count(*) FROM app.ai_usage WHERE job_id = %s", job.id) == 2
    assert _count(db, "SELECT count(DISTINCT exam_id) FROM app.ai_usage") == 2


def test_progress_moves_forward(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    owner_db: psycopg.Connection[DictRow],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # parallel=1: the exams run one after the other, so each reports in its own half.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    reported: list[tuple[str, int]] = []
    original = JobContext.progress

    def record(self: JobContext, stage: str, percent: int) -> None:
        reported.append((stage, percent))
        original(self, stage, percent)

    monkeypatch.setattr(JobContext, "progress", record)
    seen: list[int] = []

    def hook(_keepalive: Callable[[], None] | None) -> None:
        row = owner_db.execute(
            "SELECT percent FROM app.jobs WHERE kind = %s", (JOB_GENERATE_PLAN,)
        ).fetchone()
        assert row is not None
        seen.append(row["percent"])

    job = run(HookedClient([valid(), valid()], hook), _generate(a, b), parallel=1)

    assert job.status == "done", job.error
    percents = [percent for _stage, percent in reported]
    assert percents == sorted(percents)
    assert percents[0] == 2
    assert reported[-1] == ("planning", 88)
    # The analysis's own stages reach jobs.stage, each inside its exam's share.
    assert {stage for stage, _ in reported} == {
        "reading_materials",
        "analyzing",
        "validating",
        "saving",
        "planning",
    }
    # The stage is the earliest of the exams not done, and an exam not started counts as
    # reading_materials (S59): the first exam's stages show as reading_materials while
    # the second waits, so validating is reported once, in the second exam's half.
    reading = [percent for stage, percent in reported if stage == "reading_materials"]
    assert any(5 <= percent < 45 for percent in reading[1:])
    validating = [percent for stage, percent in reported if stage == "validating"]
    assert len(validating) == 1
    assert 45 <= validating[0] < 85
    assert len(seen) == 2 and seen[0] < seen[1] < 88
    assert seen[1] >= 45  # the second exam reports in the second half
    assert job.percent == 100


# --- failures and retries ----------------------------------------------------------------


def test_retry_after_a_transient_failure_skips_the_analyzed_exam(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    clock: FrozenClock,
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    client = FakeAnalysisClient([valid(), AiError("ai_unavailable", retry=True), valid()])

    first = run(client, _generate(a, b), parallel=1)
    assert first.status == "queued"
    assert first.error == "ai_unavailable"
    assert _ai_tasks(db, a) == 7
    assert len(client.calls) == 2

    _retry(clock)
    second = run(client, {}, job_id=first.id, parallel=1)

    assert second.status == "done", second.error
    assert len(client.calls) == 3  # only B was asked again
    assert second.result is not None
    exams = second.result["exams"]
    # A was analyzed by this job's first attempt, and is reported as such.
    assert [e["status"] for e in exams] == ["analyzed", "analyzed"]
    assert exams[0]["tasks"] == 7
    assert _ai_tasks(db, a) == 7
    assert _ai_tasks(db, b) == 7
    assert _usage(db, first.id) == 2


def test_permanent_failure_is_not_paid_again(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    clock: FrozenClock,
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    client = FakeAnalysisClient(
        [invalid(), invalid(), AiError("ai_unavailable", retry=True), valid()]
    )

    first = run(client, _generate(a, b), parallel=1)
    assert first.status == "queued"
    assert len(client.calls) == 3

    _retry(clock)
    second = run(client, {}, job_id=first.id, parallel=1)

    assert second.status == "done", second.error
    assert len(client.calls) == 4  # A was not asked again
    assert second.result is not None
    exams = second.result["exams"]
    assert exams[0]["status"] == "failed"
    assert exams[0]["error"] == "analysis_invalid"
    assert exams[1]["status"] == "analyzed"
    failed = _count(
        db, "SELECT count(*) FROM app.analyses WHERE exam_id = %s AND status = 'failed'", a
    )
    assert failed == 1
    assert _usage(db, first.id) == 3


def test_all_exams_failed_fails_the_job(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    client = FakeAnalysisClient([invalid(), invalid(), invalid(), invalid()])

    job = run(client, _generate(a, b))

    assert job.status == "failed"
    assert job.error == "analysis_invalid"
    assert _usage(db, job.id) == 4
    assert _count(db, "SELECT count(*) FROM app.blocks") == 0
    assert _count(db, "SELECT count(*) FROM app.plan_versions") == 0


def test_transient_failure_on_the_last_attempt_is_the_exam_failure(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    make_job: MakeJob,
    user: Any,
    db: psycopg.Connection,
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    job_id = make_job(user, JOB_GENERATE_PLAN, _generate(a, b), attempts=2)
    client = FakeAnalysisClient([valid(), AiError("ai_unavailable", retry=True)])

    job = run(client, {}, job_id=job_id, parallel=1)

    assert job.status == "done", job.error
    assert job.result is not None
    assert job.result["exams"][1] | {"budget_minutes": 0} == {
        "exam_id": str(b),
        "status": "failed",
        "error": "ai_unavailable",
        "topics": 0,
        "tasks": 0,
        "gaps": [],
        "warnings": [],
        "dropped": [],
        "total_minutes": 0,
        "budget_minutes": 0,
    }
    assert (
        _count(db, "SELECT count(*) FROM app.analyses WHERE exam_id = %s AND status = 'failed'", b)
        == 1
    )


def test_one_failed_exam_still_plans_the_others(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    client = FakeAnalysisClient([valid(), invalid(), invalid()])

    job = run(client, _generate(a, b), parallel=1)

    assert job.status == "done", job.error
    assert job.result is not None
    exams = job.result["exams"]
    assert exams[0]["status"] == "analyzed"
    assert exams[1]["status"] == "failed"
    assert exams[1]["error"] == "analysis_invalid"
    assert "analysis_id" not in exams[1]
    assert _count(db, "SELECT count(*) FROM app.blocks") > 0
    assert _usage(db, job.id) == 3


def test_no_credit_fails_at_once(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    client = FakeAnalysisClient([AiError("ai_no_credit")])

    job = run(client, _generate(a, b), parallel=1)

    assert job.status == "failed"
    assert job.error == "ai_no_credit"
    assert job.attempts == 1
    assert len(client.calls) == 1
    assert _usage(db, job.id) == 0
    assert _count(db, "SELECT count(*) FROM app.analyses") == 0


def test_no_credit_after_a_paid_call_records_the_call(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a = new_exam(EXAM_A)
    client = FakeAnalysisClient([invalid(), AiError("ai_no_credit")])

    job = run(client, _generate(a))

    assert job.status == "failed"
    assert job.error == "ai_no_credit"
    assert _usage(db, job.id) == 1


def test_not_configured_fails_at_once(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID]
) -> None:
    a = new_exam(EXAM_A)

    def factory(_settings: Settings) -> Any:
        raise AiError("ai_not_configured")

    job = run(None, _generate(a), factory=factory)

    assert job.status == "failed"
    assert job.error == "ai_not_configured"
    assert job.attempts == 1


@pytest.mark.parametrize("payload", [{}, {"exam_ids": "x"}, {"exam_ids": ["nope"]}, _generate()])
def test_bad_payload_is_exam_missing(run: Callable[..., JobRow], payload: dict[str, Any]) -> None:
    job = run(FakeAnalysisClient([]), payload)

    assert job.status == "failed"
    assert job.error == "exam_missing"


def test_exam_analyzed_meanwhile_is_skipped(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    user: Any,
) -> None:
    a = new_exam(EXAM_A)
    _insert_ai_task(db, user, a)
    client = FakeAnalysisClient([])

    job = run(client, _generate(a))

    assert job.status == "done", job.error
    assert job.result is not None
    assert job.result["exams"][0]["status"] == "skipped"
    assert client.calls == []


def test_deleted_and_past_exams_are_skipped(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
) -> None:
    gone, past, live = new_exam(EXAM_A), new_exam(dt.date(2026, 11, 1)), new_exam(EXAM_B)
    db.execute("UPDATE app.exams SET deleted_at = now() WHERE id = %s", (gone,))
    client = FakeAnalysisClient([valid()])

    job = run(client, _generate(gone, past, live, uuid4()))

    assert job.status == "done", job.error
    assert job.result is not None
    assert [e["status"] for e in job.result["exams"]] == [
        "skipped",
        "skipped",
        "analyzed",
        "skipped",
    ]
    assert len(client.calls) == 1


def test_exam_deleted_during_the_call_is_skipped(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)

    def hook(_keepalive: Callable[[], None] | None) -> None:
        db.execute("UPDATE app.exams SET deleted_at = now() WHERE id = %s", (a,))

    job = run(HookedClient([valid(), valid()], hook), _generate(a, b), parallel=1)

    assert job.status == "done", job.error
    assert job.result is not None
    assert [e["status"] for e in job.result["exams"]] == ["skipped", "analyzed"]
    assert _usage(db, job.id) == 2


# --- budgets, the lock and the result size ------------------------------------------------


def test_budgets_count_the_analyzed_exams(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    owner_db: psycopg.Connection[DictRow],
    user: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    day = dt.date(2026, 11, 30)
    old, new = new_exam(day), new_exam(day)
    _insert_ai_task(db, user, old)
    budgets: list[int] = []
    analyze = analysis_module.analyze_exam

    def spy(**kwargs: Any) -> Any:
        budgets.append(kwargs["budget_minutes"])
        return analyze(**kwargs)

    monkeypatch.setattr(plan_jobs, "analyze_exam", spy)
    profile = to_planner_profile(ensure_profile(owner_db, user.id))
    alone = exam_budgets(profile, [Exam(id=new, exam_date=day, difficulty=3)], NOW)[new]
    both = exam_budgets(
        profile,
        [Exam(id=old, exam_date=day, difficulty=3), Exam(id=new, exam_date=day, difficulty=3)],
        NOW,
    )[new]

    job = run(FakeAnalysisClient([valid()]), _generate(new))

    assert job.status == "done", job.error
    assert budgets == [both]
    assert both < alone


def test_keepalive_during_the_call_keeps_the_lock(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    owner_db: psycopg.Connection[DictRow],
    clock: FrozenClock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a = new_exam(EXAM_A)
    monkeypatch.setattr(plan_jobs, "TICK_SECONDS", 0.01)
    beats: list[dt.datetime] = []

    def hook(keepalive: Callable[[], None] | None) -> None:
        clock.advance(seconds=400)
        assert keepalive is not None
        keepalive()  # the context's keepalive (a no-op while the ticker runs)
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            row = owner_db.execute(
                "SELECT locked_at FROM app.jobs WHERE kind = %s", (JOB_GENERATE_PLAN,)
            ).fetchone()
            assert row is not None
            if row["locked_at"] == clock.now:
                beats.append(row["locked_at"])
                return
            time.sleep(0.01)

    job = run(HookedClient([valid()], hook), _generate(a))

    assert job.status == "done", job.error
    assert beats == [NOW + dt.timedelta(seconds=400)]


def test_ticker_keeps_the_lock_through_a_quiet_call(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    owner_db: psycopg.Connection[DictRow],
    clock: FrozenClock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A long thinking phase sends no event: only the ticker renews the lock."""
    a = new_exam(EXAM_A)
    monkeypatch.setattr(plan_jobs, "TICK_SECONDS", 0.01)
    renewed: list[bool] = []

    def hook(_keepalive: Callable[[], None] | None) -> None:
        clock.advance(seconds=400)
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            row = owner_db.execute(
                "SELECT locked_at FROM app.jobs WHERE kind = %s", (JOB_GENERATE_PLAN,)
            ).fetchone()
            assert row is not None
            if row["locked_at"] == clock.now:
                renewed.append(True)
                return
            time.sleep(0.01)
        renewed.append(False)

    job = run(QuietClient([valid()], hook), _generate(a))

    assert job.status == "done", job.error
    assert renewed == [True]


def _big_output(gap_count: int = 20) -> dict[str, Any]:
    tasks: list[dict[str, Any]] = [
        {
            "key": "K1",
            "title": "סקירת הסילבוס",
            "kind": "review",
            "topic_key": None,
            "minutes": 30,
            "focus": 5,
            "depends_on": None,
            "material_key": "M1",
            "reason": "ר",
        },
        {
            "key": "K2",
            "title": "סימולציה",
            "kind": "simulation",
            "topic_key": None,
            "minutes": 30,
            "focus": 5,
            "depends_on": None,
            "material_key": "M2",
            "reason": "ר",
        },
        {
            "key": "K3",
            "title": "תחקיר",
            "kind": "simulation_review",
            "topic_key": None,
            "minutes": 30,
            "focus": 5,
            "depends_on": "K2",
            "material_key": None,
            "reason": "ר",
        },
    ]
    for i in range(4, 151):
        tasks.append(
            {
                "key": f"K{i}",
                "title": f"תרגול {i}",
                "kind": "practice",
                "topic_key": "T1",
                "minutes": 30,
                "focus": 5,
                "depends_on": None,
                "material_key": None,
                "reason": "ר" * 300,
            }
        )
    return {
        "topics": [{"key": "T1", "name": "נושא", "weight": 3, "evidence": ""}],
        "tasks": tasks,
        "gaps": [{"topic": "א" * 120, "note": "ב" * 300} for _ in range(gap_count)],
    }


def test_result_fits_jobs_result_size(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    # Near exams: the budget is small, so most of the tasks are dropped (a long `dropped`).
    exams = [new_exam(dt.date(2026, 11, 25)) for _ in range(3)]
    big = reply(json.dumps(_big_output(), ensure_ascii=False))

    job = run(FakeAnalysisClient([big, big, big]), _generate(*exams))

    assert job.status == "done", job.error
    assert job.result is not None
    assert [e["status"] for e in job.result["exams"]] == ["analyzed"] * 3
    assert job.result["exams"][0]["dropped"]


def test_fit_result_bounds_the_largest_result() -> None:
    exam = {
        "exam_id": str(uuid4()),
        "status": "analyzed",
        "analysis_id": str(uuid4()),
        "topics": 40,
        "tasks": 150,
        "gaps": [{"topic": "א" * 120, "note": "ב" * 300} for _ in range(20)],
        "warnings": ["w" * 30] * 20,
        "dropped": [f"K{i}" for i in range(150)],
        "total_minutes": 6000,
        "budget_minutes": 6000,
    }
    unscheduled = [
        {"task_id": str(uuid4()), "reason": "dependency_not_scheduled"} for _ in range(200)
    ]
    result = {
        "exams": [dict(exam) for _ in range(3)],
        "plan": {
            "version_id": str(uuid4()),
            "blocks": 900,
            "unscheduled": unscheduled,
            "unscheduled_count": 450,
            "shortfalls": [
                {"exam_id": str(uuid4()), "minutes": 900, "daily_minutes": 240} for _ in range(3)
            ],
            "warnings": ["x" * 30] * 10,
        },
    }

    fitted = plan_jobs.fit_result(result)

    size = len(json.dumps(fitted, ensure_ascii=False).encode())
    assert size <= plan_jobs.MAX_RESULT_BYTES
    assert fitted["plan"]["unscheduled_count"] == 450
    assert fitted["exams"][0]["tasks"] == 150


def test_fit_result_leaves_a_small_result_alone() -> None:
    result = {"exams": [{"gaps": [{"topic": "א", "note": ""}]}], "plan": {"unscheduled": []}}

    assert plan_jobs.fit_result(result) == result


# --- materials still being read ----------------------------------------------------------


def test_generate_waits_for_materials_still_ingesting(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    add_material: AddMaterial,
    user: Any,
    db: psycopg.Connection,
) -> None:
    a = new_exam(EXAM_A)
    add_material(user, a, kind="past_exam", status="queued")
    client = FakeAnalysisClient([valid()])

    job = run(client, _generate(a))

    assert job.status == "queued"
    assert job.error == "materials_processing"
    assert client.calls == []
    assert _usage(db, job.id) == 0
    assert _count(db, "SELECT count(*) FROM app.analyses") == 0


def test_generate_waits_for_the_second_exams_materials(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    add_material: AddMaterial,
    user: Any,
    db: psycopg.Connection,
    clock: FrozenClock,
) -> None:
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)
    processing = add_material(user, b, kind="past_exam", status="processing")
    client = FakeAnalysisClient([valid(), valid()])

    first = run(client, _generate(a, b))
    assert first.status == "queued"
    assert first.error == "materials_processing"
    # S59: every exam's materials are checked before any call, so A is not asked either.
    assert client.calls == []
    assert _ai_tasks(db, a) == 0

    db.execute("DELETE FROM app.materials WHERE id = %s", (processing,))
    _retry(clock)
    second = run(client, {}, job_id=first.id)

    assert second.status == "done", second.error
    assert len(client.calls) == 2
    assert second.result is not None
    assert [e["status"] for e in second.result["exams"]] == ["analyzed", "analyzed"]


def test_generate_on_the_last_attempt_analyzes_without_the_materials(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    add_material: AddMaterial,
    make_job: MakeJob,
    user: Any,
) -> None:
    a = new_exam(EXAM_A)
    add_material(user, a, kind="past_exam", status="processing")
    job_id = make_job(user, JOB_GENERATE_PLAN, _generate(a), attempts=2)
    client = FakeAnalysisClient([valid()])

    job = run(client, {}, job_id=job_id)

    assert job.status == "done", job.error
    assert len(client.calls) == 1
    assert job.result is not None
    exam = job.result["exams"][0]
    assert exam["status"] == "analyzed"
    assert "materials_not_ready" in exam["warnings"]


def test_reanalyze_waits_for_materials_still_ingesting(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    add_material: AddMaterial,
    user: Any,
    db: psycopg.Connection,
) -> None:
    a = new_exam(EXAM_A)
    add_material(user, a, kind="past_exam", status="queued")
    client = FakeAnalysisClient([valid()])

    job = run(client, {"exam_id": str(a)}, kind=JOB_REANALYZE_EXAM)

    assert job.status == "queued"
    assert job.error == "materials_processing"
    assert client.calls == []
    assert _usage(db, job.id) == 0


def test_reanalyze_on_the_last_attempt_analyzes_without_the_materials(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    add_material: AddMaterial,
    make_job: MakeJob,
    user: Any,
) -> None:
    a = new_exam(EXAM_A)
    add_material(user, a, kind="past_exam", status="queued")
    job_id = make_job(user, JOB_REANALYZE_EXAM, {"exam_id": str(a)}, attempts=2)
    client = FakeAnalysisClient([valid()])

    job = run(client, {}, job_id=job_id)

    assert job.status == "done", job.error
    assert len(client.calls) == 1
    assert job.result is not None
    assert "materials_not_ready" in job.result["warnings"]


def test_failed_materials_do_not_hold_the_job(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    add_material: AddMaterial,
    user: Any,
) -> None:
    a = new_exam(EXAM_A)
    add_material(user, a, kind="past_exam", status="failed")

    job = run(FakeAnalysisClient([valid()]), _generate(a))

    assert job.status == "done", job.error


# --- reanalysis ---------------------------------------------------------------------------


def test_reanalyze_saves_a_draft(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    user: Any,
) -> None:
    a = new_exam(EXAM_A)
    _insert_ai_task(db, user, a)
    tasks_before = db.execute("SELECT * FROM app.tasks ORDER BY id").fetchall()

    job = run(FakeAnalysisClient([valid()]), {"exam_id": str(a)}, kind=JOB_REANALYZE_EXAM)

    assert job.status == "done", job.error
    assert job.result is not None
    analysis_id = UUID(job.result["analysis_id"])
    assert job.result["exam_id"] == str(a)
    assert job.result["tasks"] == 7
    assert job.result["topics"] == 3
    assert job.result["gaps"] == [{"topic": "טורים", "note": "לא מופיע בחומרים"}]
    assert set(job.result) == {
        "analysis_id",
        "exam_id",
        "tasks",
        "topics",
        "gaps",
        "warnings",
        "dropped",
        "total_minutes",
        "budget_minutes",
    }
    status = db.execute("SELECT status FROM app.analyses WHERE id = %s", (analysis_id,)).fetchone()
    assert status == ("draft",)
    assert db.execute("SELECT * FROM app.tasks ORDER BY id").fetchall() == tasks_before
    assert _usage(db, job.id) == 1


def test_reanalyze_transient_failure_is_retried(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID]
) -> None:
    a = new_exam(EXAM_A)

    job = run(
        FakeAnalysisClient([AiError("ai_unavailable", retry=True)]),
        {"exam_id": str(a)},
        kind=JOB_REANALYZE_EXAM,
    )

    assert job.status == "queued"
    assert job.error == "ai_unavailable"


@pytest.mark.parametrize(
    ("replies", "code"),
    [([invalid(), invalid()], "analysis_invalid"), ([AiError("ai_no_credit")], "ai_no_credit")],
)
def test_reanalyze_failure_fails_the_job(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    replies: list[AnalysisReply | AiError],
    code: str,
) -> None:
    a = new_exam(EXAM_A)

    job = run(FakeAnalysisClient(replies), {"exam_id": str(a)}, kind=JOB_REANALYZE_EXAM)

    assert job.status == "failed"
    assert job.error == code
    assert job.attempts == 1
    assert _usage(db, job.id) == (2 if code == "analysis_invalid" else 0)


@pytest.mark.parametrize("payload", [{}, {"exam_id": "nope"}, {"exam_id": str(uuid4())}])
def test_reanalyze_bad_exam_is_exam_missing(
    run: Callable[..., JobRow], payload: dict[str, Any]
) -> None:
    job = run(FakeAnalysisClient([]), payload, kind=JOB_REANALYZE_EXAM)

    assert job.status == "failed"
    assert job.error == "exam_missing"


# --- fix round 1: the planning time, the usage at the call, the failed row, the client ----


def test_planning_uses_the_time_after_the_calls(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    clock: FrozenClock,
) -> None:
    start = dt.datetime(2026, 11, 16, 9, 0, tzinfo=dt.UTC)  # inside the morning window
    a = new_exam(EXAM_A)
    clock.set(start)

    def hook(_keepalive: Callable[[], None] | None) -> None:
        clock.advance(minutes=20)

    job = run(HookedClient([valid()], hook), _generate(a))

    assert job.status == "done", job.error
    first = scalar(db, "SELECT min(starts_at) FROM app.blocks WHERE status = 'planned'")
    assert first is not None
    assert first >= start + dt.timedelta(minutes=20)


def test_claim_lost_during_a_paid_call_records_the_usage(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    owner_db: psycopg.Connection[DictRow],
    db: psycopg.Connection,
    read_job: ReadJob,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a = new_exam(EXAM_A)
    monkeypatch.setattr(plan_jobs, "TICK_SECONDS", 0.01)
    job_ids: list[UUID] = []

    def hook(_keepalive: Callable[[], None] | None) -> None:
        # Another worker claims the job during the call; the ticker finds the fence closed.
        row = owner_db.execute(
            "UPDATE app.jobs SET attempts = attempts + 1 WHERE kind = %s RETURNING id",
            (JOB_GENERATE_PLAN,),
        ).fetchone()
        assert row is not None
        job_ids.append(row["id"])
        time.sleep(0.2)

    # Quiet: no streamed event reports the loss mid-call, so the reply comes back paid and
    # the loss shows when the ticker stops.
    job = run(QuietClient([valid()], hook), _generate(a))

    assert job.status == "running"  # left alone for the worker that holds it now
    assert job.attempts == 2
    assert _usage(db, job.id) == 1
    assert _ai_tasks(db, a) == 0
    assert job_ids == [job.id]


def test_usage_is_one_row_per_call(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)

    job = run(FakeAnalysisClient([valid(), invalid(), invalid()]), _generate(a, b), parallel=1)

    assert job.status == "done", job.error
    assert _count(db, "SELECT count(*) FROM app.ai_usage WHERE exam_id = %s", a) == 1
    assert _count(db, "SELECT count(*) FROM app.ai_usage WHERE exam_id = %s", b) == 2
    assert _usage(db, job.id) == 3


def test_reanalysis_usage_is_one_row_per_call(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a = new_exam(EXAM_A)

    job = run(
        FakeAnalysisClient([invalid(), valid()]), {"exam_id": str(a)}, kind=JOB_REANALYZE_EXAM
    )

    assert job.status == "done", job.error
    assert _count(db, "SELECT count(*) FROM app.ai_usage WHERE exam_id = %s", a) == 2


def test_failed_row_that_cannot_be_written_does_not_retry(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)

    def broken(*_args: Any) -> None:
        raise psycopg.errors.QueryCanceled("statement timeout")

    monkeypatch.setattr(plan_jobs, "record_failed_analysis", broken)

    job = run(FakeAnalysisClient([invalid(), invalid(), valid()]), _generate(a, b), parallel=1)

    assert job.status == "done", job.error
    assert job.result is not None
    assert job.result["exams"][0]["status"] == "failed"
    assert job.result["exams"][0]["error"] == "analysis_invalid"
    assert job.result["exams"][1]["status"] == "analyzed"


def test_failed_row_that_cannot_be_written_fails_a_single_exam_job_for_good(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a = new_exam(EXAM_A)

    def broken(*_args: Any) -> None:
        raise psycopg.errors.QueryCanceled("statement timeout")

    monkeypatch.setattr(plan_jobs, "record_failed_analysis", broken)

    job = run(FakeAnalysisClient([invalid(), invalid()]), _generate(a))

    assert job.status == "failed"
    assert job.error == "analysis_invalid"
    assert job.attempts == 1


def test_planning_alone_needs_no_client(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    user: Any,
) -> None:
    a = new_exam(EXAM_A)
    _insert_ai_task(db, user, a)

    def factory(_settings: Settings) -> Any:
        raise AiError("ai_not_configured")

    job = run(None, _generate(a), factory=factory)

    assert job.status == "done", job.error
    assert job.result is not None
    assert job.result["exams"][0]["status"] == "skipped"


# --- S13: the first plan ends the onboarding ----------------------------------------------


def _onboarded_at(db: psycopg.Connection, user: Any) -> dt.datetime | None:
    value: dt.datetime | None = scalar(
        db, "SELECT onboarding_completed_at FROM app.profiles WHERE id = %s", user.id
    )
    return value


def test_generate_completes_the_onboarding_at_the_planning_time(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    clock: FrozenClock,
    user: Any,
) -> None:
    a = new_exam(EXAM_A)
    assert _onboarded_at(db, user) is None

    def hook(_keepalive: Callable[[], None] | None) -> None:
        clock.advance(minutes=20)

    job = run(HookedClient([valid()], hook), _generate(a))

    assert job.status == "done", job.error
    assert _onboarded_at(db, user) == NOW + dt.timedelta(minutes=20)


def test_generate_with_one_failed_exam_completes_the_onboarding(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    # parallel=1: the fake's replies follow the order of the calls across exams.
    a, b = new_exam(EXAM_A), new_exam(EXAM_B)

    job = run(FakeAnalysisClient([valid(), invalid(), invalid()]), _generate(a, b), parallel=1)

    assert job.status == "done", job.error
    assert job.result is not None
    assert [e["status"] for e in job.result["exams"]] == ["analyzed", "failed"]
    assert _onboarded_at(db, user) == NOW


def test_failed_generate_leaves_the_onboarding_open(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    a = new_exam(EXAM_A)

    job = run(FakeAnalysisClient([invalid(), invalid()]), _generate(a))

    assert job.status == "failed"
    assert _onboarded_at(db, user) is None


def test_generate_keeps_an_earlier_onboarding_time(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    earlier = NOW - dt.timedelta(days=3)
    db.execute(
        "UPDATE app.profiles SET onboarding_completed_at = %s WHERE id = %s", (earlier, user.id)
    )
    a = new_exam(EXAM_A)

    job = run(FakeAnalysisClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    assert _onboarded_at(db, user) == earlier


def test_generate_with_only_deleted_exams_leaves_the_onboarding_open(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    gone = new_exam(EXAM_A)
    db.execute("UPDATE app.exams SET deleted_at = now() WHERE id = %s", (gone,))

    job = run(FakeAnalysisClient([]), _generate(gone, uuid4()))

    assert job.status == "done", job.error
    assert _onboarded_at(db, user) is None


# --- S34 decision 8: the first plan's 50 XP, once -----------------------------------------

# NOW is 05:00 UTC, before the 06:00 wake-up: the study day is the 15th, not the 16th.
NOW_STUDY_DAY = dt.date(2026, 11, 15)


def _first_plan_rows(db: psycopg.Connection, user: Any) -> list[tuple[Any, ...]]:
    return db.execute(
        "SELECT kind, xp, block_id, study_date FROM app.xp_events "
        "WHERE user_id = %s AND kind = 'first_plan'",
        (user.id,),
    ).fetchall()


def test_the_first_plan_awards_50_xp(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    job = run(FakeAnalysisClient([valid()]), _generate(new_exam(EXAM_A)))

    assert job.status == "done", job.error
    assert job.result is not None
    assert job.result["first_plan_xp"] == 50
    assert _first_plan_rows(db, user) == [("first_plan", 50, None, NOW_STUDY_DAY)]
    assert _count(db, "SELECT count(*) FROM app.xp_events WHERE user_id = %s", user.id) == 1


def test_a_second_plan_awards_nothing(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    first = run(FakeAnalysisClient([valid()]), _generate(new_exam(EXAM_A)))
    second = run(FakeAnalysisClient([valid()]), _generate(new_exam(EXAM_B)))

    assert first.result is not None and second.result is not None
    assert second.status == "done", second.error
    assert (first.result["first_plan_xp"], second.result["first_plan_xp"]) == (50, 0)
    assert len(_first_plan_rows(db, user)) == 1


def test_an_onboarded_user_gets_no_first_plan_xp(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    # A user who finished the onboarding before 0018: no XP now, none retroactively.
    db.execute(
        "UPDATE app.profiles SET onboarding_completed_at = %s WHERE id = %s",
        (NOW - dt.timedelta(days=3), user.id),
    )

    job = run(FakeAnalysisClient([valid()]), _generate(new_exam(EXAM_A)))

    assert job.status == "done", job.error
    assert job.result is not None
    assert job.result["first_plan_xp"] == 0
    assert _first_plan_rows(db, user) == []


def test_a_plan_of_only_skipped_exams_awards_nothing(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, user: Any
) -> None:
    gone = new_exam(EXAM_A)
    db.execute("UPDATE app.exams SET deleted_at = now() WHERE id = %s", (gone,))

    job = run(FakeAnalysisClient([]), _generate(gone))

    assert job.status == "done", job.error
    assert job.result is not None
    assert job.result["first_plan_xp"] == 0
    assert _first_plan_rows(db, user) == []
    assert _onboarded_at(db, user) is None


def test_a_retry_after_the_plan_was_saved_awards_nothing_more(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    clock: FrozenClock,
    user: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The planning transaction committed, then the attempt failed before its result was
    # saved: the retry plans again and finds the onboarding already ended.
    real = plan_jobs.fit_result
    calls: list[dict[str, Any]] = []

    def lost_once(result: dict[str, Any]) -> dict[str, Any]:
        calls.append(result)
        if len(calls) == 1:
            raise JobFailed("ai_unavailable", retry=True)
        return real(result)

    monkeypatch.setattr(plan_jobs, "fit_result", lost_once)
    first = run(FakeAnalysisClient([valid()]), _generate(new_exam(EXAM_A)))
    assert first.status == "queued"
    assert calls[0]["first_plan_xp"] == 50

    _retry(clock)
    second = run(FakeAnalysisClient([]), {}, job_id=first.id)

    assert second.status == "done", second.error
    assert second.result is not None
    assert second.result["first_plan_xp"] == 0
    assert _first_plan_rows(db, user) == [("first_plan", 50, None, NOW_STUDY_DAY)]


def test_a_failure_in_the_planning_transaction_writes_no_xp_and_the_retry_awards_it(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    clock: FrozenClock,
    user: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real = award_first_plan
    calls: list[int] = []

    def broken_once(*args: Any, **kwargs: Any) -> Any:
        change = real(*args, **kwargs)
        calls.append(change.xp_change)
        if len(calls) == 1:  # after the row was written, inside the same transaction
            raise JobFailed("ai_unavailable", retry=True)
        return change

    monkeypatch.setattr(plan_jobs, "award_first_plan", broken_once)
    first = run(FakeAnalysisClient([valid()]), _generate(new_exam(EXAM_A)))

    assert first.status == "queued"
    assert calls == [50]
    assert _first_plan_rows(db, user) == []
    assert _onboarded_at(db, user) is None

    _retry(clock)
    second = run(FakeAnalysisClient([]), {}, job_id=first.id)

    assert second.status == "done", second.error
    assert second.result is not None
    assert second.result["first_plan_xp"] == 50
    assert len(_first_plan_rows(db, user)) == 1


def test_award_first_plan_twice_writes_once(
    user_db: psycopg.Connection[DictRow], db: psycopg.Connection, user: Any
) -> None:
    changes = []
    for _ in range(2):
        with user_transaction(user_db, user) as conn:
            profile = to_planner_profile(ensure_profile(conn, user.id))
            changes.append(award_first_plan(conn, user.id, profile, NOW))

    assert [change.xp_change for change in changes] == [50, 0]
    assert [change.total_xp for change in changes] == [50, 50]
    assert all(change.badges_earned == () for change in changes)
    assert len(_first_plan_rows(db, user)) == 1


def test_two_first_plans_at_once_award_the_xp_once(
    migrated_database_url: str,
    user_db: psycopg.Connection[DictRow],
    db: psycopg.Connection,
    user: Any,
) -> None:
    # Two planning transactions of one user: the second's UPDATE of the profile waits for
    # the first to commit, then finds the onboarding ended and awards nothing.
    url = make_conninfo(migrated_database_url, user="studyflow_api")
    second_result: list[tuple[bool, int]] = []
    errors: list[BaseException] = []

    def second() -> None:
        try:
            with psycopg.connect(url, row_factory=dict_row, autocommit=True) as other:
                with user_transaction(other, user) as conn:
                    ended = complete_onboarding(conn, user.id, NOW)
                    profile = to_planner_profile(ensure_profile(conn, user.id))
                    xp = award_first_plan(conn, user.id, profile, NOW).xp_change if ended else 0
                    second_result.append((ended, xp))
        except BaseException as error:  # reported by the main thread
            errors.append(error)

    thread = threading.Thread(target=second)
    with user_transaction(user_db, user) as conn:
        assert complete_onboarding(conn, user.id, NOW) is True
        profile = to_planner_profile(ensure_profile(conn, user.id))
        assert award_first_plan(conn, user.id, profile, NOW).xp_change == 50
        thread.start()
        deadline = time.monotonic() + 10
        while not _waiting_on_a_lock(db):
            assert time.monotonic() < deadline, "the second transaction never waited"
            time.sleep(0.02)
    thread.join(timeout=30)

    assert errors == []
    assert second_result == [(False, 0)]
    assert _first_plan_rows(db, user) == [("first_plan", 50, None, NOW_STUDY_DAY)]


def _waiting_on_a_lock(db: psycopg.Connection) -> bool:
    row = db.execute(
        "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() "
        "AND usename = 'studyflow_api' AND wait_event_type = 'Lock'"
    ).fetchone()
    return row is not None and row[0] > 0


# --- the study rounds and the optional layer (S47 Task 13) ---------------------------------


def test_generate_plans_the_study_rounds(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a = new_exam(EXAM_A)

    job = run(FakeAnalysisClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    whys = {
        (kind, why["code"])
        for kind, why in db.execute(
            "SELECT t.kind, b.why FROM app.blocks b JOIN app.tasks t ON t.id = b.task_id "
            "WHERE t.exam_id = %s AND t.source = 'plan'",
            (a,),
        ).fetchall()
    }
    assert ("final_review", "phase_final") in whys
    assert ("recall", "recall_round") in whys


def test_the_plan_result_counts_the_optional_tasks_apart() -> None:
    core = [
        Unscheduled(task_id=uuid4(), minutes=60, reason=UnscheduledReason.NOT_ENOUGH_TIME),
        Unscheduled(task_id=uuid4(), minutes=30, reason=UnscheduledReason.DEPENDENCY_TOO_LATE),
    ]
    optional = [
        Unscheduled(task_id=uuid4(), minutes=20, reason=UnscheduledReason.OPTIONAL_NO_TIME)
        for _ in range(3)
    ]
    result = PlanResult(
        blocks=(),
        removed=(),
        unscheduled=(optional[0], core[0], optional[1], core[1], optional[2]),
        warnings=(),
        shortfalls=(),
    )

    plan = plan_jobs._plan_result(None, result)

    assert plan["unscheduled_count"] == 2
    assert plan["unscheduled"] == [
        {"task_id": str(item.task_id), "reason": item.reason.value} for item in core
    ]
    assert plan["unscheduled_optional"] == 3


# --- S59: the exams are analyzed side by side ---------------------------------------------

EXAM_C = dt.date(2027, 1, 30)
STAGES = ("reading_materials", "analyzing", "validating", "saving", "planning")


def _three(new_exam: Callable[..., UUID]) -> tuple[UUID, UUID, UUID]:
    """Three exams named e1, e2, e3 (KeyedFakeClient finds an exam by its name)."""
    return (
        new_exam(EXAM_A, name="e1"),
        new_exam(EXAM_B, name="e2"),
        new_exam(EXAM_C, name="e3"),
    )


def _barrier(parties: int) -> threading.Barrier:
    return threading.Barrier(parties, timeout=5)


def _exams_called(client: KeyedFakeClient) -> list[str]:
    return [call["exam"] for call in client.calls]


class CountingClient(KeyedFakeClient):
    """A keyed fake that counts how many calls run at the same time."""

    def __init__(self, replies_by_exam: Mapping[str, Sequence[AnalysisReply | AiError]]) -> None:
        super().__init__(replies_by_exam)
        self._count_lock = threading.Lock()
        self._running = 0
        self.most = 0

    def complete(self, **kwargs: Any) -> AnalysisReply:
        with self._count_lock:
            self._running += 1
            self.most = max(self.most, self._running)
        try:
            time.sleep(0.05)
            return super().complete(**kwargs)
        finally:
            with self._count_lock:
                self._running -= 1


class AfterCallClient(KeyedFakeClient):
    """A keyed fake that runs `after(exam)` once an exam's answer is ready, before it returns."""

    def __init__(
        self,
        replies_by_exam: Mapping[str, Sequence[AnalysisReply | AiError]],
        after: Callable[[str], None],
        *,
        barrier: threading.Barrier | None = None,
    ) -> None:
        super().__init__(replies_by_exam, barrier=barrier)
        self._after = after

    def complete(self, **kwargs: Any) -> AnalysisReply:
        try:
            return super().complete(**kwargs)
        finally:
            self._after(self._exam_of(kwargs))

    @staticmethod
    def _exam_of(kwargs: Mapping[str, Any]) -> str:
        text: str = kwargs["messages"][0]["content"][0]["text"]
        line = next(line for line in text.splitlines() if line.startswith("name: "))
        return line.removeprefix("name: ")


def test_three_exams_are_analyzed_at_once(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a, b, c = _three(new_exam)
    client = KeyedFakeClient(
        {"e1": [valid()], "e2": [valid()], "e3": [valid()]}, barrier=_barrier(3)
    )

    job = run(client, _generate(c, a, b), parallel=3)

    assert job.status == "done", job.error
    assert job.result is not None
    assert [e["exam_id"] for e in job.result["exams"]] == [str(c), str(a), str(b)]
    assert [e["status"] for e in job.result["exams"]] == ["analyzed"] * 3
    assert [_ai_tasks(db, exam) for exam in (a, b, c)] == [7, 7, 7]
    assert sorted(_exams_called(client)) == ["e1", "e2", "e3"]


def test_parallel_one_is_serial(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a, b, c = _three(new_exam)
    client = CountingClient({"e1": [valid()], "e2": [valid()], "e3": [valid()]})

    job = run(client, _generate(a, b, c), parallel=1)

    assert job.status == "done", job.error
    assert client.most == 1
    assert _exams_called(client) == ["e1", "e2", "e3"]


def test_one_exam_fails_others_succeed(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a, b, c = _three(new_exam)
    client = KeyedFakeClient({"e1": [valid()], "e2": [invalid(), invalid()], "e3": [valid()]})

    job = run(client, _generate(a, b, c), parallel=3)

    assert job.status == "done", job.error
    assert job.result is not None
    exams = job.result["exams"]
    assert [e["status"] for e in exams] == ["analyzed", "failed", "analyzed"]
    assert exams[1]["error"] == "analysis_invalid"
    assert (
        _count(
            db,
            "SELECT count(*) FROM app.analyses WHERE exam_id = %s AND status = 'failed' "
            "AND error = 'analysis_invalid'",
            b,
        )
        == 1
    )
    planned = _count(
        db,
        "SELECT count(*) FROM app.blocks bl JOIN app.tasks t ON t.id = bl.task_id "
        "WHERE t.exam_id = ANY(%s)",
        [a, c],
    )
    assert planned > 0
    assert _ai_tasks(db, b) == 0


def test_retryable_failure_lets_running_exams_finish(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    clock: FrozenClock,
) -> None:
    a, b, c = _three(new_exam)
    client = KeyedFakeClient(
        {"e1": [AiError("ai_unavailable", retry=True)], "e2": [valid()], "e3": [valid()]},
        barrier=_barrier(3),
    )

    first = run(client, _generate(a, b, c), parallel=3)

    assert first.status == "queued"
    assert first.error == "ai_unavailable"
    assert [_ai_tasks(db, exam) for exam in (a, b, c)] == [0, 7, 7]

    _retry(clock)
    again = KeyedFakeClient({"e1": [valid()]})
    second = run(again, {}, job_id=first.id, parallel=3)

    assert second.status == "done", second.error
    assert _exams_called(again) == ["e1"]
    assert second.result is not None
    assert [e["status"] for e in second.result["exams"]] == ["analyzed"] * 3


def test_account_failure_stops_new_exams(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a, b, c = _three(new_exam)
    d = new_exam(dt.date(2027, 2, 10), name="e4")
    first_done = threading.Event()
    analyze = analysis_module.analyze_exam
    done = ExamsProgress.done

    def mark(self: ExamsProgress, index: int) -> None:
        done(self, index)
        if index == 0:  # e1's thread has nothing left to do but return its outcome
            first_done.set()

    def spy(**kwargs: Any) -> Any:
        outcome = analyze(**kwargs)
        if kwargs["exam_id"] == b:
            # e2 ends only after e1 has failed: e3 must never start in between.
            assert first_done.wait(5)
        return outcome

    monkeypatch.setattr(ExamsProgress, "done", mark)
    monkeypatch.setattr(plan_jobs, "analyze_exam", spy)
    client = KeyedFakeClient(
        {"e1": [AiError("ai_no_credit")], "e2": [valid()], "e3": [valid()], "e4": [valid()]},
        barrier=_barrier(2),
    )

    job = run(client, _generate(a, b, c, d), parallel=2)

    assert job.status == "failed"
    assert job.error == "ai_no_credit"
    assert sorted(_exams_called(client)) == ["e1", "e2"]
    assert _ai_tasks(db, b) == 7  # it was running already, and it was saved
    assert _count(db, "SELECT count(*) FROM app.plan_versions") == 0


def test_failed_on_last_attempt_is_recorded(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    make_job: MakeJob,
    user: Any,
    db: psycopg.Connection,
) -> None:
    a, b, c = _three(new_exam)
    job_id = make_job(user, JOB_GENERATE_PLAN, _generate(a, b, c), attempts=2)
    client = KeyedFakeClient(
        {"e1": [valid()], "e2": [AiError("ai_unavailable", retry=True)], "e3": [valid()]}
    )

    job = run(client, {}, job_id=job_id, parallel=3)

    assert job.status == "done", job.error
    assert job.result is not None
    exams = job.result["exams"]
    assert [e["status"] for e in exams] == ["analyzed", "failed", "analyzed"]
    assert exams[1]["error"] == "ai_unavailable"
    assert (
        _count(db, "SELECT count(*) FROM app.analyses WHERE exam_id = %s AND status = 'failed'", b)
        == 1
    )
    assert job.result["plan"]["blocks"] > 0


def test_materials_checked_before_any_call(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    add_material: AddMaterial,
    user: Any,
    db: psycopg.Connection,
) -> None:
    a, b, c = _three(new_exam)
    add_material(user, b, kind="past_exam", status="processing")
    client = KeyedFakeClient({"e1": [valid()], "e2": [valid()], "e3": [valid()]})

    job = run(client, _generate(a, b, c), parallel=3)

    assert job.status == "queued"
    assert job.error == "materials_processing"
    assert client.calls == []
    assert _usage(db, job.id) == 0


def test_usage_rows_carry_their_exam(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection
) -> None:
    a, b, c = _three(new_exam)
    client = KeyedFakeClient(
        {"e1": [valid()], "e2": [valid()], "e3": [valid()]}, barrier=_barrier(3)
    )

    job = run(client, _generate(a, b, c), parallel=3)

    assert job.status == "done", job.error
    rows = db.execute(
        "SELECT exam_id, count(*) FROM app.ai_usage WHERE job_id = %s GROUP BY exam_id",
        (job.id,),
    ).fetchall()
    assert sorted(rows, key=str) == sorted([(a, 1), (b, 1), (c, 1)], key=str)


def test_progress_never_goes_back(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a, b, c = _three(new_exam)
    reported: list[tuple[str, int]] = []
    original = JobContext.progress

    def record(self: JobContext, stage: str, percent: int) -> None:
        original(self, stage, percent)
        reported.append((stage, percent))

    monkeypatch.setattr(JobContext, "progress", record)
    client = KeyedFakeClient({"e1": [valid()], "e2": [invalid(), valid()], "e3": [valid()]})

    job = run(client, _generate(a, b, c), parallel=3)

    assert job.status == "done", job.error
    percents = [percent for _stage, percent in reported]
    stages = [STAGES.index(stage) for stage, _percent in reported]
    assert percents == sorted(percents)
    assert stages == sorted(stages)
    assert reported[0] == ("reading_materials", 2)
    assert reported[-2][1] <= 85
    assert reported[-1] == ("planning", 88)


def test_progress_is_reported_outside_the_threads_transactions(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A report waits on ExamsProgress's lock and on the owner lock: from inside a thread's
    open transaction (holding the user's row lock) that wait could deadlock unseen."""
    a, b, c = _three(new_exam)
    conns: dict[int, psycopg.Connection[DictRow]] = {}
    seen: list[bool] = []
    worker_connection = JobContext.worker_connection
    progress = JobContext.progress

    @contextlib.contextmanager
    def remembered(self: JobContext) -> Iterator[psycopg.Connection[DictRow]]:
        with worker_connection(self) as conn:
            conns[threading.get_ident()] = conn
            yield conn

    def check(self: JobContext, stage: str, percent: int) -> None:
        conn = conns.get(threading.get_ident())
        if conn is not None:
            # Closed: the report after the thread's work (ExamsProgress.done).
            seen.append(conn.closed or conn.info.transaction_status == TransactionStatus.IDLE)
        progress(self, stage, percent)

    monkeypatch.setattr(JobContext, "worker_connection", remembered)
    monkeypatch.setattr(JobContext, "progress", check)
    client = KeyedFakeClient(
        {"e1": [valid()], "e2": [valid()], "e3": [valid()]}, barrier=_barrier(3)
    )

    job = run(client, _generate(a, b, c), parallel=3)

    assert job.status == "done", job.error
    assert seen and all(seen)


def test_progress_inside_a_transaction_is_refused(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The guard: a report from inside the thread's transaction raises at once, it never
    waits on a lock (the job retries as internal_error instead of hanging)."""
    a = new_exam(EXAM_A, name="e1")
    refused: list[str] = []

    def inside(**kwargs: Any) -> Any:
        with kwargs["transaction"]():
            try:
                kwargs["progress"]("saving", 90)
            except RuntimeError as error:
                refused.append(str(error))
                raise
        raise AssertionError("not reached")

    monkeypatch.setattr(plan_jobs, "analyze_exam", inside)

    job = run(KeyedFakeClient({"e1": []}), _generate(a), parallel=3)

    assert refused == ["progress reported from inside the thread's transaction"]
    assert job.status == "queued"
    assert job.error == "internal_error"


def test_job_lost_in_one_thread_writes_nothing_more(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    owner_db: psycopg.Connection[DictRow],
    db: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a, b, c = _three(new_exam)
    monkeypatch.setattr(plan_jobs, "TICK_SECONDS", 0.01)
    stolen = threading.Event()

    def after(exam: str) -> None:
        if exam == "e1":
            # Another worker claims the job while the three calls are out.
            owner_db.execute(
                "UPDATE app.jobs SET attempts = attempts + 1 WHERE kind = %s",
                (JOB_GENERATE_PLAN,),
            )
            stolen.set()
        assert stolen.wait(5)
        time.sleep(0.2)  # the ticker finds the fence closed

    client = AfterCallClient(
        {"e1": [valid()], "e2": [valid()], "e3": [valid()]}, after, barrier=_barrier(3)
    )

    job = run(client, _generate(a, b, c), parallel=3)

    assert job.status == "running"  # left alone for the worker that holds it now
    assert job.attempts == 2
    assert _usage(db, job.id) == 3  # the money was spent: every finished call is written
    assert [_ai_tasks(db, exam) for exam in (a, b, c)] == [0, 0, 0]
    assert _count(db, "SELECT count(*) FROM app.plan_versions") == 0


def test_rounds_for_each_parallel_exam(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a, b, c = _three(new_exam)
    at_save = _barrier(3)
    nows: list[dt.datetime] = []
    save = analysis_module.save_analysis

    def together(*args: Any, **kwargs: Any) -> Any:
        nows.append(kwargs["now"])
        at_save.wait()  # the three saves arrive at once; the user's lock lines them up
        return save(*args, **kwargs)

    monkeypatch.setattr(analysis_module, "save_analysis", together)
    client = KeyedFakeClient(
        {"e1": [valid()], "e2": [valid()], "e3": [valid()]}, barrier=_barrier(3)
    )

    job = run(client, _generate(a, b, c), parallel=3)

    assert job.status == "done", job.error
    assert job.result is not None
    assert nows == [NOW] * 3
    by_exam = {UUID(e["exam_id"]): UUID(e["analysis_id"]) for e in job.result["exams"]}
    for exam in (a, b, c):
        assert _ai_tasks(db, exam) == 7
        rounds = db.execute(
            "SELECT kind, analysis_id FROM app.tasks WHERE exam_id = %s AND source = 'plan' "
            "AND deleted_at IS NULL",
            (exam,),
        ).fetchall()
        assert any(kind == "final_review" for kind, _ in rounds)
        assert {analysis for _, analysis in rounds} == {by_exam[exam]}


# --- S59 phase B: the draft of the first study days ---------------------------------------

NEAR_7 = NOW.date() + dt.timedelta(days=7)  # too close for a draft
NEAR_8 = NOW.date() + dt.timedelta(days=8)  # the closest exam that still gets one
DRAFT_TICK = 0.02


def _reply(output: Mapping[str, Any]) -> AnalysisReply:
    return reply(json.dumps(output, ensure_ascii=False))


def _retitled(prefix: str) -> dict[str, Any]:
    """The sample output with every task's title changed."""
    output = valid_output_dict()
    for task in output["tasks"]:
        task["title"] = f"{prefix} {task['title']}"
    return output


def _unknown_material() -> dict[str, Any]:
    """Every item passes on its own, but the whole answer does not: K1 names a material
    the exam does not have (M9), so the analysis asks again."""
    output = valid_output_dict()
    output["tasks"][0]["material_key"] = "M9"
    return output


class DraftSpy:
    """What the job did with its draft: each published preview, the order of the calls,
    and the existing blocks the final replan got."""

    def __init__(self) -> None:
        self.previews: list[dict[str, Any]] = []
        self.events: list[str] = []
        self.final_existing: list[tuple[Any, ...]] = []
        self.published = threading.Event()

    def blocks(self) -> list[dict[str, Any]]:
        assert len(self.previews) == 1, len(self.previews)
        blocks: list[dict[str, Any]] = self.previews[0]["blocks"]
        return blocks


@pytest.fixture
def spy(monkeypatch: pytest.MonkeyPatch) -> DraftSpy:
    found = DraftSpy()
    monkeypatch.setattr(plan_jobs, "PREVIEW_TICK_SECONDS", DRAFT_TICK)
    publish = JobContext.publish_preview
    expected = JobContext.set_preview_expected
    progress = JobContext.progress

    def published(self: JobContext, preview: Mapping[str, Any]) -> None:
        found.events.append("publish_preview")
        found.previews.append(json.loads(json.dumps(preview)))
        publish(self, preview)
        found.published.set()

    def expecting(self: JobContext, value: bool) -> None:
        found.events.append(f"preview_expected={value}")
        expected(self, value)

    def reported(self: JobContext, stage: str, percent: int) -> None:
        found.events.append("progress")
        progress(self, stage, percent)

    monkeypatch.setattr(JobContext, "publish_preview", published)
    monkeypatch.setattr(JobContext, "set_preview_expected", expecting)
    monkeypatch.setattr(JobContext, "progress", reported)
    apply = apply_result

    def applied(*args: Any, **kwargs: Any) -> Any:
        found.events.append("apply_result")
        return apply(*args, **kwargs)

    monkeypatch.setattr(plan_jobs, "apply_result", applied)
    final_replan = replan

    def planned(profile: Any, exams: Any, tasks: Any, existing: Any, now: Any) -> PlanResult:
        found.final_existing.append(tuple(existing))
        return final_replan(profile, exams, tasks, existing, now)

    monkeypatch.setattr(plan_jobs, "replan", planned)
    return found


class WaitingClient(StreamingFakeClient):
    """Streams each reply, then holds the call open until a draft is published or `wait`
    seconds pass. `during` says, per call, whether a draft came while it was open."""

    def __init__(
        self, replies: Sequence[AnalysisReply | AiError], published: threading.Event, wait: float
    ) -> None:
        super().__init__(replies)
        self._published = published
        self._wait = wait
        self.during: list[bool] = []

    def complete(self, **kwargs: Any) -> AnalysisReply:
        item = super().complete(**kwargs)
        self.during.append(self._published.wait(self._wait))
        return item


def _board(db: psycopg.Connection) -> dict[tuple[dt.datetime, dt.datetime], tuple[Any, str]]:
    """Every block in the board: (start, end) -> (why, the task's title)."""
    rows = db.execute(
        "SELECT b.starts_at, b.ends_at, b.why, t.title FROM app.blocks b "
        "JOIN app.tasks t ON t.id = b.task_id"
    ).fetchall()
    return {(start, end): (why, title) for start, end, why, title in rows}


def _interval(block: Mapping[str, Any]) -> tuple[dt.datetime, dt.datetime]:
    return (
        dt.datetime.fromisoformat(block["starts_at"]),
        dt.datetime.fromisoformat(block["ends_at"]),
    )


def test_the_draft_is_kept_in_the_final_board(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, spy: DraftSpy
) -> None:
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    assert job.result is not None
    draft = spy.blocks()
    assert len(draft) > 0
    assert job.result["plan"]["preview"] == {"blocks": len(draft), "kept": len(draft)}
    board = _board(db)
    for block in draft:
        assert board[_interval(block)] == (block["why"], block["title"])
    assert {block["exam_id"] for block in draft} == {str(a)}
    assert job.preview is None  # finish clears it: the board is the plan now
    assert job.preview_expected is True


def test_the_draft_is_written_before_the_plan(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], spy: DraftSpy
) -> None:
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    assert spy.events.index("publish_preview") < spy.events.index("apply_result")
    assert spy.events.count("publish_preview") == 1


def test_the_server_says_a_draft_will_come_before_any_progress(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], spy: DraftSpy
) -> None:
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    assert spy.events[:2] == ["preview_expected=True", "progress"]


def test_the_draft_comes_from_the_stream_while_the_call_is_out(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], spy: DraftSpy
) -> None:
    # An analysis budget of 500: the threshold is 375 minutes, which the sample's 420
    # reach once K6 closes.
    a = new_exam(EXAM_A)
    client = WaitingClient([valid()], spy.published, wait=5)

    job = run(client, _generate(a), update={"max_analysis_minutes": 500})

    assert job.status == "done", job.error
    assert client.during == [True]
    assert len(spy.blocks()) > 0
    assert job.result is not None
    preview = job.result["plan"]["preview"]
    assert preview == {"blocks": len(spy.blocks()), "kept": len(spy.blocks())}


def test_the_draft_waits_for_the_end_below_the_threshold(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    spy: DraftSpy,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The threshold is the whole analysis budget (500), which the stream (420) never
    # reaches: the draft waits until the exam ended, and then comes from its saved answer.
    monkeypatch.setattr(
        plan_jobs,
        "ready_minutes",
        lambda budget, most, percent=100: min(analysis_budget(budget), most),
    )
    saved = analysis_module.save_analysis

    def save(*args: Any, **kwargs: Any) -> Any:
        spy.events.append("save_analysis")
        return saved(*args, **kwargs)

    monkeypatch.setattr(analysis_module, "save_analysis", save)
    a = new_exam(EXAM_A)
    client = WaitingClient([valid()], spy.published, wait=10 * DRAFT_TICK)

    job = run(client, _generate(a), update={"max_analysis_minutes": 500})

    assert job.status == "done", job.error
    assert client.during == [False]
    assert spy.events.index("save_analysis") < spy.events.index("publish_preview")
    assert len(spy.blocks()) > 0


def test_a_second_attempt_with_other_titles_keeps_nothing(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], spy: DraftSpy
) -> None:
    # The draft comes from the first answer's stream; that answer fails the check and the
    # second one has other titles, so no draft block holds.
    a = new_exam(EXAM_A)
    client = WaitingClient(
        [_reply(_unknown_material()), _reply(_retitled("x"))], spy.published, wait=5
    )

    job = run(client, _generate(a), update={"max_analysis_minutes": 500})

    assert job.status == "done", job.error
    assert client.during == [True, True]
    assert len(client.calls) == 2
    draft = spy.blocks()
    assert len(draft) > 0
    assert job.result is not None
    assert job.result["plan"]["preview"] == {"blocks": len(draft), "kept": 0}
    # The final replan got the board alone, without a pin: what replan gives with none.
    assert spy.final_existing == [()]


def test_a_task_trimmed_from_the_answer_is_not_pinned(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], spy: DraftSpy
) -> None:
    # An analysis budget of 360 (threshold 270, at most 396): the stream's 420 minutes are
    # trimmed by dropping the lightest practice task, K5 (topic T3, weight 1), which the
    # draft placed first.
    output = valid_output_dict()
    k5 = output["tasks"].pop(4)
    output["tasks"].insert(0, k5)
    a = new_exam(EXAM_A)
    client = WaitingClient([_reply(output)], spy.published, wait=5)

    job = run(client, _generate(a), update={"max_analysis_minutes": 360})

    assert job.status == "done", job.error
    assert client.during == [True]
    assert job.result is not None
    assert job.result["exams"][0]["dropped"] == ["K5"]
    draft = spy.blocks()
    trimmed = [block for block in draft if block["key"] == "K5"]
    assert trimmed
    kept = len(draft) - len(trimmed)
    assert kept > 0
    assert job.result["plan"]["preview"] == {"blocks": len(draft), "kept": kept}


def test_a_failed_exam_gives_the_draft_nothing(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    spy: DraftSpy,
) -> None:
    # e2's two answers stream items that pass one by one, and both fail the check: its
    # stream still holds the second one when it fails, and the draft must not read it.
    a, b = new_exam(EXAM_A, name="e1"), new_exam(EXAM_B, name="e2")
    bad = _reply(_unknown_material())
    client = KeyedFakeClient({"e1": [valid()], "e2": [bad, bad]}, stream_chunk=16)

    job = run(client, _generate(a, b), parallel=2)

    assert job.status == "done", job.error
    assert job.result is not None
    assert [e["status"] for e in job.result["exams"]] == ["analyzed", "failed"]
    draft = spy.blocks()
    assert {block["exam_id"] for block in draft} == {str(a)}
    assert _ai_tasks(db, b) == 0
    assert job.result["plan"]["preview"] == {"blocks": len(draft), "kept": len(draft)}


def test_no_study_days_no_draft(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    spy: DraftSpy,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(plan_jobs, "first_study_days", lambda *_args, **_kwargs: ())
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    assert spy.previews == []
    assert job.result is not None
    assert job.result["plan"]["preview"] == {"blocks": 0, "kept": 0}
    assert job.preview_expected is False
    assert spy.final_existing == [()]


@pytest.mark.parametrize("dates", [(NEAR_7,), (EXAM_A, NEAR_7)])
def test_a_near_exam_gets_no_draft(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    spy: DraftSpy,
    dates: tuple[dt.date, ...],
) -> None:
    exams = [new_exam(date, name=f"e{i}") for i, date in enumerate(dates, start=1)]
    client = KeyedFakeClient(
        {f"e{i}": [valid()] for i in range(1, len(dates) + 1)}, stream_chunk=16
    )

    job = run(client, _generate(*exams))

    assert job.status == "done", job.error
    assert spy.previews == []
    assert "publish_preview" not in spy.events
    assert job.result is not None
    assert job.result["plan"]["preview"] == {"blocks": 0, "kept": 0}
    assert job.preview_expected is False
    assert spy.final_existing == [()]


def test_an_exam_eight_days_away_gets_a_draft(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], spy: DraftSpy
) -> None:
    a = new_exam(NEAR_8)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    assert len(spy.blocks()) > 0
    assert job.preview_expected is True


def test_claim_lost_when_the_draft_is_published(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    owner_db: psycopg.Connection[DictRow],
    db: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(plan_jobs, "PREVIEW_TICK_SECONDS", DRAFT_TICK)
    publish = JobContext.publish_preview

    def stolen(self: JobContext, preview: Mapping[str, Any]) -> None:
        # Another worker claims the job just before the draft is written.
        owner_db.execute(
            "UPDATE app.jobs SET attempts = attempts + 1 WHERE id = %s", (self.job.id,)
        )
        publish(self, preview)

    monkeypatch.setattr(JobContext, "publish_preview", stolen)
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "running"  # left to the worker that holds it now
    assert job.attempts == 2
    assert job.preview is None
    assert _count(db, "SELECT count(*) FROM app.plan_versions") == 0
    assert _count(db, "SELECT count(*) FROM app.blocks") == 0


def test_the_draft_has_no_study_rounds(
    run: Callable[..., JobRow], new_exam: Callable[..., UUID], db: psycopg.Connection, spy: DraftSpy
) -> None:
    # TEST_PROFILE has no rest days before the exam.
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    preview = spy.previews[0]
    assert preview["blocks"]
    assert {block["kind"] for block in preview["blocks"]}.isdisjoint({"recall", "final_review"})
    rounds = db.execute(
        "SELECT b.starts_at FROM app.blocks b JOIN app.tasks t ON t.id = b.task_id "
        "WHERE t.exam_id = %s AND t.source = 'plan'",
        (a,),
    ).fetchall()
    assert rounds  # the exam has its rounds in the board
    days = set(preview["days"])
    assert len(days) == 2
    assert not [start for (start,) in rounds if start.astimezone(dt.UTC).date().isoformat() in days]


def test_a_retry_starts_without_a_draft_and_writes_a_new_one(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    clock: FrozenClock,
    read_job: ReadJob,
    spy: DraftSpy,
) -> None:
    # e2 fails for now (ai_unavailable, retried): the first attempt still drafts e1 once
    # both ended, and the job is retried; the retry drafts again from what it analyzes.
    a, b = new_exam(EXAM_A, name="e1"), new_exam(EXAM_B, name="e2")
    unavailable = AiError("ai_unavailable", retry=True)
    client = KeyedFakeClient({"e1": [valid()], "e2": [unavailable, valid()]}, stream_chunk=16)

    first = run(client, _generate(a, b), parallel=2)

    assert first.status == "queued"
    assert first.preview is None  # requeue clears the draft
    assert first.preview_expected is None
    assert len(spy.previews) == 1
    _retry(clock)
    second = run(client, {}, job_id=first.id, parallel=2)

    assert second.status == "done", second.error
    assert len(spy.previews) == 2
    assert {block["exam_id"] for block in spy.previews[1]["blocks"]} == {str(b)}
    assert second.preview_expected is True


def test_forty_hebrew_blocks_fit_the_column(
    owner_db: psycopg.Connection[DictRow], make_job: MakeJob, user: Any
) -> None:
    title = "א" * MAX_TITLE_CHARS
    blocks = [
        PreviewBlock(
            exam_id=uuid4(),
            key=f"K{index + 1}",
            task=TaskOut.model_validate(
                {
                    "key": f"K{index + 1}",
                    "title": title,
                    "kind": "simulation_review",
                    "topic_key": "T1",
                    "minutes": 60,
                    "focus": 5,
                    "depends_on": None,
                    "material_key": None,
                    "reason": "",
                }
            ),
            interval=Interval(
                NOW + dt.timedelta(hours=index), NOW + dt.timedelta(hours=index, minutes=45)
            ),
            part_index=10,
            part_count=10,
            why=BlockWhy(code=WhyCode.RECALL_ROUND, round=3, days=14, layer=2),
        )
        for index in range(MAX_PREVIEW_BLOCKS)
    ]
    preview = preview_json(NOW, [NOW.date(), NOW.date()], blocks, plan_jobs.MAX_PREVIEW_BYTES)
    size = len(json.dumps(preview, separators=(",", ":"), ensure_ascii=False).encode())
    assert size <= plan_jobs.MAX_PREVIEW_BYTES
    assert len(preview["blocks"]) == MAX_PREVIEW_BLOCKS
    job_id = make_job(user, JOB_GENERATE_PLAN, {}, status="running", attempts=1)

    assert write_preview(owner_db, job_id, 1, preview)

    row = owner_db.execute(
        "SELECT preview, pg_column_size(preview) AS size FROM app.jobs WHERE id = %s", (job_id,)
    ).fetchone()
    assert row is not None
    assert row["preview"] == preview
    assert row["size"] <= 32768


def test_no_exam_left_to_analyze_takes_the_draft_back(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    db: psycopg.Connection,
    user: Any,
    spy: DraftSpy,
) -> None:
    # The exam was analyzed meanwhile: nothing is analyzed in this job, so no draft comes.
    a = new_exam(EXAM_A)
    _insert_ai_task(db, user, a)

    job = run(FakeAnalysisClient([]), _generate(a))

    assert job.status == "done", job.error
    assert spy.previews == []
    assert job.preview_expected is False
    assert spy.events[:2] == ["preview_expected=True", "progress"]
    assert "preview_expected=False" in spy.events


def test_a_draft_with_no_block_takes_the_draft_back(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    spy: DraftSpy,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(plan_jobs, "preview_blocks", lambda *_args, **_kwargs: ())
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error
    assert spy.previews == []
    assert job.preview_expected is False
    assert job.result is not None
    assert job.result["plan"]["preview"] == {"blocks": 0, "kept": 0}


def test_a_draft_that_fails_takes_the_draft_back(
    run: Callable[..., JobRow],
    new_exam: Callable[..., UUID],
    spy: DraftSpy,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def broken(*_args: Any, **_kwargs: Any) -> Any:
        raise ValueError("draft")

    monkeypatch.setattr(plan_jobs, "preview_json", broken)
    a = new_exam(EXAM_A)

    job = run(StreamingFakeClient([valid()]), _generate(a))

    assert job.status == "done", job.error  # the draft never fails the job
    assert spy.previews == []
    assert job.preview_expected is False
    assert job.result is not None
    assert job.result["plan"]["preview"] == {"blocks": 0, "kept": 0}
