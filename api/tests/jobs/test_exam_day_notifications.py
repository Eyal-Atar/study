"""The exam-day morning push (S48): when it is due, that it goes once, and what it says."""

import threading
from collections.abc import Callable
from datetime import UTC, datetime
from uuid import UUID

import psycopg
import pytest

from app.auth import CurrentUser
from app.config import Settings
from app.db.pool import Database
from app.jobs.exam_day_notifications import send_exam_day_notifications
from app.jobs.notifications import NotificationTicker, NotifyStats
from app.jobs.webpush import SendKind, SendOutcome
from app.services.exams import update_exam
from tests.api.factories import insert_exam, set_profile
from tests.jobs.test_notifications import Conn, FakeSender, endpoint, subscribe, subscription_row

FSI, PDI = "\u2068", "\u2069"  # around a user-written exam name in a push title


MakeUser = Callable[[], CurrentUser]
DAY = "2026-11-20"
ONE = NotifyStats(1, 1, 0, 0)
NONE = NotifyStats(0, 0, 0, 0)


def utc(hour: int, minute: int = 0, day: int = 20) -> datetime:
    return datetime(2026, 11, day, hour, minute, tzinfo=UTC)


def make_exam(
    db: psycopg.Connection,
    make_user: MakeUser,
    start_time: str | None = "09:00",
    *,
    timezone: str = "UTC",
    wake_time: str = "07:00",
    exam_date: str = DAY,
    subscribed: bool = True,
    name: str = "הסתברות",
    deleted: bool = False,
) -> tuple[CurrentUser, UUID]:
    user = make_user()
    set_profile(db, user.id, timezone=timezone, wake_time=wake_time)
    exam_id = insert_exam(db, user.id, name=name, exam_date=exam_date, deleted=deleted)
    db.execute("UPDATE app.exams SET start_time = %s WHERE id = %s", (start_time, exam_id))
    if subscribed:
        subscribe(db, user.id, endpoint(f"{user.id}-x"))
    return user, exam_id


def notified(db: psycopg.Connection, exam_id: UUID) -> datetime | None:
    row = db.execute(
        "SELECT exam_day_notified_at FROM app.exams WHERE id = %s", (exam_id,)
    ).fetchone()
    assert row is not None
    value: datetime | None = row[0]
    return value


def test_nothing_before_due_then_one_send_then_never_again(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    _, exam_id = make_exam(db, make_user)
    sender = FakeSender()

    assert send_exam_day_notifications(owner_db, sender, now=utc(6, 59)) == NONE
    assert sender.calls == [] and notified(db, exam_id) is None

    assert send_exam_day_notifications(owner_db, sender, now=utc(7)) == ONE
    assert notified(db, exam_id) == utc(7)
    (call,) = sender.calls
    assert call.payload == {
        "title": f"{FSI}הסתברות{PDI} starts at 09:00.",
        "body": "Good luck. I'll be here when you're back.",
        "url": "/today",
        "tag": f"exam-day:{exam_id}",
    }
    assert call.ttl == 2 * 3600

    assert send_exam_day_notifications(owner_db, sender, now=utc(7, 1)) == NONE
    assert send_exam_day_notifications(owner_db, sender, now=utc(8, 30)) == NONE
    assert len(sender.calls) == 1


@pytest.mark.parametrize(
    ("start", "wake", "before", "at"),
    [
        # Two hours before, at the earliest at wake_time.
        ("09:00", "07:00", utc(6, 59), utc(7)),
        ("14:00", "07:00", utc(11, 59), utc(12)),
        # Before the student wakes: two hours before the exam anyway.
        ("06:00", "07:00", utc(3, 59), utc(4)),
    ],
)
def test_when_the_push_is_due(
    db: psycopg.Connection,
    owner_db: Conn,
    make_user: MakeUser,
    start: str,
    wake: str,
    before: datetime,
    at: datetime,
) -> None:
    make_exam(db, make_user, start, wake_time=wake)
    sender = FakeSender()
    assert send_exam_day_notifications(owner_db, sender, now=before) == NONE
    assert send_exam_day_notifications(owner_db, sender, now=at) == ONE


def test_the_hour_is_local(db: psycopg.Connection, owner_db: Conn, make_user: MakeUser) -> None:
    # Jerusalem is UTC+2 in November: 07:00 local is 05:00 UTC.
    make_exam(db, make_user, timezone="Asia/Jerusalem")
    sender = FakeSender()
    assert send_exam_day_notifications(owner_db, sender, now=utc(4, 59)) == NONE
    assert send_exam_day_notifications(owner_db, sender, now=utc(5)) == ONE


def test_an_exam_after_midnight_is_due_the_evening_before(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    make_exam(db, make_user, "00:30")
    sender = FakeSender()
    assert send_exam_day_notifications(owner_db, sender, now=utc(22, 29, day=19)) == NONE
    assert send_exam_day_notifications(owner_db, sender, now=utc(22, 30, day=19)) == ONE


def test_once_the_exam_started_it_is_never_sent(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    _, exam_id = make_exam(db, make_user)
    sender = FakeSender()
    assert send_exam_day_notifications(owner_db, sender, now=utc(9)) == NONE
    assert send_exam_day_notifications(owner_db, sender, now=utc(12)) == NONE
    assert sender.calls == [] and notified(db, exam_id) is None


def test_the_ttl_runs_to_the_start_and_is_at_least_sixty_seconds(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    make_exam(db, make_user)
    sender = FakeSender()
    send_exam_day_notifications(owner_db, sender, now=datetime(2026, 11, 20, 8, 59, 30, tzinfo=UTC))
    assert sender.calls[0].ttl == 60


def test_an_exam_without_a_start_time_gets_no_push(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    _, exam_id = make_exam(db, make_user, None)
    sender = FakeSender()
    for hour in range(24):
        assert send_exam_day_notifications(owner_db, sender, now=utc(hour)) == NONE
    assert sender.calls == [] and notified(db, exam_id) is None


def test_without_a_subscription_the_exam_is_not_claimed(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    user, exam_id = make_exam(db, make_user, subscribed=False)
    sender = FakeSender()

    assert send_exam_day_notifications(owner_db, sender, now=utc(7)) == NONE
    assert notified(db, exam_id) is None

    subscribe(db, user.id, endpoint(f"{user.id}-late"))
    assert send_exam_day_notifications(owner_db, sender, now=utc(7, 30)) == ONE


def test_a_closed_or_deleted_exam_is_not_sent(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    _, closed = make_exam(db, make_user)
    db.execute(
        "UPDATE app.exams SET closure = 'done', closed_at = %s WHERE id = %s", (utc(6), closed)
    )
    make_exam(db, make_user, deleted=True)
    sender = FakeSender()

    assert send_exam_day_notifications(owner_db, sender, now=utc(7)) == NONE
    assert sender.calls == []


def test_stale_candidates_do_not_starve_a_due_exam_under_a_small_limit(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    # Yesterday's exam is a candidate (inside the date window) but not due; it sorts first.
    _, stale = make_exam(db, make_user, exam_date="2026-11-19")
    _, due = make_exam(db, make_user)
    sender = FakeSender()

    assert send_exam_day_notifications(owner_db, sender, now=utc(7), limit=1) == ONE
    assert notified(db, stale) is None
    assert notified(db, due) == utc(7)


def test_a_gone_subscription_is_deleted_and_a_sent_one_records_success(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser
) -> None:
    user, _ = make_exam(db, make_user)
    gone = endpoint(f"{user.id}-x")
    kept = endpoint(f"{user.id}-kept")
    subscribe(db, user.id, kept)
    sender = FakeSender({gone: SendOutcome(SendKind.GONE, 410)})

    assert send_exam_day_notifications(owner_db, sender, now=utc(7)) == NotifyStats(1, 1, 1, 0)
    assert subscription_row(db, gone) is None
    assert subscription_row(db, kept) == (0, utc(7))


def test_a_new_start_time_lets_the_push_go_again(
    db: psycopg.Connection, owner_db: Conn, make_user: MakeUser, database: Database
) -> None:
    user, exam_id = make_exam(db, make_user)
    sender = FakeSender()
    assert send_exam_day_notifications(owner_db, sender, now=utc(7)) == ONE

    with database.transaction(user) as conn:
        update_exam(conn, user.id, utc(7, 5), exam_id, {"start_time": datetime(1, 1, 1, 11).time()})
    assert notified(db, exam_id) is None

    assert send_exam_day_notifications(owner_db, sender, now=utc(8, 59)) == NONE
    assert send_exam_day_notifications(owner_db, sender, now=utc(9)) == ONE
    assert [call.payload["title"] for call in sender.calls] == [
        f"{FSI}הסתברות{PDI} starts at 09:00.",
        f"{FSI}הסתברות{PDI} starts at 11:00.",
    ]


def test_the_ticker_runs_the_exam_day_push_after_the_closure(
    db: psycopg.Connection,
    migrated_database_url: str,
    settings: Settings,
    make_user: MakeUser,
) -> None:
    # Due together at 19:00: the closure of an exam at 09:00 that day (no start time on it)
    # and the morning push of an exam at 21:00.
    _, closing = make_exam(db, make_user, None)
    _, evening = make_exam(db, make_user, "21:00")
    stop = threading.Event()

    def clock() -> datetime:
        stop.set()
        return utc(19, 0)

    sender = FakeSender()
    ticker = NotificationTicker(
        migrated_database_url, sender, settings, clock=clock, stop=stop, wait_seconds=lambda: 0
    )
    ticker.run()

    assert [call.payload["tag"] for call in sender.calls] == [
        f"exam-closure:{closing}",
        f"exam-day:{evening}",
    ]
    assert notified(db, evening) == utc(19)
