"""The draft of the first study days (S59): pure, no database.

While the analyses still stream, the job plans the tasks that already closed with the
same planner (`replan`) and shows the blocks of the first PREVIEW_DAYS study days as a
draft (`app.jobs.preview`). The draft has no study rounds: `insert_rounds` adds them
only when the analysis is saved, and they hardly ever fall on the first days.

When the job ends, a draft block whose task came back unchanged in the final answer is
handed to the final replan as a planned, unpinned block (a candidate): the planner keeps
it in place while it is valid (`valid_blocks`), and moves it otherwise. Such a block was
never written to `app.blocks`, so `release_pins` turns it back into a new block with the
reason the draft gave it.

The draft's task and topic ids are uuid5 of the job, the exam and the answer's key, so
the same stream gives the same draft.
"""

import datetime as dt
import json
import math
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any, Final
from uuid import UUID, uuid5

from app.ai.schema import TaskOut
from app.domain.planner import (
    BlockStatus,
    BlockWhy,
    Exam,
    ExistingBlock,
    Interval,
    PlannedBlock,
    PlanResult,
    Profile,
    Task,
    TaskKind,
    exam_study_dates,
    replan,
    start_minute,
    study_date,
)
from app.domain.rounds import analysis_budget

PREVIEW_DAYS: Final = 2
# Decision 12 of the S59 plan, set by Eyal on 3.12.2026 after the bank (Task 10).
PREVIEW_READY_PERCENT: Final = 75
# No draft when the nearest exam is closer than this, in calendar days of the profile's
# time zone (decision of 3.12.2026): on a short window the final board moved a quarter of
# the draft's blocks and pinning them left core work out.
PREVIEW_MIN_DAYS_TO_EXAM: Final = 8
MAX_PREVIEW_BLOCKS: Final = 40
PREVIEW_VERSION: Final = 1

# The namespace of the draft's task, topic and pin ids. Fixed: the ids must not change
# between two calls, or between the draft and the end of the job.
PREVIEW_NAMESPACE: Final = UUID("c2998708-8e23-4adb-86f5-63b095fb748b")


def first_study_days(
    profile: Profile, exams: Sequence[Exam], now: dt.datetime, count: int = PREVIEW_DAYS
) -> tuple[dt.date, ...]:
    """The first `count` dates of the union of exam_study_dates(profile, exams, now)."""
    if not exams:
        return ()
    dates = exam_study_dates(profile, exams, now)
    return tuple(sorted(set().union(*dates.values())))[:count]


def preview_allowed(profile: Profile, exams: Sequence[Exam], now: dt.datetime) -> bool:
    """Whether the job may write a draft: there is an exam, and the nearest one is at least
    PREVIEW_MIN_DAYS_TO_EXAM calendar days after today in the profile's time zone."""
    if not exams:
        return False
    today = now.astimezone(profile.timezone).date()
    nearest = min(exam.exam_date for exam in exams)
    return (nearest - today).days >= PREVIEW_MIN_DAYS_TO_EXAM


def ready_minutes(
    budget_minutes: int, max_analysis_minutes: int, percent: int = PREVIEW_READY_PERCENT
) -> int:
    """The closed tasks' minutes at which an exam is ready for the draft.

    ceil(min(analysis_budget(budget), max_analysis_minutes) * percent / 100): the share of
    the analysis budget _prepare gives Claude (minimum_budget, which only raises it, is
    left out, so the bar is never higher than what Claude was asked for).
    """
    budget = min(analysis_budget(budget_minutes), max_analysis_minutes)
    return math.ceil(max(budget, 0) * percent / 100)


def preview_task_id(job_id: UUID, exam_id: UUID, key: str) -> UUID:
    """The draft's id of an answer key ("K3" for a task, "T3" for a topic)."""
    return uuid5(PREVIEW_NAMESPACE, f"{job_id}:{exam_id}:{key}")


def drop_dangling(tasks: Sequence[Task]) -> tuple[Task, ...]:
    """The tasks in order, each kept only when it depends on nothing or on a task kept
    before it.

    A dependency on a task that is missing, that comes later (a forward dependency or a
    cycle) is dropped, and so is every task that depends on a dropped one, transitively:
    a later task can only depend on what was kept before it.
    """
    kept: list[Task] = []
    kept_ids: set[UUID] = set()
    for task in tasks:
        if task.depends_on is None or task.depends_on in kept_ids:
            kept.append(task)
            kept_ids.add(task.id)
    return tuple(kept)


def preview_tasks(
    job_id: UUID, exam: Exam, tasks: Sequence[TaskOut], topic_weights: Mapping[str, int]
) -> tuple[Task, ...]:
    """The planner tasks the board would have for these AI tasks after save_analysis.

    In the answer's order (load_board orders by position, which is the answer's order),
    with the fields load_board maps for a task of source 'ai': status todo, no bite, no
    gap, not optional. A task whose topic did not close yet (its key is not in
    topic_weights), or whose key was seen before, is dropped; so is a task that depends
    on itself or on a task not kept before it (see drop_dangling). No study rounds:
    insert_rounds adds them only when the analysis is saved.
    """
    seen: set[str] = set()
    kept: set[str] = set()
    result: list[Task] = []
    for item in tasks:
        if item.key in seen:
            continue
        seen.add(item.key)
        if item.topic_key is not None and item.topic_key not in topic_weights:
            continue
        # Checked here, on the keys: Task refuses a self dependency, and a forward one
        # would point at an id not made yet.
        if item.depends_on is not None and item.depends_on not in kept:
            continue
        kept.add(item.key)
        result.append(
            Task(
                id=preview_task_id(job_id, exam.id, item.key),
                exam_id=exam.id,
                kind=TaskKind(item.kind),
                estimated_minutes=item.minutes,
                focus=item.focus,
                depends_on=(
                    None
                    if item.depends_on is None
                    else preview_task_id(job_id, exam.id, item.depends_on)
                ),
                topic_id=(
                    None
                    if item.topic_key is None
                    else preview_task_id(job_id, exam.id, item.topic_key)
                ),
                topic_weight=None if item.topic_key is None else topic_weights[item.topic_key],
            )
        )
    return drop_dangling(result)


def preview_blocks(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    existing: Sequence[ExistingBlock],
    now: dt.datetime,
    days: Collection[dt.date],
    preview_ids: Collection[UUID],
) -> tuple[PlannedBlock, ...]:
    """The new blocks replan gives the draft's tasks on these days.

    Only new blocks (block_id None) of tasks in preview_ids whose study date is in
    `days`, sorted by start, at most MAX_PREVIEW_BLOCKS; each keeps the planner's why.
    """
    result = replan(profile, exams, tasks, existing, now)
    blocks = [
        block
        for block in result.blocks
        if block.block_id is None
        and block.task_id in preview_ids
        and study_date(profile, block.interval.start) in days
    ]
    blocks.sort(key=lambda block: block.interval.start)
    return tuple(blocks[:MAX_PREVIEW_BLOCKS])


@dataclass(frozen=True, slots=True, kw_only=True)
class PreviewBlock:
    """A block of the draft. `task` is the TaskOut it was planned from; it is compared
    with the final answer (pins_for) and is not written to the JSON beyond its title and
    kind."""

    exam_id: UUID
    key: str
    task: TaskOut
    interval: Interval
    part_index: int
    part_count: int
    why: BlockWhy | None


def _why(why: BlockWhy | None) -> dict[str, Any] | None:
    """The reason as why_json (app/services/plan_writes.py) stores it: code, plus round,
    days and layer only when set."""
    if why is None:
        return None
    fields: dict[str, Any] = {"code": why.code.value}
    for name in ("round", "days", "layer"):
        value = getattr(why, name)
        if value is not None:
            fields[name] = value
    return fields


def _iso(instant: dt.datetime) -> str:
    return instant.astimezone(dt.UTC).isoformat()


def _block_json(block: PreviewBlock) -> dict[str, Any]:
    return {
        "exam_id": str(block.exam_id),
        "key": block.key,
        "title": block.task.title,
        "kind": block.task.kind,
        "starts_at": _iso(block.interval.start),
        "ends_at": _iso(block.interval.end),
        "part_index": block.part_index,
        "part_count": block.part_count,
        "why": _why(block.why),
    }


def _compact_size(data: Mapping[str, Any]) -> int:
    """The bytes of the compact UTF-8 JSON (how jsonb keeps text, not \\u escapes)."""
    return len(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())


def preview_json(
    written_at: dt.datetime,
    days: Sequence[dt.date],
    blocks: Sequence[PreviewBlock],
    max_bytes: int,
) -> dict[str, Any]:
    """The app.jobs.preview object, cut from the end while its compact JSON is over
    max_bytes. The blocks go in the order given (preview_blocks sorts them by start).

    The cut stops at no blocks: with a max_bytes so small that even the object without
    blocks is over it, that object comes back over the limit. The job's limit (28,000) is far
    above that size, so only a tiny max_bytes reaches it.
    """
    items = [_block_json(block) for block in blocks]
    data: dict[str, Any] = {
        "v": PREVIEW_VERSION,
        "written_at": _iso(written_at),
        "days": [day.isoformat() for day in days],
        "blocks": items,
    }
    while items and _compact_size(data) > max_bytes:
        items.pop()
    return data


@dataclass(frozen=True, slots=True, kw_only=True)
class Pin:
    """A draft block the final replan gets as a candidate block of the final task."""

    block_id: UUID
    task_id: UUID
    interval: Interval
    why: BlockWhy | None


def _same_task(draft: TaskOut, final: TaskOut) -> bool:
    return (
        draft.title == final.title
        and draft.kind == final.kind
        and draft.minutes == final.minutes
        and draft.focus == final.focus
        and draft.topic_key == final.topic_key
        and draft.depends_on == final.depends_on
    )


def pins_for(
    preview: Sequence[PreviewBlock],
    final_tasks: Mapping[tuple[UUID, str], tuple[UUID, TaskOut]],
    now: dt.datetime,
) -> tuple[Pin, ...]:
    """The draft blocks that hold in the final board.

    A block holds when the final task of the same (exam_id, key) exists, equals the
    draft's TaskOut on title, kind, minutes, focus, topic_key and depends_on (a second
    attempt or trim_to_budget may give the key another task), and the block starts at
    or after start_minute(now). The pin's id is uuid5 of the final task and the start.
    """
    first = start_minute(now)
    pins: list[Pin] = []
    for block in preview:
        found = final_tasks.get((block.exam_id, block.key))
        if found is None:
            continue
        task_id, final = found
        if not _same_task(block.task, final) or block.interval.start < first:
            continue
        pins.append(
            Pin(
                block_id=uuid5(
                    PREVIEW_NAMESPACE, f"pin:{task_id}:{block.interval.start.isoformat()}"
                ),
                task_id=task_id,
                interval=block.interval,
                why=block.why,
            )
        )
    return tuple(pins)


def pin_blocks(pins: Sequence[Pin]) -> tuple[ExistingBlock, ...]:
    """The pins as planned, unpinned blocks: candidates the planner keeps only while
    they are valid (a pinned block would be fixed, kept even when it no longer fits)."""
    return tuple(
        ExistingBlock(
            id=pin.block_id,
            task_id=pin.task_id,
            interval=pin.interval,
            status=BlockStatus.PLANNED,
            pinned=False,
        )
        for pin in pins
    )


def release_pins(result: PlanResult, pins: Sequence[Pin]) -> PlanResult:
    """The result with the pins as new blocks: a kept pin's block gets block_id None and
    the pin's why, and a pin's id leaves `removed` (it was never in the database).
    Nothing else changes."""
    why = {pin.block_id: pin.why for pin in pins}
    return replace(
        result,
        blocks=tuple(
            replace(block, block_id=None, why=why[block.block_id])
            if block.block_id is not None and block.block_id in why
            else block
            for block in result.blocks
        ),
        removed=tuple(block_id for block_id in result.removed if block_id not in why),
    )
