"""Migration 0021: the personal pace on app.profiles and focused_minutes on app.blocks (S48)."""

import os
from collections.abc import Callable
from uuid import UUID, uuid4

import psycopg
import pytest
from alembic import command
from psycopg import errors

from app.auth import CurrentUser
from tests.db.support import admin_database_url, alembic_config, create_database, drop_database

MakeUser = Callable[[], CurrentUser]
PROFILE_COLUMNS = [
    ("pace_measured_at", "timestamp with time zone"),
    ("pace_percent", "smallint"),
    ("preferred_window", "text"),
]
BLOCK_COLUMNS = [("focused_minutes", "smallint")]


def _columns(conn: psycopg.Connection, table: str, names: list[str]) -> list[tuple[str, str]]:
    return [
        (row[0], row[1])
        for row in conn.execute(
            "SELECT column_name, data_type FROM information_schema.columns "
            "WHERE table_schema = 'app' AND table_name = %s AND column_name = ANY(%s) "
            "ORDER BY column_name",
            (table, names),
        ).fetchall()
    ]


def _profile(db: psycopg.Connection, user_id: UUID) -> None:
    db.execute("INSERT INTO app.profiles (id) VALUES (%s)", (user_id,))


def _block(db: psycopg.Connection, user_id: UUID) -> UUID:
    exam = db.execute(
        "INSERT INTO app.exams (user_id, name, exam_date) VALUES (%s, 'x', '2027-01-01') "
        "RETURNING id",
        (user_id,),
    ).fetchone()
    assert exam is not None
    task = db.execute(
        "INSERT INTO app.tasks (user_id, exam_id, title, kind, estimated_minutes, source) "
        "VALUES (%s, %s, 't', 'learn', 60, 'user') RETURNING id",
        (user_id, exam[0]),
    ).fetchone()
    assert task is not None
    block = db.execute(
        "INSERT INTO app.blocks (user_id, task_id, starts_at, ends_at) "
        "VALUES (%s, %s, '2026-11-16 08:00Z', '2026-11-16 09:00Z') RETURNING id",
        (user_id, task[0]),
    ).fetchone()
    assert block is not None
    return block[0]  # type: ignore[no-any-return]


def test_columns_exist_and_default_to_null(db: psycopg.Connection, make_user: MakeUser) -> None:
    assert _columns(db, "profiles", [c for c, _ in PROFILE_COLUMNS]) == PROFILE_COLUMNS
    assert _columns(db, "blocks", ["focused_minutes"]) == BLOCK_COLUMNS
    user = make_user()
    _profile(db, user.id)
    block = _block(db, user.id)
    assert db.execute(
        "SELECT pace_percent, pace_measured_at, preferred_window FROM app.profiles WHERE id = %s",
        (user.id,),
    ).fetchone() == (None, None, None)
    assert db.execute(
        "SELECT focused_minutes FROM app.blocks WHERE id = %s", (block,)
    ).fetchone() == (None,)


@pytest.mark.parametrize("percent", [49, 40, 101])
def test_pace_percent_out_of_range_is_refused(
    db: psycopg.Connection, make_user: MakeUser, percent: int
) -> None:
    user = make_user()
    _profile(db, user.id)
    with pytest.raises(errors.CheckViolation, match="profiles_pace_percent_check"):
        db.execute(
            "UPDATE app.profiles SET pace_percent = %s, pace_measured_at = now() WHERE id = %s",
            (percent, user.id),
        )


@pytest.mark.parametrize("percent", [50, 70, 100])
def test_pace_percent_in_range_is_accepted(
    db: psycopg.Connection, make_user: MakeUser, percent: int
) -> None:
    user = make_user()
    _profile(db, user.id)
    db.execute(
        "UPDATE app.profiles SET pace_percent = %s, pace_measured_at = now() WHERE id = %s",
        (percent, user.id),
    )


def test_pace_and_its_time_come_together(db: psycopg.Connection, make_user: MakeUser) -> None:
    user = make_user()
    _profile(db, user.id)
    with pytest.raises(errors.CheckViolation, match="profiles_pace_measured_together"):
        db.execute("UPDATE app.profiles SET pace_percent = 70 WHERE id = %s", (user.id,))
    with pytest.raises(errors.CheckViolation, match="profiles_pace_measured_together"):
        db.execute("UPDATE app.profiles SET pace_measured_at = now() WHERE id = %s", (user.id,))


def test_preferred_window_is_one_of_the_four(db: psycopg.Connection, make_user: MakeUser) -> None:
    user = make_user()
    _profile(db, user.id)
    for name in ("morning", "afternoon", "evening", "night"):
        db.execute("UPDATE app.profiles SET preferred_window = %s WHERE id = %s", (name, user.id))
    with pytest.raises(errors.CheckViolation, match="profiles_preferred_window_check"):
        db.execute("UPDATE app.profiles SET preferred_window = 'noon' WHERE id = %s", (user.id,))


@pytest.mark.parametrize("minutes", [0, 601])
def test_focused_minutes_out_of_range_is_refused(
    db: psycopg.Connection, make_user: MakeUser, minutes: int
) -> None:
    user = make_user()
    block = _block(db, user.id)
    with pytest.raises(errors.CheckViolation, match="blocks_focused_minutes_check"):
        db.execute("UPDATE app.blocks SET focused_minutes = %s WHERE id = %s", (minutes, block))
    db.execute("UPDATE app.blocks SET focused_minutes = 600 WHERE id = %s", (block,))


def test_downgrade_drops_the_columns_and_upgrade_returns() -> None:
    admin_url = admin_database_url()
    name = f"{os.environ.get('STUDYFLOW_TEST_DB', 'studyflow_test')}_0021"
    url = create_database(admin_url, name)
    try:
        config = alembic_config(url)
        command.upgrade(config, "0021")
        user_id = uuid4()
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute("INSERT INTO auth.users (id) VALUES (%s)", (user_id,))
            conn.execute("INSERT INTO app.profiles (id) VALUES (%s)", (user_id,))

        command.downgrade(config, "0020")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _columns(conn, "profiles", [c for c, _ in PROFILE_COLUMNS]) == []
            assert _columns(conn, "blocks", ["focused_minutes"]) == []
            assert conn.execute("SELECT count(*) FROM app.profiles").fetchone() == (1,)
            assert conn.execute("SELECT version_num FROM app.alembic_version").fetchall() == [
                ("0020",)
            ]

        command.upgrade(config, "0021")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _columns(conn, "profiles", [c for c, _ in PROFILE_COLUMNS]) == PROFILE_COLUMNS
            assert _columns(conn, "blocks", ["focused_minutes"]) == BLOCK_COLUMNS
            assert conn.execute("SELECT version_num FROM app.alembic_version").fetchall() == [
                ("0021",)
            ]
    finally:
        drop_database(admin_url, name)
