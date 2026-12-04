"""The personal pace (S48): measured from the user's recent blocks, stored on the profile.

The planner never reads it (S48 decision of 3.12.2026): the exam screen and the settings do.
"""

import datetime as dt
from typing import Final
from uuid import UUID

from app.domain.pace import MAX_PACE_PERCENT, PaceBlock, measure_pace, next_pace
from app.domain.planner import BlockStatus, Interval
from app.services.profiles import Conn, ProfileRow, _to_row, to_planner_profile

# 30 calendar days cover PACE_STUDY_DAYS (14) study days for almost everyone; measure_pace
# itself picks the last 14 study days out of what this query returns.
PACE_LOOKBACK: Final = dt.timedelta(days=30)
# A study block lasts minutes to hours, so a start bound one day before the lookback loses
# none that ends inside it, and lets the (user_id, starts_at) index serve the query as a range.
PACE_START_MARGIN: Final = dt.timedelta(days=1)


def refresh_pace(conn: Conn, user_id: UUID, row: ProfileRow, now: dt.datetime) -> ProfileRow:
    """Measure the pace and store it when `next_pace` says it is due; the row as it is now.

    The caller holds the profile row (lock_user), so two refreshes never interleave.
    """
    history = [
        PaceBlock(
            interval=Interval(r["starts_at"].astimezone(dt.UTC), r["ends_at"].astimezone(dt.UTC)),
            status=BlockStatus(r["status"]),
        )
        for r in conn.execute(
            "SELECT b.starts_at, b.ends_at, b.status FROM app.blocks b "
            "JOIN app.tasks t ON t.id = b.task_id AND t.user_id = b.user_id "
            "JOIN app.exams e ON e.id = t.exam_id AND e.user_id = t.user_id "
            "WHERE b.user_id = %s AND b.starts_at > %s AND b.ends_at > %s AND b.ends_at <= %s "
            "AND t.optional = false AND t.deleted_at IS NULL AND e.deleted_at IS NULL "
            "ORDER BY b.starts_at, b.id",
            (user_id, now - PACE_LOOKBACK - PACE_START_MARGIN, now - PACE_LOOKBACK, now),
        ).fetchall()
    ]
    # measure_pace reads only times (the study day, the window), never free time.
    profile = to_planner_profile(row)
    measured = measure_pace(profile, history, now)
    # With no stored pace (measured_at is None) next_pace always updates, so the first
    # argument does not matter then; MAX_PACE_PERCENT is just a valid number.
    percent, changed = next_pace(
        row.pace_percent if row.pace_percent is not None else MAX_PACE_PERCENT,
        row.pace_measured_at,
        measured,
        now,
    )
    if not changed:
        return row
    updated = conn.execute(
        "UPDATE app.profiles SET pace_percent = %s, pace_measured_at = %s, "
        "preferred_window = %s WHERE id = %s RETURNING *",
        (
            percent,
            now,
            None if measured.preferred_window is None else str(measured.preferred_window),
            user_id,
        ),
    ).fetchone()
    return _to_row(updated)
