"""The AI jobs: generate a plan from every new exam, and analyze one exam again as a draft.

`generate_plan` analyzes the exams of its payload (a first analysis each, saved with its
topics, tasks and study rounds), then plans the whole board in one transaction of the user
and saves it as a `plan_generated` version. The same transaction ends the user's onboarding
(`profiles.onboarding_completed_at`, written only while it is still null) at the planning
time, so a student who closed the browser during the job finds the plan when back.
When that write ends the onboarding, the same transaction writes the first plan's 50 XP
(`award_first_plan`), and the result says so in `first_plan_xp` (50, or 0 for any later plan).
Failures fall in three groups:

- the account's (`ai_not_configured`, `ai_no_credit`): no new exam starts, and the job fails
  with that code, without a retry and without planning;
- transient (`ai_unavailable`, `storage_unavailable`, any failure marked retry): the job is
  retried while it has attempts; the retry skips every exam this job already analyzed (it
  has AI tasks) or failed for good (an `analyses` row `failed` of this job), so nothing is
  paid twice. On the last attempt it is recorded as that exam's failure;
- the exam's (everything else): recorded as a `failed` analysis, and the job goes on.

Before an exam's first Claude call, an exam whose materials are still being read (`queued`
or `processing`) retries the job as `materials_processing`, without a call; on the last
attempt it is analyzed without them (the analysis warns `materials_not_ready`).

If no exam ends analyzed or skipped, the job fails with the first exam's failure code: a
"done" with an empty board would hide that the AI failed.

The analyses run side by side (S59): a first pass on the worker's connection decides each
exam (skipped, done by an earlier attempt, or to analyze) and checks every exam's materials
before any call; then up to AI_PARALLEL_ANALYSES exams (`ai_parallel_analyses`, 1 is the
serial run) are analyzed at once, each in its own thread on its own connection
(`worker_connection`, the user's data through `user_transaction_on`). A failure never stops
a call already running: an account or transient failure only keeps new exams from starting,
and the job decides once every running exam has ended (the account's first, by the order of
the payload, then a transient one). Each exam's save (its analysis, tasks and rounds) takes
the user's lock, so the saves go one after the other while the Claude calls overlap. The
progress is the exams' combined one (`ExamsProgress`), never reported from inside a
thread's open transaction (a guard raises instead of waiting on a lock).

The draft (S59 phase B): when the board's nearest exam is far enough (`preview_allowed`)
and there are study days to show, the job says so (`preview_expected`, before its first
progress report) and each analyzed exam feeds a TaskStream. The job's thread checks every
PREVIEW_TICK_SECONDS; once each exam's closed tasks reach PREVIEW_READY_PERCENT of its
analysis budget, or the exam ended, it plans the board as it was before this attempt with
those tasks (a saved answer for an exam that ended, nothing for one that failed) and writes
the blocks of the first study days to `app.jobs.preview`, once per attempt. The final
replan gets the draft blocks whose task came back the same as candidates, so they stay
where the student saw them while they are valid; the result counts them
(`plan.preview`). The draft never fails the job: a failure to compute or write it is
logged and the job goes on without one (JobLost still reaches the runner).

Every paid call is written to app.ai_usage as soon as it returns (by the client wrapper),
before anything else is written, so a crash later, or a claim lost during the call, does
not lose the record of money already spent.

The whole side-by-side phase runs inside one `ctx.keeping_alive()`: one ticker renews the
job's lock while the calls are quiet (the SDK drops the API's ping events); each call also
gets `ctx.keepalive`, which there only reports a lost claim. `reanalyze_exam` (one call)
runs its call inside its own `keeping_alive`.

No crash callback (ON_CRASHED) is needed: a job that crashed on every attempt fails as
`worker_crashed`, and it leaves no row in an in-between state (an analysis is written in
one transaction, the plan in another).

Nothing here logs material text, titles, the prompt or the answer: ids, codes and numbers.
"""

import datetime as dt
import json
import logging
import threading
import time
from collections.abc import Callable, Mapping, Sequence
from contextlib import AbstractContextManager
from dataclasses import dataclass
from typing import Any, Final
from uuid import UUID

import psycopg
from psycopg.pq import TransactionStatus

from app.ai.client import AiError, AnalysisClient, AnalysisReply
from app.ai.schema import AnalysisOutput, GapOut, TaskOut
from app.ai.stream_tasks import TaskStream
from app.domain.first_days import (
    Pin,
    PreviewBlock,
    first_study_days,
    pin_blocks,
    pins_for,
    preview_allowed,
    preview_blocks,
    preview_json,
    preview_task_id,
    preview_tasks,
    ready_minutes,
    release_pins,
)
from app.domain.materials import IngestStatus
from app.domain.planner import (
    Exam,
    PlanResult,
    Task,
    UnscheduledReason,
    exam_budgets,
    replan,
)
from app.domain.time import local_date
from app.jobs.plan_parallel import ExamsProgress, NotStarted, Outcome, run_limited
from app.jobs.worker import KEEPALIVE_SECONDS, JobContext, JobFailed, JobLost
from app.services.analysis import (
    AnalysisFailed,
    AnalysisOutcome,
    analyze_exam,
    draft_analysis,
    failed_exams_of_job,
    has_ai_tasks,
    record_failed_analysis,
)
from app.services.board import Board, load_board
from app.services.gamification import award_first_plan
from app.services.plan_writes import VersionReason, apply_result
from app.services.profiles import Conn, complete_onboarding

logger = logging.getLogger(__name__)

ACCOUNT_CODES: Final = frozenset({"ai_not_configured", "ai_no_credit"})
EXAM_MISSING: Final = "exam_missing"
MATERIALS_PROCESSING: Final = "materials_processing"
_INGESTING: Final = (IngestStatus.QUEUED.value, IngestStatus.PROCESSING.value)
# Skipped as a success: the exam got AI tasks, or was deleted, while this job ran.
SKIP_CODES: Final = frozenset({"already_analyzed", EXAM_MISSING})

# How often the ticker renews the lock during a Claude call (a module value, for tests).
TICK_SECONDS: float = KEEPALIVE_SECONDS

# app.jobs.result is CHECK (pg_column_size(result) <= 65536); compact JSON is a close
# measure of the jsonb size, and the margin covers the difference.
MAX_RESULT_BYTES: Final = 56_000
MAX_UNSCHEDULED: Final = 200

# app.jobs.preview is CHECK (pg_column_size(preview) <= 32768); the draft is cut to this
# many bytes of compact UTF-8 JSON, which leaves room for jsonb's own overhead.
MAX_PREVIEW_BYTES: Final = 28_000
# How often the side-by-side phase checks whether every exam is ready for the draft (a
# module value, for tests).
PREVIEW_TICK_SECONDS: float = 0.5


class _KeptAliveClient:
    """An AnalysisClient that runs every call inside the job's keepalive ticker, and writes
    each paid call to app.ai_usage as soon as it returns (for the exam in `exam_id`).

    For reanalyze_exam's single call; generate_plan's threads use _UsageClient.

    The usage is written even when the ticker found the claim lost during the call: the
    money was spent, so the row is written first and JobLost is raised after it.
    """

    def __init__(self, ctx: JobContext, client: AnalysisClient) -> None:
        self._ctx = ctx
        self._client = client
        self.exam_id: UUID | None = None

    def complete(
        self,
        *,
        system: str,
        messages: Sequence[Mapping[str, Any]],
        schema: Mapping[str, Any],
        keepalive: Callable[[], None] | None = None,
        on_text: Callable[[str], None] | None = None,
    ) -> AnalysisReply:
        reply: AnalysisReply | None = None
        try:
            with self._ctx.keeping_alive(interval=TICK_SECONDS):
                reply = self._client.complete(
                    system=system,
                    messages=messages,
                    schema=schema,
                    keepalive=keepalive,
                    on_text=on_text,
                )
        except JobLost:
            if reply is not None:
                self._ctx.record_usage([reply.usage], exam_id=self.exam_id)
            raise
        self._ctx.record_usage([reply.usage], exam_id=self.exam_id)
        return reply


class _UsageClient:
    """An AnalysisClient for one exam's thread: it writes each paid call to app.ai_usage,
    for its own exam, as soon as the call returns.

    No ticker of its own: generate_plan runs one for the whole side-by-side phase. The row
    is written before anything else (the owner write is not fenced on the claim), so a
    claim found lost right after the call (JobLost from the next progress report) still
    leaves the record of the money spent. The exam is fixed here, never shared between
    threads.
    """

    def __init__(self, ctx: JobContext, client: AnalysisClient, exam_id: UUID) -> None:
        self._ctx = ctx
        self._client = client
        self._exam_id = exam_id

    def complete(
        self,
        *,
        system: str,
        messages: Sequence[Mapping[str, Any]],
        schema: Mapping[str, Any],
        keepalive: Callable[[], None] | None = None,
        on_text: Callable[[str], None] | None = None,
    ) -> AnalysisReply:
        reply = self._client.complete(
            system=system,
            messages=messages,
            schema=schema,
            keepalive=keepalive,
            on_text=on_text,
        )
        self._ctx.record_usage([reply.usage], exam_id=self._exam_id)
        return reply


def _ai_client(ctx: JobContext) -> AnalysisClient:
    try:
        return ctx.ai_client()
    except AiError as error:
        raise JobFailed(error.code) from None


def _client(ctx: JobContext) -> _KeptAliveClient:
    return _KeptAliveClient(ctx, _ai_client(ctx))


def _uuid(value: object) -> UUID:
    try:
        return UUID(str(value))
    except ValueError:
        raise JobFailed(EXAM_MISSING) from None


def _exam_ids(payload: Mapping[str, Any]) -> list[UUID]:
    raw = payload.get("exam_ids")
    if not isinstance(raw, list) or not raw:
        raise JobFailed(EXAM_MISSING)
    return list(dict.fromkeys(_uuid(value) for value in raw))


def _budgets(conn: Conn, user_id: UUID, now: dt.datetime) -> tuple[dict[UUID, int], dt.date]:
    """Every live upcoming exam's budget (analyzed ones too: they share the same days)."""
    board = load_board(conn, user_id, now)
    budgets = exam_budgets(board.profile, board.exams, now)
    return budgets, local_date(now, board.profile.timezone)


def _gaps(gaps: Sequence[GapOut]) -> list[dict[str, str]]:
    return [{"topic": gap.topic, "note": gap.note} for gap in gaps]


def _empty(exam_id: UUID, status: str, budget: int, error: str | None = None) -> dict[str, Any]:
    entry: dict[str, Any] = {"exam_id": str(exam_id), "status": status}
    if error is not None:
        entry["error"] = error
    entry.update(
        topics=0, tasks=0, gaps=[], warnings=[], dropped=[], total_minutes=0, budget_minutes=budget
    )
    return entry


def _analyzed(exam_id: UUID, outcome: AnalysisOutcome) -> dict[str, Any]:
    return {
        "exam_id": str(exam_id),
        "status": "analyzed",
        "analysis_id": str(outcome.analysis_id),
        "topics": len(outcome.topic_ids),
        "tasks": len(outcome.task_ids),
        "gaps": _gaps(outcome.gaps),
        "warnings": list(outcome.warnings),
        "dropped": list(outcome.dropped),
        "total_minutes": outcome.total_minutes,
        "budget_minutes": outcome.budget_minutes,
    }


def _earlier(
    conn: Conn, user_id: UUID, job_id: UUID, exam_id: UUID, budget: int
) -> dict[str, Any] | None:
    """What an earlier attempt of this job did to the exam: its analysis or its failure."""
    row = conn.execute(
        "SELECT id, status, error, output, warnings, dropped, total_minutes, budget_minutes "
        "FROM app.analyses WHERE user_id = %s AND job_id = %s AND exam_id = %s "
        "AND status IN ('applied', 'failed') ORDER BY created_at DESC, id LIMIT 1",
        (user_id, job_id, exam_id),
    ).fetchone()
    if row is None:
        return None
    if row["status"] == "failed":
        return _empty(exam_id, "failed", budget, row["error"])
    output = row["output"]
    return {
        "exam_id": str(exam_id),
        "status": "analyzed",
        "analysis_id": str(row["id"]),
        "topics": len(output.get("topics", [])),
        "tasks": len(output.get("tasks", [])),
        "gaps": [{"topic": g["topic"], "note": g["note"]} for g in output.get("gaps", [])],
        "warnings": list(row["warnings"] or []),
        "dropped": list(row["dropped"] or []),
        "total_minutes": row["total_minutes"] or 0,
        "budget_minutes": row["budget_minutes"] or 0,
    }


def _ingesting(conn: Conn, user_id: UUID, exam_id: UUID) -> bool:
    """Whether a material of the exam is still being read (queued or processing)."""
    row = conn.execute(
        "SELECT EXISTS (SELECT 1 FROM app.materials WHERE user_id = %s AND exam_id = %s "
        "AND ingest_status = ANY(%s)) AS found",
        (user_id, exam_id, list(_INGESTING)),
    ).fetchone()
    return row is not None and bool(row["found"])


def _wait_for_materials(ctx: JobContext, exam_id: UUID) -> None:
    """Retry the job (no call, nothing paid) while the exam's materials are being read.

    On the last attempt the exam is analyzed without them, and the analysis warns.
    """
    if ctx.last_attempt:
        return
    with ctx.user_transaction() as conn:
        ingesting = _ingesting(conn, ctx.job.user_id, exam_id)
    if ingesting:
        logger.info("job %s exam %s waits for its materials", ctx.job.id, exam_id)
        raise JobFailed(MATERIALS_PROCESSING, retry=True)


def _outside_transaction(
    conn: psycopg.Connection[Any], report: Callable[[str, int], None]
) -> Callable[[str, int], None]:
    """`report`, refused (RuntimeError) while `conn` is inside a transaction.

    A report waits on ExamsProgress's lock and then on the owner lock and its write. From
    inside the thread's transaction, which may hold the user's row lock, that wait could
    deadlock through the Python locks and the database, where Postgres cannot see it.
    """

    def guarded(stage: str, percent: int) -> None:
        if conn.info.transaction_status != TransactionStatus.IDLE:
            raise RuntimeError("progress reported from inside the thread's transaction")
        report(stage, percent)

    return guarded


def _shrink(result: dict[str, Any], gaps: int, unscheduled: int) -> dict[str, Any]:
    exams = [dict(exam, gaps=list(exam.get("gaps", []))[:gaps]) for exam in result["exams"]]
    plan = dict(
        result["plan"], unscheduled=list(result["plan"].get("unscheduled", []))[:unscheduled]
    )
    return dict(result, exams=exams, plan=plan)


def _size(result: Mapping[str, Any]) -> int:
    return len(json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode())


def fit_result(result: dict[str, Any]) -> dict[str, Any]:
    """The result cut to fit app.jobs.result: fewer unscheduled tasks, then fewer gaps.

    The counts stay whole (unscheduled_count, tasks); the cut lists are kept in full in
    app.analyses (the gaps) and in the board (what is unscheduled).
    """
    for gaps, unscheduled in ((20, 200), (20, 100), (10, 100), (10, 50), (5, 50), (0, 0)):
        if _size(result) <= MAX_RESULT_BYTES:
            return result
        result = _shrink(result, gaps, unscheduled)
    return result


_NO_PREVIEW: Final[Mapping[str, int]] = {"blocks": 0, "kept": 0}


def _plan_result(
    version_id: UUID | None, result: PlanResult, preview: Mapping[str, int] = _NO_PREVIEW
) -> dict[str, Any]:
    """The plan part of the job's result. `preview` counts the draft's blocks and how many
    of them the final board kept where the draft showed them."""
    # An optional task that did not fit (optional_no_time) is no reason for a warning: the
    # unscheduled list and count are the core's, and the optional ones are only counted.
    core = [i for i in result.unscheduled if i.reason is not UnscheduledReason.OPTIONAL_NO_TIME]
    return {
        "version_id": None if version_id is None else str(version_id),
        "blocks": len(result.blocks),
        "unscheduled": [
            {"task_id": str(item.task_id), "reason": item.reason.value}
            for item in core[:MAX_UNSCHEDULED]
        ],
        "unscheduled_count": len(core),
        "unscheduled_optional": len(result.unscheduled) - len(core),
        "shortfalls": [
            {"exam_id": str(s.exam_id), "minutes": s.minutes, "daily_minutes": s.daily_minutes}
            for s in result.shortfalls
        ],
        "warnings": [warning.code.value for warning in result.warnings],
        "preview": dict(preview),
    }


def _no_draft(ctx: JobContext) -> None:
    """Tell the browser no draft will come after all (preview_expected false).

    A failure to write it is logged and passed over, like the draft's own; JobLost goes
    on to the runner.
    """
    try:
        ctx.set_preview_expected(False)
    except Exception as error:
        logger.warning("job %s preview_expected not written: %s", ctx.job.id, type(error).__name__)


class _DraftSource:
    """One analyzed exam's part of the draft, safe across threads.

    While the exam runs: the tasks its stream closed, ready once they add up to `ready`
    minutes. Once it ended: the answer it saved (after trim_to_budget), or nothing when it
    failed or was skipped. A failed exam's stream still holds text of an answer that was
    never saved, so it is not read again.
    """

    def __init__(self, exam: Exam, ready: int) -> None:
        self.exam = exam
        self.ready = ready
        self.stream = TaskStream()
        self._lock = threading.Lock()
        self._ended = False
        self._output: AnalysisOutput | None = None

    def end(self, output: AnalysisOutput | None) -> None:
        with self._lock:
            self._ended = True
            self._output = output

    def read(self) -> tuple[bool, Sequence[TaskOut], Mapping[str, int]]:
        """(ready, the tasks, their topics' weights), all from one moment."""
        # The stream is read under this lock: an exam that fails meanwhile is not read.
        with self._lock:
            if self._ended:
                if self._output is None:
                    return True, (), {}
                saved = {topic.key: topic.weight for topic in self._output.topics}
                return True, tuple(self._output.tasks), saved
            tasks, weights = self.stream.snapshot()
        return sum(task.minutes for task in tasks) >= self.ready, tasks, weights


class _Draft:
    """The draft of the first study days, written at most once per attempt of the job.

    `tick` runs in the job's own thread (run_limited's tick): once every analyzed exam is
    ready, it plans the snapshot's tasks with each exam's tasks and publishes the blocks
    of `days`. A draft with no block is not written, and not tried again. A failure to
    compute or write it is logged and leaves the job without a draft (it never fails the
    job); JobLost goes on to the runner. Either way preview_expected turns false.
    """

    def __init__(
        self,
        ctx: JobContext,
        snapshot: Board,
        days: Sequence[dt.date],
        sources: Sequence[_DraftSource],
    ) -> None:
        self._ctx = ctx
        self._snapshot = snapshot
        self._days = tuple(days)
        self.sources = {source.exam.id: source for source in sources}
        self._tried = False
        self.blocks: tuple[PreviewBlock, ...] = ()

    def tick(self) -> None:
        if self._tried:
            return
        reads = [(source, source.read()) for source in self.sources.values()]
        if not all(ready for _source, (ready, _tasks, _weights) in reads):
            return
        self._tried = True
        ctx = self._ctx
        try:
            at = ctx.clock()
            blocks = self._compute(at, [(s, tasks, weights) for s, (_, tasks, weights) in reads])
            if blocks:
                data = preview_json(at, self._days, blocks, MAX_PREVIEW_BYTES)
                ctx.publish_preview(data)
        except Exception as error:
            # Class name only: a message can quote a title.
            logger.warning("job %s preview failed: %s", ctx.job.id, type(error).__name__)
            blocks = ()
        if not blocks:
            _no_draft(ctx)
            return
        self.blocks = blocks[: len(data["blocks"])]
        logger.info(
            "job %s preview after %d ms blocks=%d",
            ctx.job.id,
            (at - ctx.now).total_seconds() * 1000,
            len(self.blocks),
        )

    def _compute(
        self,
        at: dt.datetime,
        reads: Sequence[tuple[_DraftSource, Sequence[TaskOut], Mapping[str, int]]],
    ) -> tuple[PreviewBlock, ...]:
        job_id = self._ctx.job.id
        snapshot = self._snapshot
        tasks: list[Task] = list(snapshot.tasks)
        made_from: dict[UUID, tuple[UUID, TaskOut]] = {}
        for source, items, weights in reads:
            exam_id = source.exam.id
            by_id: dict[UUID, TaskOut] = {}
            for item in items:  # the first of a repeated key, as preview_tasks keeps it
                by_id.setdefault(preview_task_id(job_id, exam_id, item.key), item)
            for task in preview_tasks(job_id, source.exam, items, weights):
                made_from[task.id] = (exam_id, by_id[task.id])
                tasks.append(task)
        planned = preview_blocks(
            snapshot.profile,
            snapshot.exams,
            tasks,
            snapshot.existing,
            now=at,
            days=self._days,
            preview_ids=made_from.keys(),
        )
        result: list[PreviewBlock] = []
        for block in planned:
            exam_id, item = made_from[block.task_id]
            result.append(
                PreviewBlock(
                    exam_id=exam_id,
                    key=item.key,
                    task=item,
                    interval=block.interval,
                    part_index=block.part_index,
                    part_count=block.part_count,
                    why=block.why,
                )
            )
        return tuple(result)


def _final_plan(
    board: Board,
    preview: Sequence[PreviewBlock],
    outcomes: Mapping[UUID, AnalysisOutcome],
    now: dt.datetime,
) -> tuple[PlanResult, dict[str, int]]:
    """The final replan, with the draft blocks that still hold handed to it as candidates;
    the result, and the preview's counts for the job's result.

    A draft block holds when its task came back the same in the saved answer of an exam
    analyzed in this attempt (pins_for). Kept: the result's blocks at a pin's interval,
    for the pin's task.
    """
    if not preview:
        return replan(board.profile, board.exams, board.tasks, board.existing, board.now), dict(
            _NO_PREVIEW
        )
    final_tasks = {
        (exam_id, task.key): (outcome.task_ids[task.key], task)
        for exam_id, outcome in outcomes.items()
        for task in outcome.output.tasks
    }
    pins: tuple[Pin, ...] = pins_for(preview, final_tasks, now)
    result = release_pins(
        replan(
            board.profile,
            board.exams,
            board.tasks,
            [*board.existing, *pin_blocks(pins)],
            board.now,
        ),
        pins,
    )
    held = {(pin.task_id, pin.interval) for pin in pins}
    kept = sum(1 for block in result.blocks if (block.task_id, block.interval) in held)
    return result, {"blocks": len(preview), "kept": kept}


@dataclass(frozen=True)
class _Pending:
    """An exam that needs a call, at its place in the payload."""

    index: int
    exam_id: UUID
    budget: int


@dataclass(frozen=True)
class _Stop:
    """An exam failure that stops the job: the account's, or a transient one before the
    last attempt (retried). Decided once every running exam has ended."""

    code: str
    account: bool


type _Transaction = Callable[[], AbstractContextManager[psycopg.Connection[Any]]]


def _analyze_one(
    ctx: JobContext,
    client: AnalysisClient,
    conn: psycopg.Connection[Any],
    exam: _Pending,
    today: dt.date,
    progress: Callable[[str, int], None],
    source: _DraftSource | None = None,
) -> tuple[dict[str, Any] | _Stop, AnalysisOutcome | None]:
    """Analyze one exam in its thread, on `conn`: its result entry, or why the job stops;
    and what was saved, when the exam was analyzed."""
    exam_id, budget = exam.exam_id, exam.budget

    def transaction() -> AbstractContextManager[psycopg.Connection[Any]]:
        return ctx.user_transaction_on(conn)

    try:
        outcome = analyze_exam(
            transaction=transaction,
            storage=ctx.storage,
            client=_UsageClient(ctx, client, exam_id),
            settings=ctx.settings,
            user_id=ctx.job.user_id,
            exam_id=exam_id,
            budget_minutes=budget,
            today=today,
            now=ctx.now,
            progress=_outside_transaction(conn, progress),
            keepalive=ctx.keepalive,
            job_id=ctx.job.id,
            stream=None if source is None else source.stream,
        )
    except AnalysisFailed as failed:
        # Ended at once: the draft must not read the stream of an answer that failed.
        if source is not None:
            source.end(None)
        code = failed.code
        logger.info("job %s exam %s analysis failed: %s", ctx.job.id, exam_id, code)
        if code in ACCOUNT_CODES:
            return _Stop(code, account=True), None
        if code in SKIP_CODES:
            return _empty(exam_id, "skipped", budget), None
        if failed.retry and not ctx.last_attempt:
            return _Stop(code, account=False), None
        _record_failed(ctx, transaction, exam_id, code)
        return _empty(exam_id, "failed", budget, code), None
    return _analyzed(exam_id, outcome), outcome


def _record_failed(ctx: JobContext, transaction: _Transaction, exam_id: UUID, code: str) -> None:
    """Write the exam's failed analysis; a failure to write it is logged and passed over.

    Raising here would retry the job, and the retry would pay for this exam again: without
    the row the exam stays failed only in this attempt's result.
    """
    try:
        with transaction() as conn:
            record_failed_analysis(conn, ctx.job.user_id, exam_id, ctx.job.id, code)
    except Exception as error:
        sqlstate = error.sqlstate if isinstance(error, psycopg.Error) else None
        logger.error(
            "job %s exam %s failed analysis not recorded: %s sqlstate=%s",
            ctx.job.id,
            exam_id,
            type(error).__name__,
            sqlstate,
        )


def _analyze_all(
    ctx: JobContext,
    pending: Sequence[_Pending],
    today: dt.date,
    draft: _Draft | None = None,
) -> tuple[list[dict[str, Any]], dict[UUID, AnalysisOutcome]]:
    """Analyze the pending exams side by side: their entries in the same order, and what
    was saved for each exam analyzed.

    With a draft, each exam's stream feeds it, and the job's thread checks every
    PREVIEW_TICK_SECONDS whether to write it. JobFailed once every running exam has
    ended, when one of them stops the job.
    """
    client = _ai_client(ctx)
    exams_progress = ExamsProgress(ctx.progress, count=len(pending))
    saved: dict[UUID, AnalysisOutcome] = {}
    saved_lock = threading.Lock()

    def analyze(index: int, exam: _Pending) -> Outcome[dict[str, Any] | _Stop]:
        source = None if draft is None else draft.sources[exam.exam_id]
        # The claim's last check before an exam's save is analyze_exam's progress("saving"):
        # its heartbeat raises JobLost when the claim was lost, and nothing is saved. That
        # gate holds because ExamsProgress always reports an exam entering saving, even
        # when neither the combined stage nor the percent changed.
        outcome: AnalysisOutcome | None = None
        try:
            with ctx.worker_connection() as conn:
                value, outcome = _analyze_one(
                    ctx,
                    client,
                    conn,
                    exam,
                    today,
                    exams_progress.for_exam(index),
                    source,
                )
        finally:
            # Ended, whatever happened: only a saved answer feeds the draft from now on.
            if source is not None:
                source.end(None if outcome is None else outcome.output)
        if outcome is not None:
            with saved_lock:
                saved[exam.exam_id] = outcome
        exams_progress.done(index)
        return Outcome(value, stop=isinstance(value, _Stop))

    def tick() -> None:
        ctx.keepalive()
        if draft is not None:
            draft.tick()

    with ctx.keeping_alive(interval=TICK_SECONDS):
        outcomes = run_limited(
            pending,
            analyze,
            limit=ctx.settings.ai_parallel_analyses,
            tick=tick,
            tick_seconds=PREVIEW_TICK_SECONDS,
        )

    stops = [o.value for o in outcomes if isinstance(o, Outcome) and isinstance(o.value, _Stop)]
    account = next((stop for stop in stops if stop.account), None)
    if account is not None:
        raise JobFailed(account.code)
    if stops:
        raise JobFailed(stops[0].code, retry=True)
    entries: list[dict[str, Any]] = []
    for outcome in outcomes:
        # Nothing stopped, so every exam was started and ended with its entry.
        if isinstance(outcome, NotStarted) or isinstance(outcome.value, _Stop):
            raise RuntimeError("an exam was not analyzed although nothing stopped the job")
        entries.append(outcome.value)
    return entries, saved


def generate_plan(ctx: JobContext) -> dict[str, Any]:
    exam_ids = _exam_ids(ctx.job.payload)
    user_id = ctx.job.user_id
    with ctx.user_transaction() as conn:
        # The board before any analysis of this attempt: what the draft is planned on.
        snapshot = load_board(conn, user_id, ctx.now)
        failed_before = failed_exams_of_job(conn, user_id, ctx.job.id)
    # Every live upcoming exam's budget (analyzed ones too: they share the same days).
    budgets = exam_budgets(snapshot.profile, snapshot.exams, ctx.now)
    today = local_date(ctx.now, snapshot.profile.timezone)
    # A draft only when the nearest exam of the board is far enough and there are study
    # days to show. The server decides, and says so before the first progress report.
    days = (
        first_study_days(snapshot.profile, snapshot.exams, ctx.now)
        if preview_allowed(snapshot.profile, snapshot.exams, ctx.now)
        else ()
    )
    ctx.set_preview_expected(bool(days))
    ctx.progress("reading_materials", 2)

    # The first pass, on the worker's connection and without a call: what each exam needs.
    exams: list[dict[str, Any] | None] = [None] * len(exam_ids)
    pending: list[_Pending] = []
    for index, exam_id in enumerate(exam_ids):
        budget = budgets.get(exam_id)
        if budget is None:  # deleted, past, or not this user's
            exams[index] = _empty(exam_id, "skipped", 0)
            continue
        with ctx.user_transaction() as conn:
            analyzed = has_ai_tasks(conn, user_id, exam_id)
            earlier = (
                _earlier(conn, user_id, ctx.job.id, exam_id, budget)
                if analyzed or exam_id in failed_before
                else None
            )
        if earlier is not None:  # this job's earlier attempt analyzed it or failed it
            exams[index] = earlier
            continue
        if analyzed:  # analyzed by another job meanwhile
            exams[index] = _empty(exam_id, "skipped", budget)
            continue
        _wait_for_materials(ctx, exam_id)
        pending.append(_Pending(index, exam_id, budget))

    # The client is built only when an exam needs a call: a retry with only planning left
    # must not fail on a client it does not use.
    draft: _Draft | None = None
    outcomes: dict[UUID, AnalysisOutcome] = {}
    if pending:
        if days:
            exams_by_id = {exam.id: exam for exam in snapshot.exams}
            sources = [
                _DraftSource(
                    exams_by_id[exam.exam_id],
                    ready_minutes(exam.budget, ctx.settings.max_analysis_minutes),
                )
                for exam in pending
            ]
            draft = _Draft(ctx, snapshot, days, sources)
        entries, outcomes = _analyze_all(ctx, pending, today, draft)
        for exam, entry in zip(pending, entries, strict=True):
            exams[exam.index] = entry
    elif days:
        # Nothing left to analyze in this attempt (a retry, or analyzed meanwhile).
        _no_draft(ctx)
    preview = () if draft is None else draft.blocks
    exams_done = [entry for entry in exams if entry is not None]

    if not any(exam["status"] in ("analyzed", "skipped") for exam in exams_done):
        first = next(exam["error"] for exam in exams_done if exam["status"] == "failed")
        raise JobFailed(first)

    ctx.progress("planning", 88)
    # One transaction: the board is locked from its load to the write. A progress report
    # cannot run inside it (it renews the lock as the owner), so "saving_plan" is not sent.
    # The time after the analyses (minutes after the claim): nothing is planned before it.
    now = ctx.clock()
    with ctx.user_transaction() as conn:
        board = load_board(conn, user_id, now, lock=True)
        started = time.perf_counter()
        result, preview_counts = _final_plan(board, preview, outcomes, now)
        logger.info("job %s plan took %d ms", ctx.job.id, (time.perf_counter() - started) * 1000)
        logger.info(
            "job %s plan after %d ms preview_kept=%d/%d",
            ctx.job.id,
            (now - ctx.now).total_seconds() * 1000,
            preview_counts["kept"],
            preview_counts["blocks"],
        )
        version_id = apply_result(conn, user_id, board, result, VersionReason.PLAN_GENERATED)
        # Only a board with a task ends the onboarding: a job whose exams were all deleted
        # or past (all skipped) plans nothing. The plan that ends it earns the first plan's
        # XP, in this transaction: if it rolls back, the XP goes with it.
        first_plan_xp = 0
        if board.tasks and complete_onboarding(conn, user_id, now):
            first_plan_xp = award_first_plan(conn, user_id, board.profile, now).xp_change
    return fit_result(
        {
            "exams": exams_done,
            "plan": _plan_result(version_id, result, preview_counts),
            "first_plan_xp": first_plan_xp,
        }
    )


def reanalyze_exam(ctx: JobContext) -> dict[str, Any]:
    user_id = ctx.job.user_id
    exam_id = _uuid(ctx.job.payload.get("exam_id"))
    with ctx.user_transaction() as conn:
        budgets, today = _budgets(conn, user_id, ctx.now)
    if exam_id not in budgets:  # deleted, past, or not this user's
        raise JobFailed(EXAM_MISSING)
    _wait_for_materials(ctx, exam_id)
    client = _client(ctx)
    client.exam_id = exam_id
    try:
        outcome = draft_analysis(
            transaction=ctx.user_transaction,
            storage=ctx.storage,
            client=client,
            settings=ctx.settings,
            user_id=user_id,
            exam_id=exam_id,
            budget_minutes=budgets[exam_id],
            today=today,
            progress=ctx.progress,
            keepalive=ctx.keepalive,
            job_id=ctx.job.id,
        )
    except AnalysisFailed as failed:
        logger.info("job %s exam %s reanalysis failed: %s", ctx.job.id, exam_id, failed.code)
        # The worker retries only while attempts remain; account codes never retry.
        raise JobFailed(
            failed.code, retry=failed.retry and failed.code not in ACCOUNT_CODES
        ) from None
    return {
        "analysis_id": str(outcome.analysis_id),
        "exam_id": str(exam_id),
        "tasks": outcome.tasks,
        "topics": outcome.topics,
        "gaps": _gaps(outcome.gaps),
        "warnings": list(outcome.warnings),
        "dropped": list(outcome.dropped),
        "total_minutes": outcome.total_minutes,
        "budget_minutes": outcome.budget_minutes,
    }
