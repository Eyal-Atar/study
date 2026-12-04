"""The personal pace is measured and stored by load_board(lock=True), and never reaches the plan."""

import datetime as dt
from collections.abc import Callable
from uuid import UUID

import psycopg

from app.auth import CurrentUser
from app.db.pool import Database
from app.services.board import Board, load_board
from tests.api.factories import Z, insert_block, insert_exam, insert_task, set_profile

MakeUser = Callable[[], CurrentUser]
NOW = Z(2026, 11, 20, 12)  # 14:00 in Jerusalem
PACE = "SELECT pace_percent, pace_measured_at FROM app.profiles WHERE id = %s"


def _load(database: Database, user: CurrentUser, now: dt.datetime, *, lock: bool) -> Board:
    with database.transaction(user) as conn:
        return load_board(conn, user.id, now, lock=lock)


def _pace(db: psycopg.Connection, user: CurrentUser) -> tuple[int | None, dt.datetime | None]:
    row = db.execute(PACE, (user.id,)).fetchone()
    assert row is not None
    return row[0], row[1]


def _history(
    db: psycopg.Connection,
    user: CurrentUser,
    task: UUID,
    *,
    done: int = 7,
    total: int = 10,
    hour: int = 8,
) -> list[UUID]:
    """`total` one-hour blocks over 6 days before NOW; the first `done` are done.

    `hour` and `hour + 2` (UTC) are the two slots of a day, so a second call needs another hour.
    """
    starts = [Z(2026, 11, 20 - d, hour) for d in range(1, 7)] + [
        Z(2026, 11, 20 - d, hour + 2) for d in range(1, 5)
    ]
    return [
        insert_block(
            db,
            user.id,
            task,
            start,
            start + dt.timedelta(hours=1),
            status="done" if i < done else "missed",
        )
        for i, (start) in enumerate(starts[:total])
    ]


def _setup(db: psycopg.Connection, user: CurrentUser) -> UUID:
    set_profile(db, user.id)
    exam = insert_exam(db, user.id, exam_date="2027-01-20")
    return insert_task(db, user.id, exam)


def test_a_user_without_history_stays_unmeasured(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    _setup(db, user)
    _load(database, user, NOW, lock=True)
    assert _pace(db, user) == (None, None)


def test_six_days_at_70_percent_are_stored_then_kept_for_a_week(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    task = _setup(db, user)
    blocks = _history(db, user, task)
    _load(database, user, NOW, lock=True)
    assert _pace(db, user) == (70, NOW)
    # A day later at 80%: inside the week and not a jump over 10 points, so it stays.
    db.execute("UPDATE app.blocks SET status = 'done' WHERE id = %s", (blocks[7],))
    later = NOW + dt.timedelta(days=1)
    _load(database, user, later, lock=True)
    assert _pace(db, user) == (70, NOW)


def test_a_block_that_started_before_the_lookback_is_left_out(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    """The history query bounds starts_at (so the (user_id, starts_at) index serves it): a
    block that began over a month ago and ends inside the lookback is not measured."""
    user = make_user()
    task = _setup(db, user)
    _history(db, user, task)
    long_ago = NOW - dt.timedelta(days=40)
    insert_block(
        db, user.id, task, long_ago, NOW - dt.timedelta(days=29, hours=12), status="missed"
    )
    _load(database, user, NOW, lock=True)
    assert _pace(db, user) == (70, NOW)


def test_a_jump_over_ten_points_updates_inside_the_week(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    task = _setup(db, user)
    blocks = _history(db, user, task)
    _load(database, user, NOW, lock=True)
    for block in blocks[7:]:
        db.execute("UPDATE app.blocks SET status = 'done' WHERE id = %s", (block,))
    later = NOW + dt.timedelta(days=1)
    _load(database, user, later, lock=True)
    assert _pace(db, user) == (100, later)


def test_load_board_without_the_lock_never_writes(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    task = _setup(db, user)
    _history(db, user, task)
    _load(database, user, NOW, lock=False)
    assert _pace(db, user) == (None, None)


def test_optional_tasks_and_deleted_exams_are_not_counted(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    set_profile(db, user.id)
    live = insert_exam(db, user.id, exam_date="2027-01-20")
    gone = insert_exam(db, user.id, exam_date="2027-01-21", deleted=True)
    optional = insert_task(db, user.id, live)
    db.execute("UPDATE app.tasks SET optional = true WHERE id = %s", (optional,))
    _history(db, user, optional)
    _history(db, user, insert_task(db, user.id, gone), hour=5)
    _load(database, user, NOW, lock=True)
    assert _pace(db, user) == (None, None)
    deleted_task = insert_task(db, user.id, live)
    db.execute("UPDATE app.tasks SET deleted_at = now() WHERE id = %s", (deleted_task,))
    _history(db, user, deleted_task, hour=12)
    _load(database, user, NOW, lock=True)
    assert _pace(db, user) == (None, None)


def test_the_board_does_not_plan_by_the_pace(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = make_user()
    task = _setup(db, user)
    _history(db, user, task)
    board = _load(database, user, NOW, lock=True)
    assert board.profile_row.pace_percent == 70
    assert board.profile.pace_percent == 100
    assert board.profile.preferred_window is None
    # A window is stored (a later measurement may set it); the planner still does not get it.
    set_profile(db, user.id, preferred_window="evening")
    board = _load(database, user, NOW + dt.timedelta(hours=1), lock=True)
    assert board.profile_row.preferred_window == "evening"
    assert board.profile.pace_percent == 100
    assert board.profile.preferred_window is None
