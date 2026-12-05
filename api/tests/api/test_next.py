"""GET /next (W04): the main screen's state, read only.

task, missed, simulation or day_done; what comes after it today; where "move to later
today" would put a missed block; today's count and the week's done blocks, Sunday first.
"""

import datetime as dt
from collections.abc import Callable
from typing import Any
from uuid import UUID

import psycopg
import pytest
from fastapi.testclient import TestClient

from tests.api.factories import (
    TEST_PROFILE,
    Z,
    insert_block,
    insert_exam,
    insert_task,
    scalar,
    set_profile,
)
from tests.fixtures_db import ApiUser, FrozenClock

MakeApiUser = Callable[[], ApiUser]

# Monday 2026-11-16, 13:00 UTC: the morning is over, the afternoon window is open.
# Its week runs from Sunday 2026-11-15 to Saturday 2026-11-21.
NOON = Z(2026, 11, 16, 13)


@pytest.fixture
def user(make_api_user: MakeApiUser, db: psycopg.Connection, clock: FrozenClock) -> ApiUser:
    created = make_api_user()
    set_profile(db, created.id, **TEST_PROFILE)
    clock.set(NOON)
    return created


def _next(api: TestClient, user: ApiUser) -> dict[str, Any]:
    response = api.get("/next", headers=user.headers)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def _id(block: dict[str, Any] | None) -> str | None:
    return None if block is None else str(block["id"])


def _all_blocks(db: psycopg.Connection, user_id: UUID) -> list[tuple[Any, ...]]:
    return [
        tuple(row)
        for row in db.execute(
            "SELECT id, task_id, starts_at, ends_at, status, pinned, part_index, part_count, why "
            "FROM app.blocks WHERE user_id = %s ORDER BY starts_at, id",
            (user_id,),
        ).fetchall()
    ]


def _versions(db: psycopg.Connection, user_id: UUID) -> int:
    return int(scalar(db, "SELECT count(*) FROM app.plan_versions WHERE user_id = %s", user_id))


def test_an_empty_board_is_day_done_with_a_week_from_sunday(api: TestClient, user: ApiUser) -> None:
    body = _next(api, user)
    assert body["state"] == "day_done"
    assert body["date"] == "2026-11-16"
    assert body["block"] is None
    assert body["then"] is None
    assert body["move_to"] is None
    assert body["today"] == {"total": 0, "done": 0}
    days = body["week"]["days"]
    assert [day["date"] for day in days] == [f"2026-11-{d}" for d in range(15, 22)]
    assert dt.date.fromisoformat(days[0]["date"]).weekday() == 6  # Sunday
    assert all(day["done"] == 0 for day in days)
    assert body["week"]["done"] == 0


def test_the_next_block_today_and_the_one_after_it(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=180)
    third = insert_block(db, user.id, task, Z(2026, 11, 16, 16), Z(2026, 11, 16, 17))
    first = insert_block(db, user.id, task, Z(2026, 11, 16, 14), Z(2026, 11, 16, 15))
    second = insert_block(db, user.id, task, Z(2026, 11, 16, 15), Z(2026, 11, 16, 16))
    # Tomorrow's block is not today's "then".
    insert_block(db, user.id, task, Z(2026, 11, 17, 9), Z(2026, 11, 17, 10))

    body = _next(api, user)
    assert body["state"] == "task"
    assert _id(body["block"]) == str(first)
    assert _id(body["then"]) == str(second)
    assert body["move_to"] is None
    assert body["today"] == {"total": 3, "done": 0}
    assert str(third) not in (_id(body["block"]), _id(body["then"]))


def test_a_running_block_is_the_next_block(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=120)
    later = insert_block(db, user.id, task, Z(2026, 11, 16, 15), Z(2026, 11, 16, 16))
    running = insert_block(db, user.id, task, Z(2026, 11, 16, 12, 30), Z(2026, 11, 16, 13, 30))

    body = _next(api, user)
    assert body["state"] == "task"
    assert _id(body["block"]) == str(running)
    assert body["block"]["state"] == "in_progress"
    assert _id(body["then"]) == str(later)


def test_a_block_that_ended_without_a_mark_is_missed_before_the_next_one(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=120)
    ended = insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))
    future = insert_block(db, user.id, task, Z(2026, 11, 16, 15), Z(2026, 11, 16, 16))

    body = _next(api, user)
    assert body["state"] == "missed"
    assert _id(body["block"]) == str(ended)
    assert body["block"]["state"] == "overdue"
    assert _id(body["then"]) == str(future)
    assert body["today"] == {"total": 2, "done": 0}


def test_of_two_missed_blocks_the_latest_is_shown(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=120)
    today = insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))
    insert_block(db, user.id, task, Z(2026, 11, 15, 9), Z(2026, 11, 15, 10))

    body = _next(api, user)
    assert body["state"] == "missed"
    assert _id(body["block"]) == str(today)
    assert body["then"] is None


def test_move_to_is_where_reschedule_today_only_places_the_block(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=60)
    block = insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))

    body = _next(api, user)
    assert body["state"] == "missed"
    assert body["move_to"] is not None
    move_to = dt.datetime.fromisoformat(body["move_to"])
    assert NOON <= move_to < Z(2026, 11, 16, 23)

    response = api.post(
        f"/blocks/{block}/reschedule", json={"today_only": True}, headers=user.headers
    )
    assert response.status_code == 200, response.text
    placed = response.json()["blocks"]
    assert len(placed) == 1
    assert dt.datetime.fromisoformat(placed[0]["starts_at"]) == move_to


def test_move_to_is_null_when_today_has_no_room(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=60)
    block = insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))
    # The rest of today's afternoon window, and of today's study minutes, is taken.
    busy = insert_task(db, user.id, exam, minutes=240, title="תופסת")
    taken = insert_block(db, user.id, busy, Z(2026, 11, 16, 13), Z(2026, 11, 16, 17), pinned=True)

    body = _next(api, user)
    assert body["state"] == "missed"
    assert _id(body["block"]) == str(block)
    assert _id(body["then"]) == str(taken)
    assert body["move_to"] is None

    response = api.post(
        f"/blocks/{block}/reschedule", json={"today_only": True}, headers=user.headers
    )
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "placement_failed"


def test_a_simulation_block_is_the_simulation_state(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    simulation = insert_task(db, user.id, exam, minutes=120, kind="simulation")
    block = insert_block(db, user.id, simulation, Z(2026, 11, 16, 14), Z(2026, 11, 16, 16))

    body = _next(api, user)
    assert body["state"] == "simulation"
    assert _id(body["block"]) == str(block)
    assert body["block"]["task_kind"] == "simulation"


def test_a_day_with_every_block_done_is_day_done(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=120)
    insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10), status="done")
    insert_block(db, user.id, task, Z(2026, 11, 16, 10), Z(2026, 11, 16, 11), status="done")
    # Missed and skipped blocks are not part of today's count.
    insert_block(db, user.id, task, Z(2026, 11, 16, 11), Z(2026, 11, 16, 12), status="missed")

    body = _next(api, user)
    assert body["state"] == "day_done"
    assert body["block"] is None
    assert body["then"] is None
    assert body["today"] == {"total": 2, "done": 2}


def test_the_week_counts_done_blocks_by_study_day_from_sunday(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-25")
    task = insert_task(db, user.id, exam, minutes=600)
    insert_block(db, user.id, task, Z(2026, 11, 15, 10), Z(2026, 11, 15, 11), status="done")
    insert_block(db, user.id, task, Z(2026, 11, 17, 9), Z(2026, 11, 17, 10), status="done")
    insert_block(db, user.id, task, Z(2026, 11, 17, 10), Z(2026, 11, 17, 11), status="done")
    # Last week's done block, and a planned block this week, are not counted.
    insert_block(db, user.id, task, Z(2026, 11, 14, 9), Z(2026, 11, 14, 10), status="done")
    insert_block(db, user.id, task, Z(2026, 11, 18, 9), Z(2026, 11, 18, 10))

    week = _next(api, user)["week"]
    assert [day["done"] for day in week["days"]] == [1, 0, 2, 0, 0, 0, 0]
    assert week["done"] == 3


def test_a_missed_block_with_a_later_block_of_its_exam_today_has_no_move_to(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    # Known limit: the later block counts against today's minutes of the same exam, so
    # "later today" has no room and the action refuses, even though the afternoon is open.
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=120)
    missed = insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))
    insert_block(db, user.id, task, Z(2026, 11, 16, 15), Z(2026, 11, 16, 16))

    body = _next(api, user)
    assert body["state"] == "missed"
    assert _id(body["block"]) == str(missed)
    assert body["move_to"] is None

    response = api.post(
        f"/blocks/{missed}/reschedule", json={"today_only": True}, headers=user.headers
    )
    assert response.status_code == 409, response.text
    assert response.json()["reason"] == "no_time_today"


def test_a_block_whose_exam_row_vanished_between_reads_is_left_out(
    api: TestClient,
    user: ApiUser,
    db: psycopg.Connection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=45)
    insert_block(db, user.id, task, Z(2026, 11, 16, 14), Z(2026, 11, 16, 14, 45))
    monkeypatch.setattr("app.services.next._exam_dates", lambda conn, user_id, exam_ids: {})

    body = _next(api, user)
    assert body["state"] == "day_done"
    assert body["block"] is None
    assert body["then"] is None


def test_minutes_and_days_to_exam_and_a_deleted_exam_is_left_out(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    gone = insert_exam(db, user.id, exam_date="2026-11-18", deleted=True)
    gone_task = insert_task(db, user.id, gone, minutes=60)
    insert_block(db, user.id, gone_task, Z(2026, 11, 16, 13, 30), Z(2026, 11, 16, 14))
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=45)
    block = insert_block(db, user.id, task, Z(2026, 11, 16, 14), Z(2026, 11, 16, 14, 45))

    body = _next(api, user)
    assert body["state"] == "task"
    assert _id(body["block"]) == str(block)
    assert body["block"]["minutes"] == 45
    assert body["block"]["days_to_exam"] == 4
    assert body["then"] is None
    assert body["today"] == {"total": 1, "done": 0}


def test_days_to_exam_counts_from_the_local_date(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    # Jerusalem is UTC+2 in November: 23:00 UTC on the 16th is already the 17th there.
    set_profile(db, user.id, timezone="Asia/Jerusalem", sleep_time="02:00")
    clock.set(Z(2026, 11, 16, 22, 30))
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=30)
    insert_block(db, user.id, task, Z(2026, 11, 16, 22, 45), Z(2026, 11, 16, 23, 15))

    block = _next(api, user)["block"]
    assert block is not None
    assert block["days_to_exam"] == 3


def test_get_next_writes_nothing(api: TestClient, user: ApiUser, db: psycopg.Connection) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=60)
    insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))
    # Tomorrow's block of another task: on the board the dry run places around.
    other = insert_task(db, user.id, exam, minutes=60)
    insert_block(db, user.id, other, Z(2026, 11, 17, 9), Z(2026, 11, 17, 10))
    before = _all_blocks(db, user.id)

    first = _next(api, user)
    second = _next(api, user)
    assert first == second
    assert first["move_to"] is not None
    assert _all_blocks(db, user.id) == before
    assert _versions(db, user.id) == 0


def test_another_user_does_not_see_the_blocks(
    api: TestClient, make_api_user: MakeApiUser, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=120, title="של א")
    ended = insert_block(db, user.id, task, Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))
    future = insert_block(db, user.id, task, Z(2026, 11, 16, 15), Z(2026, 11, 16, 16))
    done = insert_block(db, user.id, task, Z(2026, 11, 15, 9), Z(2026, 11, 15, 10), status="done")
    other = make_api_user()
    set_profile(db, other.id, **TEST_PROFILE)
    a_before = _all_blocks(db, user.id)

    response = api.get("/next", headers=other.headers)
    assert response.status_code == 200, response.text
    for value in (exam, task, ended, future, done, "של א"):
        assert str(value) not in response.text
    body = response.json()
    assert body["state"] == "day_done"
    assert body["today"] == {"total": 0, "done": 0}
    assert body["week"]["done"] == 0
    assert _all_blocks(db, user.id) == a_before
    assert _id(_next(api, user)["block"]) == str(ended)
