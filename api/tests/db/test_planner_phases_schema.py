"""Migration 0019: the planner's phases and layers (S47).

app.tasks takes two kinds (recall, final_review), the source 'plan', gap_days (0-60) and
optional; app.blocks takes why, a jsonb object with a code. The database checks the shape,
not the code values: that is the domain's job.
"""

import os
from collections.abc import Callable
from uuid import UUID, uuid4

import psycopg
import pytest
from alembic import command
from alembic.script import ScriptDirectory
from psycopg import errors

from app.auth import CurrentUser
from tests.db.support import admin_database_url, alembic_config, create_database, drop_database

MakeUser = Callable[[], CurrentUser]


def _exam(db: psycopg.Connection, user_id: UUID) -> UUID:
    row = db.execute(
        "INSERT INTO app.exams (user_id, name, exam_date) VALUES (%s, 'x', '2027-01-01') "
        "RETURNING id",
        (user_id,),
    ).fetchone()
    assert row is not None
    return row[0]  # type: ignore[no-any-return]


def _task(
    db: psycopg.Connection, user_id: UUID, exam_id: UUID, kind: str = "learn", source: str = "user"
) -> UUID:
    row = db.execute(
        "INSERT INTO app.tasks (user_id, exam_id, title, kind, estimated_minutes, source) "
        "VALUES (%s, %s, 't', %s, 60, %s) RETURNING id",
        (user_id, exam_id, kind, source),
    ).fetchone()
    assert row is not None
    return row[0]  # type: ignore[no-any-return]


def _block(
    db: psycopg.Connection, user_id: UUID, task_id: UUID, why: str | None = None, hour: int = 8
) -> UUID:
    row = db.execute(
        "INSERT INTO app.blocks (user_id, task_id, starts_at, ends_at, why) "
        "VALUES (%s, %s, make_timestamptz(2026, 11, 16, %s, 0, 0, 'UTC'), "
        "make_timestamptz(2026, 11, 16, %s, 0, 0, 'UTC') + interval '1 hour', %s::jsonb) "
        "RETURNING id",
        (user_id, task_id, hour, hour, why),
    ).fetchone()
    assert row is not None
    return row[0]  # type: ignore[no-any-return]


def _setup(db: psycopg.Connection, make_user: MakeUser) -> tuple[UUID, UUID]:
    user = make_user()
    return user.id, _exam(db, user.id)


def _new_columns(conn: psycopg.Connection) -> list[tuple[str, str]]:
    rows = conn.execute(
        "SELECT table_name, column_name FROM information_schema.columns "
        "WHERE table_schema = 'app' AND ((table_name = 'tasks' "
        "AND column_name IN ('gap_days', 'optional')) "
        "OR (table_name = 'blocks' AND column_name = 'why')) ORDER BY 1, 2"
    ).fetchall()
    return [(row[0], row[1]) for row in rows]


def test_one_head() -> None:
    config = alembic_config(admin_database_url())
    assert len(ScriptDirectory.from_config(config).get_heads()) == 1


@pytest.mark.parametrize("kind", ["recall", "final_review"])
def test_the_new_task_kinds_are_accepted(
    db: psycopg.Connection, make_user: MakeUser, kind: str
) -> None:
    user_id, exam = _setup(db, make_user)
    _task(db, user_id, exam, kind=kind)


def test_an_unknown_task_kind_is_refused(db: psycopg.Connection, make_user: MakeUser) -> None:
    user_id, exam = _setup(db, make_user)
    with pytest.raises(errors.CheckViolation, match="tasks_kind_valid"):
        _task(db, user_id, exam, kind="x")


def test_the_plan_source_is_accepted_and_an_unknown_one_is_refused(
    db: psycopg.Connection, make_user: MakeUser
) -> None:
    user_id, exam = _setup(db, make_user)
    _task(db, user_id, exam, source="plan")
    with pytest.raises(errors.CheckViolation, match="tasks_source_valid"):
        _task(db, user_id, exam, source="x")


def test_gap_days_and_optional_defaults(db: psycopg.Connection, make_user: MakeUser) -> None:
    user_id, exam = _setup(db, make_user)
    task = _task(db, user_id, exam)
    assert db.execute(
        "SELECT gap_days, optional FROM app.tasks WHERE id = %s", (task,)
    ).fetchone() == (0, False)


@pytest.mark.parametrize("value", [0, 60])
def test_gap_days_takes_0_to_60(db: psycopg.Connection, make_user: MakeUser, value: int) -> None:
    user_id, exam = _setup(db, make_user)
    task = _task(db, user_id, exam)
    db.execute("UPDATE app.tasks SET gap_days = %s WHERE id = %s", (value, task))


@pytest.mark.parametrize("value", [-1, 61])
def test_gap_days_out_of_range_is_refused(
    db: psycopg.Connection, make_user: MakeUser, value: int
) -> None:
    user_id, exam = _setup(db, make_user)
    task = _task(db, user_id, exam)
    with pytest.raises(errors.CheckViolation, match="tasks_gap_days_range"):
        db.execute("UPDATE app.tasks SET gap_days = %s WHERE id = %s", (value, task))


def test_optional_cannot_be_null(db: psycopg.Connection, make_user: MakeUser) -> None:
    user_id, exam = _setup(db, make_user)
    task = _task(db, user_id, exam)
    with pytest.raises(errors.NotNullViolation):
        db.execute("UPDATE app.tasks SET optional = NULL WHERE id = %s", (task,))


@pytest.mark.parametrize(
    "why",
    [None, '{"code": "phase_learn"}', '{"code": "recall_round", "round": 2, "days": 5}'],
)
def test_blocks_why_takes_null_or_an_object_with_a_code(
    db: psycopg.Connection, make_user: MakeUser, why: str | None
) -> None:
    user_id, exam = _setup(db, make_user)
    _block(db, user_id, _task(db, user_id, exam), why)


@pytest.mark.parametrize("why", ["[]", '"x"', "{}"])
def test_blocks_why_of_another_shape_is_refused(
    db: psycopg.Connection, make_user: MakeUser, why: str
) -> None:
    user_id, exam = _setup(db, make_user)
    task = _task(db, user_id, exam)
    with pytest.raises(errors.CheckViolation, match="blocks_why_shape"):
        _block(db, user_id, task, why)


def test_downgrade_drops_the_new_rows_and_columns_and_upgrade_returns() -> None:
    admin_url = admin_database_url()
    name = f"{os.environ.get('STUDYFLOW_TEST_DB', 'studyflow_test')}_0019"
    url = create_database(admin_url, name)
    try:
        config = alembic_config(url)
        command.upgrade(config, "0019")
        user_id = uuid4()
        with psycopg.connect(url, autocommit=True) as conn:
            assert _new_columns(conn) == [
                ("blocks", "why"),
                ("tasks", "gap_days"),
                ("tasks", "optional"),
            ]
            conn.execute("INSERT INTO auth.users (id) VALUES (%s)", (user_id,))
            exam = _exam(conn, user_id)
            recall = _task(conn, user_id, exam, kind="recall", source="plan")
            final = _task(conn, user_id, exam, kind="final_review", source="ai")
            planned = _task(conn, user_id, exam, kind="learn", source="plan")
            mine = _task(conn, user_id, exam, kind="learn", source="user")
            for hour, task in enumerate((recall, final, planned, mine), start=8):
                _block(conn, user_id, task, '{"code": "phase_learn"}', hour)

        command.downgrade(config, "0018")
        with psycopg.connect(url, autocommit=True) as conn:
            assert _new_columns(conn) == []
            assert conn.execute("SELECT id FROM app.tasks").fetchall() == [(mine,)]
            assert conn.execute("SELECT task_id FROM app.blocks").fetchall() == [(mine,)]
            with pytest.raises(errors.CheckViolation, match="tasks_kind_valid"):
                _task(conn, user_id, exam, kind="recall")
            with pytest.raises(errors.CheckViolation, match="tasks_source_valid"):
                _task(conn, user_id, exam, source="plan")

        command.upgrade(config, "head")
        with psycopg.connect(url, autocommit=True) as conn:
            assert len(_new_columns(conn)) == 3
            assert conn.execute("SELECT version_num FROM app.alembic_version").fetchall() == [
                (ScriptDirectory.from_config(config).get_current_head(),)
            ]
    finally:
        drop_database(admin_url, name)
