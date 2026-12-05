"""Migration 0023: app.profiles.locale (W03)."""

import os
from uuid import uuid4

import psycopg
import pytest
from alembic import command

from tests.db.support import admin_database_url, alembic_config, create_database, drop_database


def _column(conn: psycopg.Connection) -> tuple[str, str] | None:
    row = conn.execute(
        "SELECT data_type, is_nullable FROM information_schema.columns "
        "WHERE table_schema = 'app' AND table_name = 'profiles' AND column_name = 'locale'"
    ).fetchone()
    return None if row is None else (row[0], row[1])


def test_the_column_exists_and_is_null_for_a_new_profile(db: psycopg.Connection) -> None:
    assert _column(db) == ("text", "YES")
    user_id = uuid4()
    db.execute("INSERT INTO auth.users (id) VALUES (%s)", (user_id,))
    db.execute("INSERT INTO app.profiles (id) VALUES (%s)", (user_id,))
    row = db.execute("SELECT locale FROM app.profiles WHERE id = %s", (user_id,)).fetchone()
    assert row == (None,)


def test_only_he_and_en_are_accepted(db: psycopg.Connection) -> None:
    user_id = uuid4()
    db.execute("INSERT INTO auth.users (id) VALUES (%s)", (user_id,))
    db.execute("INSERT INTO app.profiles (id) VALUES (%s)", (user_id,))
    for value in ("he", "en"):
        db.execute("UPDATE app.profiles SET locale = %s WHERE id = %s", (value, user_id))
    for bad in ("fr", "", "HE"):
        with pytest.raises(psycopg.errors.CheckViolation):
            with db.transaction():
                db.execute("UPDATE app.profiles SET locale = %s WHERE id = %s", (bad, user_id))


def test_upgrade_gives_existing_profiles_english_and_downgrade_drops_the_column() -> None:
    admin_url = admin_database_url()
    name = f"{os.environ.get('STUDYFLOW_TEST_DB', 'studyflow_test')}_0023"
    url = create_database(admin_url, name)
    try:
        config = alembic_config(url)
        command.upgrade(config, "0022")
        old_id, new_id = uuid4(), uuid4()
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute("INSERT INTO auth.users (id) VALUES (%s)", (old_id,))
            conn.execute("INSERT INTO app.profiles (id) VALUES (%s)", (old_id,))

        command.upgrade(config, "0023")
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute("INSERT INTO auth.users (id) VALUES (%s)", (new_id,))
            conn.execute("INSERT INTO app.profiles (id) VALUES (%s)", (new_id,))
            assert conn.execute(
                "SELECT locale FROM app.profiles WHERE id = %s", (old_id,)
            ).fetchone() == ("en",)
            assert conn.execute(
                "SELECT locale FROM app.profiles WHERE id = %s", (new_id,)
            ).fetchone() == (None,)

        command.downgrade(config, "0022")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _column(conn) is None
            assert conn.execute("SELECT count(*) FROM app.profiles").fetchone() == (2,)
            assert conn.execute("SELECT version_num FROM app.alembic_version").fetchall() == [
                ("0022",)
            ]

        command.upgrade(config, "0023")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _column(conn) == ("text", "YES")
            assert conn.execute("SELECT locale FROM app.profiles").fetchall() == [
                ("en",),
                ("en",),
            ]
    finally:
        drop_database(admin_url, name)
