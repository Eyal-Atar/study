"""Migration 0022: exams.start_time and exams.exam_day_notified_at (S48)."""

import os
from uuid import uuid4

import psycopg
from alembic import command

from tests.db.support import admin_database_url, alembic_config, create_database, drop_database

COLUMNS = [
    ("exam_day_notified_at", "timestamp with time zone", "YES"),
    ("start_time", "time without time zone", "YES"),
]


def _columns(conn: psycopg.Connection) -> list[tuple[str, str, str]]:
    return [
        (row[0], row[1], row[2])
        for row in conn.execute(
            "SELECT column_name, data_type, is_nullable FROM information_schema.columns "
            "WHERE table_schema = 'app' AND table_name = 'exams' "
            "AND column_name IN ('start_time', 'exam_day_notified_at') ORDER BY column_name"
        ).fetchall()
    ]


def test_the_columns_exist_and_are_null_by_default(db: psycopg.Connection) -> None:
    assert _columns(db) == COLUMNS
    user_id = uuid4()
    db.execute("INSERT INTO auth.users (id) VALUES (%s)", (user_id,))
    row = db.execute(
        "INSERT INTO app.exams (user_id, name, exam_date) VALUES (%s, 'x', '2027-01-01') "
        "RETURNING start_time, exam_day_notified_at",
        (user_id,),
    ).fetchone()
    assert row is not None
    assert (row[0], row[1]) == (None, None)


def test_downgrade_drops_the_columns_and_upgrade_returns() -> None:
    admin_url = admin_database_url()
    name = f"{os.environ.get('STUDYFLOW_TEST_DB', 'studyflow_test')}_0022"
    url = create_database(admin_url, name)
    try:
        config = alembic_config(url)
        command.upgrade(config, "0022")
        user_id = uuid4()
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute("INSERT INTO auth.users (id) VALUES (%s)", (user_id,))
            conn.execute(
                "INSERT INTO app.exams (user_id, name, exam_date, start_time) "
                "VALUES (%s, 'x', '2027-01-01', '09:00')",
                (user_id,),
            )

        command.downgrade(config, "0021")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _columns(conn) == []
            assert conn.execute("SELECT count(*) FROM app.exams").fetchone() == (1,)
            assert conn.execute("SELECT version_num FROM app.alembic_version").fetchall() == [
                ("0021",)
            ]

        command.upgrade(config, "0022")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _columns(conn) == COLUMNS
            assert conn.execute("SELECT start_time FROM app.exams").fetchone() == (None,)
    finally:
        drop_database(admin_url, name)
