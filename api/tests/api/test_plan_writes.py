from collections.abc import Callable
from typing import Any
from uuid import UUID

import psycopg
from psycopg.types.json import Jsonb

from app.auth import CurrentUser
from app.db.pool import Database
from app.domain.planner import BlockWhy, Interval, PlannedBlock, PlanResult, WhyCode
from app.services.board import load_board
from app.services.plan_writes import (
    Changes,
    VersionReason,
    apply_result,
    delete_open_blocks,
    renumber,
    why_json,
    write_changes,
)
from tests.api.factories import (
    NOW,
    TEST_PROFILE,
    Z,
    insert_block,
    insert_exam,
    insert_task,
    scalar,
    set_profile,
)

MakeUser = Callable[[], CurrentUser]


def _user(make_user: MakeUser, db: psycopg.Connection) -> CurrentUser:
    user = make_user()
    set_profile(db, user.id, **TEST_PROFILE)
    return user


def test_apply_result_without_changes_writes_nothing(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = _user(make_user, db)
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=60)
    insert_block(db, user.id, task, Z(2026, 11, 16, 8, 0), Z(2026, 11, 16, 9, 0))
    with database.transaction(user) as conn:
        board = load_board(conn, user.id, NOW, lock=True)
        same = PlanResult(
            blocks=tuple(
                PlannedBlock(
                    task_id=block.task_id,
                    interval=block.interval,
                    part_index=block.part_index,
                    part_count=block.part_count,
                    block_id=block.id,
                )
                for block in board.blocks
            ),
            removed=(),
            unscheduled=(),
            warnings=(),
            shortfalls=(),
        )
        assert apply_result(conn, user.id, board, same, VersionReason.REPLAN) is None
    assert scalar(db, "SELECT count(*) FROM app.plan_versions") == 0
    assert scalar(db, "SELECT count(*) FROM app.blocks WHERE plan_version_id IS NULL") == 1


def test_renumber_counts_live_blocks_only(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = _user(make_user, db)
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=240)
    missed = insert_block(
        db, user.id, task, Z(2026, 11, 15, 8, 0), Z(2026, 11, 15, 9, 0), status="missed"
    )
    done = insert_block(
        db, user.id, task, Z(2026, 11, 15, 10, 0), Z(2026, 11, 15, 11, 0), status="done"
    )
    first = insert_block(db, user.id, task, Z(2026, 11, 16, 8, 0), Z(2026, 11, 16, 9, 0))
    second = insert_block(db, user.id, task, Z(2026, 11, 16, 10, 0), Z(2026, 11, 16, 11, 0))
    with database.transaction(user) as conn:
        renumber(conn, user.id, NOW)
    numbering = {
        row[0]: (row[1], row[2])
        for row in db.execute(
            "SELECT id, part_index, part_count FROM app.blocks WHERE task_id = %s", (task,)
        ).fetchall()
    }
    assert numbering == {missed: (1, 1), done: (1, 3), first: (2, 3), second: (3, 3)}


def test_delete_open_blocks_keeps_started_and_past(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = _user(make_user, db)
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=240)
    past = insert_block(db, user.id, task, Z(2026, 11, 15, 8, 0), Z(2026, 11, 15, 9, 0))
    started = insert_block(db, user.id, task, Z(2026, 11, 16, 4, 30), Z(2026, 11, 16, 5, 30))
    insert_block(db, user.id, task, Z(2026, 11, 16, 8, 0), Z(2026, 11, 16, 9, 0), pinned=True)
    insert_block(db, user.id, task, Z(2026, 11, 16, 10, 0), Z(2026, 11, 16, 11, 0))
    with database.transaction(user) as conn:
        board = load_board(conn, user.id, NOW, lock=True)
        version = delete_open_blocks(
            conn, user.id, board, [task], VersionReason.TASK_DELETED, task_id=task
        )
    assert version is not None
    left = {row[0] for row in db.execute("SELECT id FROM app.blocks").fetchall()}
    assert left == {past, started}
    assert scalar(db, "SELECT reason FROM app.plan_versions WHERE id = %s", version) == (
        "task_deleted"
    )
    assert scalar(db, "SELECT task_id FROM app.plan_versions WHERE id = %s", version) == task
    with database.transaction(user) as conn:
        board = load_board(conn, user.id, NOW, lock=True)
        again = delete_open_blocks(conn, user.id, board, [task], VersionReason.TASK_DELETED)
    assert again is None
    assert scalar(db, "SELECT count(*) FROM app.plan_versions") == 1


def _write(
    database: Database,
    user: CurrentUser,
    *,
    added: tuple[PlannedBlock, ...] = (),
    renumbered: tuple[PlannedBlock, ...] = (),
) -> None:
    with database.transaction(user) as conn:
        write_changes(conn, user.id, Changes(removed=(), added=added, renumbered=renumbered), None)


def _planned_block(task: UUID, hour: int, why: BlockWhy | None) -> PlannedBlock:
    return PlannedBlock(
        task_id=task,
        interval=Interval(Z(2026, 11, 16, hour, 0), Z(2026, 11, 16, hour + 1, 0)),
        part_index=1,
        part_count=1,
        why=why,
    )


def test_write_changes_stores_why_without_none_keys_and_null_without_why(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = _user(make_user, db)
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam)
    why = BlockWhy(code=WhyCode.RECALL_ROUND, round=2, days=5)
    _write(database, user, added=(_planned_block(task, 8, why), _planned_block(task, 10, None)))
    rows: dict[Any, Any] = dict(
        db.execute(
            "SELECT extract(hour FROM starts_at AT TIME ZONE 'UTC'), why FROM app.blocks"
        ).fetchall()
    )
    assert rows[8] == {"code": "recall_round", "round": 2, "days": 5}
    assert rows[10] is None
    assert why_json(None) is None
    layer = why_json(BlockWhy(code=WhyCode.OPTIONAL_LAYER, layer=3))
    assert layer is not None
    assert layer.obj == {"code": "optional_layer", "layer": 3}


def test_renumbering_a_block_keeps_its_why(
    database: Database, make_user: MakeUser, db: psycopg.Connection
) -> None:
    user = _user(make_user, db)
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam)
    block = insert_block(db, user.id, task, Z(2026, 11, 16, 8, 0), Z(2026, 11, 16, 9, 0))
    db.execute("UPDATE app.blocks SET why = %s WHERE id = %s", (Jsonb({"code": "catch_up"}), block))
    renumbered = PlannedBlock(
        task_id=task,
        interval=Interval(Z(2026, 11, 16, 8, 0), Z(2026, 11, 16, 9, 0)),
        part_index=2,
        part_count=3,
        block_id=block,
    )
    _write(database, user, renumbered=(renumbered,))
    row = db.execute("SELECT part_index, part_count, why FROM app.blocks").fetchone()
    assert row == (2, 3, {"code": "catch_up"})
