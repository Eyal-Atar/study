"""The exam-day morning push (S48): one reminder before an exam that has a start time.

Runs inside `NotificationTicker`, after the closure push, on its autocommit owner
connection, with the closure push's design (`app.jobs.closure_notifications`): claim first,
in ONE UPDATE that sets `exams.exam_day_notified_at`, then send. At most once; a missed
push is better than a duplicate. A new date or start time clears the column
(`app.services.exams.update_exam`), and so does opening Moed B.

Due window (`app.domain.exam_day.exam_day_window`): from EXAM_DAY_LEAD before the start, but
not before the profile's wake_time on the exam day (unless the exam starts by then), until
the exam starts. A worker that was down all morning never sends it after the start.

The query bounds `exam_date` to one day either side of the UTC date, which covers every
time zone and an exam just after midnight whose push is due the evening before; the local
clock is then checked in Python. Logging: counts only, never names or endpoints.
"""

import logging
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Final
from uuid import UUID

from app.domain.exam_day import exam_day_payload, exam_day_text, exam_day_window
from app.domain.time import InvalidTimezoneError, ensure_utc, parse_timezone
from app.jobs.notifications import (
    DEFAULT_LIMIT,
    MIN_TTL_SECONDS,
    Conn,
    NotifyStats,
    _send,
    _subscriptions,
    _write_back,
)
from app.jobs.webpush import PushSender, SendKind

logger = logging.getLogger(__name__)

_CANDIDATES: Final = """
    SELECT e.id, e.user_id, e.exam_date, e.start_time, p.timezone, p.wake_time
    FROM app.exams e
    JOIN app.profiles p ON p.id = e.user_id
    WHERE e.start_time IS NOT NULL
      AND e.closure IS NULL
      AND e.exam_day_notified_at IS NULL
      AND e.deleted_at IS NULL
      AND e.exam_date BETWEEN %(lo)s AND %(hi)s
      AND EXISTS (SELECT 1 FROM app.push_subscriptions s WHERE s.user_id = e.user_id)
    ORDER BY e.exam_date, e.id
"""

# Only a row whose date and start time are still the ones the window was computed for: a
# change between the scan and the claim leaves the row for the next round, with its own
# window, rather than sending the new hour at the old hour's time.
_CLAIM: Final = """
    UPDATE app.exams e
    SET exam_day_notified_at = %(now)s
    FROM unnest(%(ids)s::uuid[], %(dates)s::date[], %(times)s::time[])
        AS c(id, exam_date, start_time)
    WHERE e.id = c.id
      AND e.exam_date = c.exam_date
      AND e.start_time = c.start_time
      AND e.exam_day_notified_at IS NULL
      AND e.closure IS NULL
      AND e.deleted_at IS NULL
    RETURNING e.id, e.user_id, e.name, e.start_time
"""


@dataclass(frozen=True, slots=True)
class _Due:
    id: UUID
    user_id: UUID
    name: str
    start_time: time
    ttl: int


def send_exam_day_notifications(
    conn: Conn, sender: PushSender, *, now: datetime, limit: int = DEFAULT_LIMIT
) -> NotifyStats:
    """Push "<exam> starts at HH:MM." to every subscription of each exam now in its window.

    `conn` is the schema owner on an autocommit connection. Writes only
    `exams.exam_day_notified_at`, and the same subscription columns as the block reminders.
    """
    now = ensure_utc(now)
    if not conn.autocommit:
        raise RuntimeError("send_exam_day_notifications needs an autocommit connection")
    today: date = now.date()
    candidates = conn.execute(
        _CANDIDATES,
        {"lo": today - timedelta(days=1), "hi": today + timedelta(days=1)},
    ).fetchall()

    # No LIMIT in the query: rows not yet due, or already past, must not crowd out those
    # that are. The 3-day window bounds it; `limit` caps what is claimed.
    ttls: dict[UUID, int] = {}
    windows: dict[UUID, tuple[date, time]] = {}
    for row in candidates:
        if len(ttls) >= limit:
            break
        try:
            tz = parse_timezone(row["timezone"])
        except InvalidTimezoneError:
            logger.warning("exam-day push skipped: the profile's timezone is unknown")
            continue
        due, start_at = exam_day_window(row["exam_date"], row["start_time"], row["wake_time"], tz)
        if due <= now < start_at:
            ttls[row["id"]] = max(MIN_TTL_SECONDS, int((start_at - now).total_seconds()))
            windows[row["id"]] = (row["exam_date"], row["start_time"])
    if not ttls:
        return NotifyStats(0, 0, 0, 0)

    ids = list(ttls)
    claimed = conn.execute(
        _CLAIM,
        {
            "now": now,
            "ids": ids,
            "dates": [windows[i][0] for i in ids],
            "times": [windows[i][1] for i in ids],
        },
    ).fetchall()
    due_items = [
        _Due(r["id"], r["user_id"], r["name"], r["start_time"], ttls[r["id"]]) for r in claimed
    ]
    if not due_items:
        return NotifyStats(0, 0, 0, 0)

    by_user = _subscriptions(conn, {item.user_id for item in due_items})
    outcomes: dict[UUID, set[SendKind]] = {}
    sent = gone = failed = 0
    for item in due_items:
        payload = exam_day_payload(item.id, exam_day_text(item.name, item.start_time))
        for subscription in by_user.get(item.user_id, []):
            kinds = outcomes.setdefault(subscription.id, set())
            if SendKind.GONE in kinds:
                continue
            outcome = _send(sender, subscription.target, payload, ttl=item.ttl, now=now)
            kinds.add(outcome.kind)
            sent += outcome.kind is SendKind.SENT
            gone += outcome.kind is SendKind.GONE
            failed += outcome.kind is SendKind.FAILED

    for subscriptions in by_user.values():
        for subscription in subscriptions:
            sub_kinds = outcomes.get(subscription.id)
            if sub_kinds:
                _write_back(conn, subscription, sub_kinds, now)

    stats = NotifyStats(claimed=len(due_items), sent=sent, gone=gone, failed=failed)
    logger.info(
        "exam-day pushes: %d claimed, %d sent, %d gone, %d failed",
        stats.claimed,
        stats.sent,
        stats.gone,
        stats.failed,
    )
    return stats
