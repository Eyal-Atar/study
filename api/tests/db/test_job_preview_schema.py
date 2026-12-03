"""Migration 0020: app.jobs.preview and app.jobs.preview_expected (S59 Task 11).

`preview` is the draft plan the worker publishes while it still analyses: a jsonb object of
at most 32 KB, NULL when there is none. `preview_expected` tells the browser whether to wait
for a draft at all (the server decides, not the web). Only the schema owner writes either;
`authenticated` can read the row and insert only (user_id, kind, payload).
"""

import hashlib
import json
import os
from collections.abc import Callable
from uuid import UUID, uuid4

import psycopg
import pytest
from alembic import command
from psycopg import errors
from psycopg.types.json import Jsonb

from app.auth import CurrentUser
from app.db.session import user_transaction
from tests.db.support import admin_database_url, alembic_config, create_database, drop_database

MakeUser = Callable[[], CurrentUser]
NEW_COLUMNS = [("preview", "jsonb"), ("preview_expected", "boolean")]


def _job(db: psycopg.Connection, user_id: UUID) -> UUID:
    row = db.execute(
        "INSERT INTO app.jobs (user_id, kind, payload) VALUES (%s, 'analyze_exam', '{}') "
        "RETURNING id",
        (user_id,),
    ).fetchone()
    assert row is not None
    return row[0]  # type: ignore[no-any-return]


def _columns(conn: psycopg.Connection) -> list[tuple[str, str]]:
    rows = conn.execute(
        "SELECT column_name, data_type FROM information_schema.columns "
        "WHERE table_schema = 'app' AND table_name = 'jobs' "
        "AND column_name IN ('preview', 'preview_expected') ORDER BY 1"
    ).fetchall()
    return [(row[0], row[1]) for row in rows]


def test_the_columns_exist_and_default_to_nothing(
    db: psycopg.Connection, make_user: MakeUser
) -> None:
    job = _job(db, make_user().id)
    assert _columns(db) == NEW_COLUMNS
    assert db.execute(
        "SELECT preview, preview_expected FROM app.jobs WHERE id = %s", (job,)
    ).fetchone() == (None, False)


def test_a_small_object_is_accepted(db: psycopg.Connection, make_user: MakeUser) -> None:
    job = _job(db, make_user().id)
    db.execute(
        "UPDATE app.jobs SET preview = %s WHERE id = %s", (Jsonb({"v": 1, "blocks": []}), job)
    )
    assert db.execute("SELECT preview FROM app.jobs WHERE id = %s", (job,)).fetchone() == (
        {"v": 1, "blocks": []},
    )


def test_a_40_kb_object_is_refused(db: psycopg.Connection, make_user: MakeUser) -> None:
    job = _job(db, make_user().id)
    # hex digests does not compress, so the stored size is about the text size.
    text = "".join(hashlib.sha256(str(i).encode()).hexdigest() for i in range(700))
    assert len(json.dumps({"x": text})) > 40_000
    with pytest.raises(errors.CheckViolation, match="jobs_preview_size"):
        db.execute("UPDATE app.jobs SET preview = %s WHERE id = %s", (Jsonb({"x": text}), job))


@pytest.mark.parametrize("value", [[], [1], "text", 7])
def test_anything_but_an_object_is_refused(
    db: psycopg.Connection,
    make_user: MakeUser,
    value: object,
) -> None:
    job = _job(db, make_user().id)
    with pytest.raises(errors.CheckViolation, match="jobs_preview_size"):
        db.execute("UPDATE app.jobs SET preview = %s WHERE id = %s", (Jsonb(value), job))


@pytest.mark.parametrize("column", ["preview", "preview_expected"])
def test_the_user_cannot_write_the_columns_but_can_read_them(
    db: psycopg.Connection,
    api_db: psycopg.Connection,
    make_user: MakeUser,
    column: str,
) -> None:
    user = make_user()
    job = _job(db, user.id)
    value = "true" if column == "preview_expected" else "'{}'::jsonb"
    update = f"UPDATE app.jobs SET {column} = {value} WHERE id = %s"  # noqa: S608
    with pytest.raises(errors.InsufficientPrivilege):
        with user_transaction(api_db, user) as conn:
            conn.execute(update, (job,))
    with user_transaction(api_db, user) as conn:
        assert conn.execute(
            "SELECT preview, preview_expected FROM app.jobs WHERE id = %s", (job,)
        ).fetchone() == (None, False)


def test_downgrade_drops_the_columns_and_upgrade_returns() -> None:
    admin_url = admin_database_url()
    name = f"{os.environ.get('STUDYFLOW_TEST_DB', 'studyflow_test')}_0020"
    url = create_database(admin_url, name)
    try:
        config = alembic_config(url)
        command.upgrade(config, "0020")
        user_id = uuid4()
        with psycopg.connect(url, autocommit=True) as conn:
            assert _columns(conn) == NEW_COLUMNS
            conn.execute("INSERT INTO auth.users (id) VALUES (%s)", (user_id,))
            job = _job(conn, user_id)

        command.downgrade(config, "0019")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _columns(conn) == []
            assert conn.execute("SELECT id FROM app.jobs").fetchall() == [(job,)]
            assert conn.execute("SELECT version_num FROM app.alembic_version").fetchall() == [
                ("0019",)
            ]

        command.upgrade(config, "0020")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _columns(conn) == NEW_COLUMNS
            assert conn.execute("SELECT version_num FROM app.alembic_version").fetchall() == [
                ("0020",)
            ]
    finally:
        drop_database(admin_url, name)
