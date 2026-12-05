"""GET /next (W04): what the main screen shows now, decided once, on the server.

The state comes from app.blocks alone. A review block (planned, over, unmarked: the
definition of GET /review) comes first, as "missed"; else the first of today's planned
blocks that has not ended is the next one ("simulation" when its task is a simulation);
with none, the day is done. Alongside: the block after it today, where "move to later
today" would put a missed block (a dry run of the reschedule's placement), today's count
and the week's done blocks by study day, Sunday first.

Nothing here writes or takes the user's lock.
"""

import datetime as dt
from dataclasses import dataclass
from typing import Final, Literal
from uuid import UUID

from app.domain.planner import BlockStatus, TaskKind, start_minute, study_date
from app.domain.time import local_date
from app.services.plan_views import BlockView, blocks_in_days
from app.services.profiles import Conn, ensure_profile, to_planner_profile
from app.services.review import preview_reschedule_today, review_blocks

WEEK_DAYS: Final = 7

NextState = Literal["task", "missed", "simulation", "day_done"]


@dataclass(frozen=True)
class NextBlockView:
    block: BlockView
    minutes: int
    days_to_exam: int


@dataclass(frozen=True)
class DayCount:
    date: dt.date
    done: int


@dataclass(frozen=True)
class NextView:
    state: NextState
    date: dt.date
    block: NextBlockView | None
    then: NextBlockView | None
    move_to: dt.datetime | None
    today_total: int
    today_done: int
    week: tuple[DayCount, ...]


def week_start(day: dt.date) -> dt.date:
    """The Sunday on or before the day."""
    return day - dt.timedelta(days=(day.weekday() + 1) % 7)


def next_view(conn: Conn, user_id: UUID, now: dt.datetime) -> NextView:
    profile = to_planner_profile(ensure_profile(conn, user_id))
    today = study_date(profile, now)
    sunday = week_start(today)
    saturday = sunday + dt.timedelta(days=WEEK_DAYS - 1)
    week_blocks = blocks_in_days(conn, user_id, profile, now, sunday, saturday)
    todays = [block for block in week_blocks if block.study_date == today]

    start = start_minute(now)
    candidates = [
        block for block in todays if block.status is BlockStatus.PLANNED and block.ends_at > start
    ]  # blocks_in_days is by (starts_at, id)

    missed = review_blocks(conn, user_id, now)
    state: NextState
    block: BlockView | None
    move_to: dt.datetime | None = None
    if missed:
        block = max(missed, key=lambda view: (view.starts_at, str(view.id)))
        state = "missed"
        move_to = preview_reschedule_today(conn, user_id, block.id, now)
    elif candidates:
        block = candidates[0]
        state = "simulation" if block.task_kind is TaskKind.SIMULATION else "task"
    else:
        block = None
        state = "day_done"
    # The first candidate that is not the block: after a missed block, the first candidate.
    then = None if block is None else next((c for c in candidates if c.id != block.id), None)

    shown = [view for view in (block, then) if view is not None]
    exam_dates = _exam_dates(conn, user_id, {view.exam_id for view in shown})
    local_today = local_date(now, profile.timezone)

    def with_counts(view: BlockView | None) -> NextBlockView | None:
        # An exam row that vanished between the two reads leaves its block out.
        exam_date = None if view is None else exam_dates.get(view.exam_id)
        if view is None or exam_date is None:
            return None
        return NextBlockView(
            block=view,
            minutes=(view.ends_at - view.starts_at) // dt.timedelta(minutes=1),
            days_to_exam=(exam_date - local_today).days,
        )

    counted = [b for b in todays if b.status in (BlockStatus.PLANNED, BlockStatus.DONE)]
    done = [b for b in week_blocks if b.status is BlockStatus.DONE]
    week = tuple(
        DayCount(date=day, done=sum(1 for b in done if b.study_date == day))
        for day in (sunday + dt.timedelta(days=offset) for offset in range(WEEK_DAYS))
    )
    block_out = with_counts(block)
    if block_out is None:
        state, move_to = "day_done", None
    return NextView(
        state=state,
        date=today,
        block=block_out,
        then=with_counts(then),
        move_to=move_to,
        today_total=len(counted),
        today_done=sum(1 for b in counted if b.status is BlockStatus.DONE),
        week=week,
    )


def _exam_dates(conn: Conn, user_id: UUID, exam_ids: set[UUID]) -> dict[UUID, dt.date]:
    if not exam_ids:
        return {}
    rows = conn.execute(
        "SELECT id, exam_date FROM app.exams WHERE user_id = %s AND id = ANY(%s)",
        (user_id, list(exam_ids)),
    ).fetchall()
    return {row["id"]: row["exam_date"] for row in rows}
