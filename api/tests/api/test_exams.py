import datetime as dt
from collections.abc import Callable
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from tests.api.factories import (
    NOW,
    TEST_PROFILE,
    Z,
    insert_block,
    insert_exam,
    insert_task,
    replan_apply,
    scalar,
    set_profile,
)
from tests.fixtures_db import ApiUser, FrozenClock

MakeApiUser = Callable[[], ApiUser]


@pytest.fixture
def user(make_api_user: MakeApiUser, db: psycopg.Connection, clock: FrozenClock) -> ApiUser:
    created = make_api_user()
    set_profile(db, created.id, **TEST_PROFILE)
    clock.set(NOW)
    return created


def test_exam_crud(api: TestClient, user: ApiUser) -> None:
    later = api.post(
        "/exams", json={"name": "מאוחר", "exam_date": "2026-12-01"}, headers=user.headers
    )
    assert later.status_code == 201, later.text
    assert later.json()["plan_affected"] is True
    assert later.json()["exam"]["difficulty"] == 3
    sooner = api.post(
        "/exams",
        json={"name": "  מוקדם ", "exam_date": "2026-11-20", "difficulty": 5},
        headers=user.headers,
    )
    assert sooner.status_code == 201
    assert sooner.json()["exam"]["name"] == "מוקדם"

    listed = api.get("/exams", headers=user.headers).json()
    assert [exam["name"] for exam in listed] == ["מוקדם", "מאוחר"]

    exam_id = later.json()["exam"]["id"]
    renamed = api.patch(f"/exams/{exam_id}", json={"name": "חדש"}, headers=user.headers)
    assert renamed.status_code == 200
    assert renamed.json()["plan_affected"] is False
    assert renamed.json()["exam"]["name"] == "חדש"
    moved = api.patch(f"/exams/{exam_id}", json={"exam_date": "2026-12-05"}, headers=user.headers)
    assert moved.json()["plan_affected"] is True
    harder = api.patch(f"/exams/{exam_id}", json={"difficulty": 1}, headers=user.headers)
    assert harder.json()["plan_affected"] is True


@pytest.mark.parametrize(
    "body",
    [
        {"name": "", "exam_date": "2026-12-01"},
        {"name": "   ", "exam_date": "2026-12-01"},
        {"name": "x" * 201, "exam_date": "2026-12-01"},
        {"name": "x", "exam_date": "2026-12-01", "difficulty": 6},
        {"name": "x", "exam_date": "2026-12-01", "difficulty": 0},
        {"name": "x", "exam_date": "2026-11-15"},
        {"name": "x", "exam_date": "2026-11-16"},
        {"name": "x", "exam_date": "2026-12-01", "unknown": 1},
    ],
)
def test_exam_validation(api: TestClient, user: ApiUser, body: dict[str, Any]) -> None:
    response = api.post("/exams", json=body, headers=user.headers)
    assert response.status_code == 422, response.text
    if body["exam_date"] in ("2026-11-15", "2026-11-16") and "unknown" not in body:
        assert response.json()["code"] == "exam_in_past"


def test_patch_exam_into_the_past_and_missing(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    for date in ("2026-11-15", "2026-11-16"):  # today is 2026-11-16: no study day is left
        past = api.patch(f"/exams/{exam}", json={"exam_date": date}, headers=user.headers)
        assert past.status_code == 422
        assert past.json()["code"] == "exam_in_past"
    assert str(scalar(db, "SELECT exam_date FROM app.exams WHERE id = %s", exam)) == "2026-11-20"
    empty = api.patch(f"/exams/{exam}", json={}, headers=user.headers)
    assert empty.status_code == 422
    gone = insert_exam(db, user.id, exam_date="2026-11-20", deleted=True)
    missing = api.patch(f"/exams/{gone}", json={"name": "x"}, headers=user.headers)
    assert missing.status_code == 404
    assert api.delete(f"/exams/{gone}", headers=user.headers).status_code == 404


def test_delete_exam_removes_future_blocks_and_undo_brings_them_back(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    task = insert_task(db, user.id, exam, minutes=180)
    insert_block(
        db, user.id, task, Z(2026, 11, 15, 9), Z(2026, 11, 15, 10),
        status="done", part_index=1, part_count=3,
    )  # fmt: skip
    first = (Z(2026, 11, 16, 9), Z(2026, 11, 16, 10))
    second = (Z(2026, 11, 17, 9), Z(2026, 11, 17, 10))
    insert_block(db, user.id, task, *first, part_index=2, part_count=3)
    insert_block(db, user.id, task, *second, part_index=3, part_count=3)

    deleted = api.delete(f"/exams/{exam}", headers=user.headers)
    assert deleted.status_code == 200, deleted.text
    body = deleted.json()
    assert body["plan_affected"] is True
    assert body["version_id"] is not None
    assert scalar(db, "SELECT count(*) FROM app.blocks WHERE status = 'planned'") == 0
    assert scalar(db, "SELECT count(*) FROM app.blocks WHERE status = 'done'") == 1
    assert api.get("/exams", headers=user.headers).json() == []

    undone = api.post("/plan/undo", json={"version_id": body["version_id"]}, headers=user.headers)
    assert undone.status_code == 200, undone.text
    assert [e["id"] for e in api.get("/exams", headers=user.headers).json()] == [str(exam)]
    rows = db.execute(
        "SELECT starts_at, ends_at FROM app.blocks WHERE status = 'planned' ORDER BY starts_at"
    ).fetchall()
    assert rows == [first, second]


def _too_far(response: Any) -> None:
    assert response.status_code == 422, response.text
    body = response.json()
    assert body["code"] == "validation_error"
    assert [error["loc"] for error in body["errors"]] == [["body", "exam_date"]]


def test_exam_date_is_at_most_two_years_ahead(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    last = (NOW.date() + dt.timedelta(days=730)).isoformat()
    after = (NOW.date() + dt.timedelta(days=731)).isoformat()
    for date in (after, "9999-12-31"):
        _too_far(api.post("/exams", json={"name": "רחוק", "exam_date": date}, headers=user.headers))
    assert scalar(db, "SELECT count(*) FROM app.exams") == 0
    created = api.post("/exams", json={"name": "רחוק", "exam_date": last}, headers=user.headers)
    assert created.status_code == 201, created.text

    exam = created.json()["exam"]["id"]
    for date in (after, "9999-12-31"):
        _too_far(api.patch(f"/exams/{exam}", json={"exam_date": date}, headers=user.headers))
    assert str(scalar(db, "SELECT exam_date FROM app.exams WHERE id = %s", exam)) == last


def test_an_exam_dated_today_keeps_its_date_on_other_changes(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-16")
    renamed = api.patch(f"/exams/{exam}", json={"name": "חדש"}, headers=user.headers)
    assert renamed.status_code == 200, renamed.text
    same = api.patch(
        f"/exams/{exam}", json={"name": "שוב", "exam_date": "2026-11-16"}, headers=user.headers
    )
    assert same.status_code == 200, same.text
    assert same.json()["plan_affected"] is False
    tomorrow = api.patch(f"/exams/{exam}", json={"exam_date": "2026-11-17"}, headers=user.headers)
    assert tomorrow.status_code == 200, tomorrow.text


def test_tomorrow_follows_the_profile_timezone(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    set_profile(db, user.id, timezone="Asia/Jerusalem")
    clock.set(Z(2026, 11, 15, 23, 30))  # 01:30 on 2026-11-16 in Jerusalem, 2026-11-15 in UTC
    today = api.post(
        "/exams", json={"name": "היום", "exam_date": "2026-11-16"}, headers=user.headers
    )
    assert today.status_code == 422, today.text
    assert today.json()["code"] == "exam_in_past"
    tomorrow = api.post(
        "/exams", json={"name": "מחר", "exam_date": "2026-11-17"}, headers=user.headers
    )
    assert tomorrow.status_code == 201, tomorrow.text


def test_exam_in_past_says_the_date_has_passed_or_is_today(api: TestClient, user: ApiUser) -> None:
    response = api.post(
        "/exams", json={"name": "היום", "exam_date": "2026-11-16"}, headers=user.headers
    )
    assert response.json()["title"] == "The exam date has already passed, or it's today."


def test_today_follows_the_profile_timezone_for_the_upper_bound(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    set_profile(db, user.id, timezone="Asia/Jerusalem")
    clock.set(Z(2026, 11, 15, 23, 30))  # 01:30 on 2026-11-16 in Jerusalem
    last = (dt.date(2026, 11, 16) + dt.timedelta(days=730)).isoformat()
    created = api.post("/exams", json={"name": "רחוק", "exam_date": last}, headers=user.headers)
    assert created.status_code == 201, created.text


@pytest.mark.parametrize("method", ["post", "patch"])
def test_exam_name_with_a_nul_character_is_422(
    api: TestClient, user: ApiUser, db: psycopg.Connection, method: str
) -> None:
    body = {"name": "a\u0000b", "exam_date": "2026-11-20"}
    if method == "post":
        response = api.post("/exams", json=body, headers=user.headers)
    else:
        exam = insert_exam(db, user.id, exam_date="2026-11-20")
        response = api.patch(f"/exams/{exam}", json={"name": body["name"]}, headers=user.headers)
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
    assert response.json()["errors"][0]["loc"][:2] == ["body", "name"]


def test_exams_carry_a_stable_colour(
    api: TestClient, user: ApiUser, make_api_user: MakeApiUser, db: psycopg.Connection
) -> None:
    first = api.post("/exams", json={"name": "א", "exam_date": "2026-12-01"}, headers=user.headers)
    second = api.post("/exams", json={"name": "ב", "exam_date": "2026-12-02"}, headers=user.headers)
    assert first.json()["exam"]["color_index"] == 0
    assert second.json()["exam"]["color_index"] == 1
    listed = api.get("/exams", headers=user.headers).json()
    assert [exam["color_index"] for exam in listed] == [0, 1]

    exam_id = second.json()["exam"]["id"]
    patched = api.patch(f"/exams/{exam_id}", json={"name": "חדש"}, headers=user.headers)
    assert patched.json()["exam"]["color_index"] == 1
    rejected = api.patch(f"/exams/{exam_id}", json={"color_index": 3}, headers=user.headers)
    assert rejected.status_code == 422

    other = make_api_user()
    set_profile(db, other.id, **TEST_PROFILE)
    mine = api.post("/exams", json={"name": "ג", "exam_date": "2026-12-03"}, headers=other.headers)
    assert mine.json()["exam"]["color_index"] == 0
    assert [e["color_index"] for e in api.get("/exams", headers=other.headers).json()] == [0]
    assert [e["color_index"] for e in api.get("/exams", headers=user.headers).json()] == [0, 1]


def test_start_time_on_create_and_patch(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    timed = api.post(
        "/exams",
        json={"name": "הסתברות", "exam_date": "2026-11-20", "start_time": "09:00"},
        headers=user.headers,
    )
    assert timed.status_code == 201, timed.text
    assert timed.json()["exam"]["start_time"] == "09:00"
    untimed = api.post(
        "/exams", json={"name": "אלגו", "exam_date": "2026-11-21"}, headers=user.headers
    )
    assert untimed.json()["exam"]["start_time"] is None
    listed = api.get("/exams", headers=user.headers).json()
    assert [exam["start_time"] for exam in listed] == ["09:00", None]

    exam_id = timed.json()["exam"]["id"]
    moved = api.patch(f"/exams/{exam_id}", json={"start_time": "14:30"}, headers=user.headers)
    assert moved.status_code == 200, moved.text
    assert moved.json()["exam"]["start_time"] == "14:30"
    assert moved.json()["plan_affected"] is True
    same = api.patch(f"/exams/{exam_id}", json={"start_time": "14:30"}, headers=user.headers)
    assert same.json()["plan_affected"] is False
    cleared = api.patch(f"/exams/{exam_id}", json={"start_time": None}, headers=user.headers)
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["exam"]["start_time"] is None
    assert cleared.json()["plan_affected"] is True
    assert scalar(db, "SELECT start_time FROM app.exams WHERE id = %s", exam_id) is None


@pytest.mark.parametrize("value", ["09:00:30", "09:00:00.5", "25:00", "09:00+02:00", "nine", 900])
def test_start_time_is_a_whole_local_minute(
    api: TestClient, user: ApiUser, db: psycopg.Connection, value: object
) -> None:
    created = api.post(
        "/exams",
        json={"name": "x", "exam_date": "2026-11-20", "start_time": value},
        headers=user.headers,
    )
    assert created.status_code == 422, created.text
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    patched = api.patch(f"/exams/{exam}", json={"start_time": value}, headers=user.headers)
    assert patched.status_code == 422, patched.text


def test_only_start_time_may_be_null_in_a_patch(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    for field in ("name", "exam_date", "difficulty"):
        response = api.patch(f"/exams/{exam}", json={field: None}, headers=user.headers)
        assert response.status_code == 422, (field, response.text)


def test_a_new_date_or_start_time_resets_the_exam_day_push(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")

    def mark() -> None:
        db.execute("UPDATE app.exams SET exam_day_notified_at = %s WHERE id = %s", (NOW, exam))

    def notified() -> object:
        return scalar(db, "SELECT exam_day_notified_at FROM app.exams WHERE id = %s", exam)

    mark()
    api.patch(f"/exams/{exam}", json={"name": "חדש"}, headers=user.headers)
    assert notified() == NOW
    api.patch(f"/exams/{exam}", json={"start_time": "09:00"}, headers=user.headers)
    assert notified() is None
    mark()
    api.patch(f"/exams/{exam}", json={"start_time": "09:00"}, headers=user.headers)
    assert notified() == NOW
    api.patch(f"/exams/{exam}", json={"exam_date": "2026-11-21"}, headers=user.headers)
    assert notified() is None


def _closure_push_after_time_change(
    api: TestClient,
    user: ApiUser,
    db: psycopg.Connection,
    clock: FrozenClock,
    *,
    start: str | None,
    now: dt.datetime,
    patch: dict[str, Any],
) -> object:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    if start is not None:
        db.execute("UPDATE app.exams SET start_time = %s WHERE id = %s", (start, exam))
    db.execute("UPDATE app.exams SET closure_notified_at = %s WHERE id = %s", (now, exam))
    clock.set(now)
    response = api.patch(f"/exams/{exam}", json=patch, headers=user.headers)
    assert response.status_code == 200, response.text
    return scalar(db, "SELECT closure_notified_at FROM app.exams WHERE id = %s", exam)


def test_a_later_start_time_after_the_closure_push_lets_it_go_out_again(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    # 09:00 exam: the push went out at 11:00; moved to 16:00 the closure opens at 18:00.
    now = dt.datetime(2026, 11, 20, 11, 30, tzinfo=dt.UTC)
    assert (
        _closure_push_after_time_change(
            api, user, db, clock, start="09:00", now=now, patch={"start_time": "16:00"}
        )
        is None
    )


def test_a_new_start_time_on_an_exam_without_one_resets_the_closure_push(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    # No time: the push went out at 19:00; a start at 20:00 closes at 22:00, still ahead.
    now = dt.datetime(2026, 11, 20, 19, 30, tzinfo=dt.UTC)
    assert (
        _closure_push_after_time_change(
            api, user, db, clock, start=None, now=now, patch={"start_time": "20:00"}
        )
        is None
    )


def test_removing_the_start_time_resets_the_closure_push_when_19_is_ahead(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    now = dt.datetime(2026, 11, 20, 12, 0, tzinfo=dt.UTC)
    assert (
        _closure_push_after_time_change(
            api, user, db, clock, start="09:00", now=now, patch={"start_time": None}
        )
        is None
    )


def test_a_start_time_whose_closure_already_passed_keeps_the_closure_push(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    # 09:00 -> 08:00: the closure would open at 10:00, already past at 11:30.
    now = dt.datetime(2026, 11, 20, 11, 30, tzinfo=dt.UTC)
    assert (
        _closure_push_after_time_change(
            api, user, db, clock, start="09:00", now=now, patch={"start_time": "08:00"}
        )
        == now
    )


def test_the_same_start_time_leaves_the_closure_push_alone(
    api: TestClient, user: ApiUser, db: psycopg.Connection, clock: FrozenClock
) -> None:
    now = dt.datetime(2026, 11, 20, 11, 30, tzinfo=dt.UTC)
    assert (
        _closure_push_after_time_change(
            api, user, db, clock, start="09:00", now=now, patch={"start_time": "09:00"}
        )
        == now
    )


def test_a_closed_exam_keeps_its_start_time(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    db.execute("UPDATE app.exams SET closure = 'done', closed_at = %s WHERE id = %s", (NOW, exam))
    response = api.patch(f"/exams/{exam}", json={"start_time": "09:00"}, headers=user.headers)
    assert response.status_code == 409, response.text
    assert response.json()["code"] == "invalid_state"


def test_an_earlier_start_time_moves_the_exam_day_blocks_on_replan(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    db.execute("UPDATE app.exams SET start_time = '12:00' WHERE id = %s", (exam,))
    task = insert_task(db, user.id, exam, minutes=180)
    done = (Z(2026, 11, 15, 9), Z(2026, 11, 15, 10))
    insert_block(db, user.id, task, *done, status="done", part_index=1, part_count=2)
    insert_block(
        db, user.id, task, Z(2026, 11, 20, 10), Z(2026, 11, 20, 11), part_index=2, part_count=2
    )

    moved = api.patch(f"/exams/{exam}", json={"start_time": "09:00"}, headers=user.headers)
    assert moved.status_code == 200, moved.text
    assert moved.json()["plan_affected"] is True
    replan_apply(api, user)

    late = scalar(
        db,
        "SELECT count(*) FROM app.blocks WHERE status = 'planned' AND ends_at > %s",
        Z(2026, 11, 20, 9),
    )
    assert late == 0
    rows = db.execute("SELECT starts_at, ends_at FROM app.blocks WHERE status = 'done'").fetchall()
    assert rows == [done]


def test_a_night_block_before_the_exam_leaves_when_the_start_moves_before_it(
    api: TestClient, user: ApiUser, db: psycopg.Connection
) -> None:
    # A night owl: awake until 03:00, so the night before the exam runs into the exam day.
    set_profile(db, user.id, wake_time="10:00", sleep_time="03:00", study_windows=["night"])
    exam = insert_exam(db, user.id, exam_date="2026-11-20")
    db.execute("UPDATE app.exams SET start_time = '02:00' WHERE id = %s", (exam,))
    task = insert_task(db, user.id, exam, minutes=60)
    insert_block(db, user.id, task, Z(2026, 11, 20, 0, 30), Z(2026, 11, 20, 1, 30))
    on_exam_day = (
        "SELECT count(*) FROM app.blocks WHERE status = 'planned' AND ends_at > %s "
        "AND starts_at < %s"
    )
    replan_apply(api, user)
    assert scalar(db, on_exam_day, Z(2026, 11, 20, 0), Z(2026, 11, 20, 2)) == 1

    moved = api.patch(f"/exams/{exam}", json={"start_time": "01:00"}, headers=user.headers)
    assert moved.json()["plan_affected"] is True
    replan_apply(api, user)
    assert scalar(db, on_exam_day, Z(2026, 11, 20, 1), Z(2026, 11, 21)) == 0
