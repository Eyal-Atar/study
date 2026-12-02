"""insert_rounds (S47 Task 13): the study rounds the code adds to an analysed exam.

The rounds are built as the case bank builds them (eval/bank/boards.py::_rounds): the
topics of the analysis that have tasks, a source for each of their tasks, the window of
exam_study_dates and the minutes the exam's todo tasks leave of its budget.
"""

import datetime as dt
from collections.abc import Callable, Iterator, Sequence
from contextlib import AbstractContextManager
from typing import Any
from uuid import UUID

import psycopg
import pytest
from psycopg.conninfo import make_conninfo
from psycopg.rows import DictRow, dict_row

from app.auth import CurrentUser
from app.db.session import user_transaction
from app.domain.planner import Task, TaskKind, exam_budgets, exam_study_dates
from app.services.board import load_board
from app.services.rounds import AddedRound, insert_rounds
from eval.bank.boards import _rounds as _bank_rounds
from eval.bank.clock import stable_id
from eval.bank.tasklists import ListTask, ListTopic, TaskList
from tests.api.factories import NOW, TEST_PROFILE, insert_exam, set_profile

type Conn = psycopg.Connection[DictRow]

SHORT_EXAM = dt.date(2026, 11, 20)  # 4 study days: 16-19 November
LONG_EXAM = dt.date(2026, 11, 30)  # 14 study days: 16-29 November


@pytest.fixture
def user_db(migrated_database_url: str) -> Iterator[Conn]:
    url = make_conninfo(migrated_database_url, user="studyflow_api")
    with psycopg.connect(url, row_factory=dict_row, autocommit=True) as conn:
        yield conn


@pytest.fixture
def user(make_user: Callable[[], CurrentUser], db: psycopg.Connection) -> CurrentUser:
    created = make_user()
    set_profile(db, created.id, **TEST_PROFILE)
    return created


@pytest.fixture
def transaction(user_db: Conn, user: CurrentUser) -> Callable[[], AbstractContextManager[Conn]]:
    return lambda: user_transaction(user_db, user)


def _id(row: Any) -> UUID:
    assert row is not None
    return UUID(str(row[0]))


class Analysis:
    """An applied analysis written as save_analysis writes it: topics, then AI tasks."""

    def __init__(self, db: psycopg.Connection, user: CurrentUser, exam: UUID) -> None:
        self.db = db
        self.user = user
        self.exam = exam
        self.id = _id(
            db.execute(
                "INSERT INTO app.analyses (user_id, exam_id, status, output, total_minutes, "
                "budget_minutes, applied_at) VALUES (%s, %s, 'applied', '{}', 0, 0, now()) "
                "RETURNING id",
                (user.id, exam),
            ).fetchone()
        )
        self.topics: dict[str, UUID] = {}
        self.tasks: list[UUID] = []

    def topic(self, name: str, weight: int) -> UUID:
        topic_id = _id(
            self.db.execute(
                "INSERT INTO app.topics (user_id, exam_id, name, weight, position, analysis_id) "
                "VALUES (%s, %s, %s, %s, %s, %s) RETURNING id",
                (self.user.id, self.exam, name, weight, len(self.topics) + 1, self.id),
            ).fetchone()
        )
        self.topics[name] = topic_id
        return topic_id

    def task(
        self, kind: str, topic: str | None, minutes: int = 60, *, status: str = "todo"
    ) -> UUID:
        task_id = _id(
            self.db.execute(
                "INSERT INTO app.tasks (user_id, exam_id, title, kind, estimated_minutes, "
                "focus, source, topic_id, position, analysis_id, status) "
                "VALUES (%s, %s, %s, %s, %s, 5, 'ai', %s, %s, %s, %s) RETURNING id",
                (
                    self.user.id,
                    self.exam,
                    f"משימה {len(self.tasks) + 1}",
                    kind,
                    minutes,
                    None if topic is None else self.topics[topic],
                    len(self.tasks) + 1,
                    self.id,
                    status,
                ),
            ).fetchone()
        )
        self.tasks.append(task_id)
        return task_id


def _insert(
    transaction: Callable[[], AbstractContextManager[Conn]],
    user: CurrentUser,
    analysis: Analysis,
    now: dt.datetime = NOW,
) -> tuple[AddedRound, ...]:
    with transaction() as conn:
        return insert_rounds(conn, user.id, analysis.exam, analysis.id, now)


def _plan_rows(db: psycopg.Connection, exam: UUID) -> list[dict[str, Any]]:
    with db.cursor(row_factory=dict_row) as cur:
        return list(
            cur.execute(
                "SELECT * FROM app.tasks WHERE exam_id = %s AND source = 'plan' "
                "AND deleted_at IS NULL ORDER BY position",
                (exam,),
            ).fetchall()
        )


def _window_and_budget(
    transaction: Callable[[], AbstractContextManager[Conn]], user: CurrentUser, exam: UUID
) -> tuple[Sequence[dt.date], int]:
    with transaction() as conn:
        board = load_board(conn, user.id, NOW)
    window = exam_study_dates(board.profile, board.exams, NOW)[exam]
    return window, exam_budgets(board.profile, board.exams, NOW)[exam]


def _user_tasks(db: psycopg.Connection, user: CurrentUser, exam: UUID, minutes: int) -> None:
    """The user's own todo tasks of `minutes` in all (a task is 600 minutes at most)."""
    while minutes > 0:
        size = min(minutes, 600)
        db.execute(
            "INSERT INTO app.tasks (user_id, exam_id, title, kind, estimated_minutes, source) "
            "VALUES (%s, %s, 'שלי', 'practice', %s, 'user')",
            (user.id, exam, size),
        )
        minutes -= size


def _three_topics(db: psycopg.Connection, user: CurrentUser, exam: UUID) -> Analysis:
    """A (5) learnt twice and practised, B (3) learnt, C (1) only practised, D (2) no task."""
    analysis = Analysis(db, user, exam)
    for name, weight in (("A", 5), ("B", 3), ("C", 1), ("D", 2)):
        analysis.topic(name, weight)
    analysis.task("review", None, 30)
    analysis.task("learn", "A")
    analysis.task("learn", "A")
    analysis.task("practice", "A", 45)
    analysis.task("learn", "B")
    analysis.task("practice", "C", 45)
    return analysis


def test_a_long_window_gets_final_reviews_and_recalls(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=LONG_EXAM)
    analysis = _three_topics(db, user, exam)
    window, budget = _window_and_budget(transaction, user, exam)
    assert len(window) == 14
    assert budget - 300 > 400  # minutes for every round

    added = _insert(transaction, user, analysis)

    rows = _plan_rows(db, exam)
    a, b, c = analysis.topics["A"], analysis.topics["B"], analysis.topics["C"]
    learn_a2, learn_b = analysis.tasks[2], analysis.tasks[4]
    assert [
        (
            r["title"],
            r["kind"],
            r["topic_id"],
            r["estimated_minutes"],
            r["focus"],
            r["gap_days"],
            r["optional"],
            r["position"],
        )
        for r in rows
    ] == [
        ("A", "recall", a, 20, 6, 2, False, 7),
        ("B", "recall", b, 20, 6, 2, False, 8),
        ("A", "final_review", a, 105, 5, 0, False, 9),
        ("B", "final_review", b, 75, 5, 0, False, 10),
        ("C", "final_review", c, 45, 5, 0, False, 11),
        ("A", "recall", a, 20, 6, 5, True, 12),
        ("B", "recall", b, 20, 6, 5, True, 13),
    ]
    # The first recall waits for the topic's last learn; the second for the first recall.
    assert [r["depends_on_task_id"] for r in rows] == [
        learn_a2,
        learn_b,
        None,
        None,
        None,
        rows[0]["id"],
        rows[1]["id"],
    ]
    assert {r["analysis_id"] for r in rows} == {analysis.id}
    assert {r["sitting"] for r in rows} == {1}
    assert {r["status"] for r in rows} == {"todo"}
    assert added == tuple(
        AddedRound(
            task_id=r["id"],
            title=r["title"],
            kind=TaskKind(r["kind"]),
            minutes=r["estimated_minutes"],
        )
        for r in rows
    )


def test_a_window_under_five_study_days_gets_only_final_reviews(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=SHORT_EXAM)
    analysis = _three_topics(db, user, exam)
    window, budget = _window_and_budget(transaction, user, exam)
    assert len(window) == 4
    assert budget - 300 >= 225  # every final review fits

    _insert(transaction, user, analysis)

    assert [(r["title"], r["kind"]) for r in _plan_rows(db, exam)] == [
        ("A", "final_review"),
        ("B", "final_review"),
        ("C", "final_review"),
    ]


def test_the_minutes_are_the_budget_less_the_exams_todo_tasks(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=LONG_EXAM)
    analysis = _three_topics(db, user, exam)
    _, budget = _window_and_budget(transaction, user, exam)
    # Neither a done task nor a deleted one takes from the rounds' minutes.
    analysis.task("practice", "B", 500, status="done")
    deleted = analysis.task("practice", "B", 500)
    db.execute("UPDATE app.tasks SET deleted_at = now() WHERE id = %s", (deleted,))
    # A user's todo task does: what is left is 130 minutes.
    _user_tasks(db, user, exam, budget - 300 - 130)

    _insert(transaction, user, analysis)

    # recall A 20, recall B 20, final A 105 does not fit, final B 75, final C 45 does not.
    assert [(r["title"], r["kind"]) for r in _plan_rows(db, exam)] == [
        ("A", "recall"),
        ("B", "recall"),
        ("B", "final_review"),
    ]


def test_no_minutes_left_means_no_rounds(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=LONG_EXAM)
    analysis = _three_topics(db, user, exam)
    _, budget = _window_and_budget(transaction, user, exam)
    _user_tasks(db, user, exam, budget)

    assert _insert(transaction, user, analysis) == ()
    assert _plan_rows(db, exam) == []


def test_an_exam_without_topics_gets_no_rounds(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=LONG_EXAM)
    analysis = Analysis(db, user, exam)
    analysis.task("learn", None)
    analysis.task("simulation", None, 120)

    assert _insert(transaction, user, analysis) == ()
    assert _plan_rows(db, exam) == []


def test_only_the_analysis_topics_with_tasks_get_rounds(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=SHORT_EXAM)
    older = Analysis(db, user, exam)
    older.topic("Old", 5)
    older.task("learn", "Old", status="done")
    analysis = Analysis(db, user, exam)
    analysis.topic("New", 2)
    analysis.topic("Empty", 5)
    analysis.task("learn", "New")

    _insert(transaction, user, analysis)

    assert [(r["title"], r["kind"]) for r in _plan_rows(db, exam)] == [("New", "final_review")]


def test_a_closed_exam_gets_no_rounds(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=LONG_EXAM)
    analysis = _three_topics(db, user, exam)
    db.execute("UPDATE app.exams SET closure = 'done', closed_at = now() WHERE id = %s", (exam,))

    assert _insert(transaction, user, analysis) == ()
    assert _plan_rows(db, exam) == []


def test_a_past_exam_gets_no_rounds(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=SHORT_EXAM)
    analysis = _three_topics(db, user, exam)

    assert _insert(transaction, user, analysis, now=NOW + dt.timedelta(days=5)) == ()
    assert _plan_rows(db, exam) == []


def test_a_moed_b_sitting_gets_no_rounds(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=LONG_EXAM)
    db.execute(
        "UPDATE app.exams SET sitting = 2, first_exam_date = '2026-11-10' WHERE id = %s",
        (exam,),
    )
    analysis = _three_topics(db, user, exam)

    assert _insert(transaction, user, analysis) == ()
    assert _plan_rows(db, exam) == []


def test_the_service_makes_the_rounds_the_bank_measured(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    """The same board through eval/bank/boards.py::_rounds and through insert_rounds gives
    the same round tasks: kind, topic, minutes, gap, optional, prerequisite and order."""
    exam_id = insert_exam(db, user.id, exam_date=LONG_EXAM)
    weights = {"A": 5, "B": 3, "C": 1, "D": 2}
    # (kind, topic, minutes) in list order; D has no task.
    listed = [
        ("review", None, 30),
        ("learn", "A", 60),
        ("learn", "A", 60),
        ("practice", "A", 45),
        ("learn", "B", 60),
        ("practice", "C", 45),
    ]
    analysis = Analysis(db, user, exam_id)
    for name, weight in weights.items():
        analysis.topic(name, weight)
    for kind, topic, minutes in listed:
        analysis.task(kind, topic, minutes)
    with transaction() as conn:
        board = load_board(conn, user.id, NOW)
    [exam] = [e for e in board.exams if e.id == exam_id]
    budget = exam_budgets(board.profile, board.exams, NOW)[exam_id]
    window = exam_study_dates(board.profile, board.exams, NOW)[exam_id]

    # The bank's side: the same list, with the bank's ids.
    board_id, index = "parity", 0
    topic_ids = {key: stable_id(board_id, index, "topic", key) for key in weights}
    exam_list = TaskList(
        id="parity",
        source="saved",
        course_type="parity",
        topics=tuple(ListTopic(key=key, weight=weight) for key, weight in weights.items()),
        tasks=tuple(
            ListTask(
                key=f"K{i}",
                kind=TaskKind(kind),
                minutes=minutes,
                focus=5,
                depends_on=None,
                topic=topic,
            )
            for i, (kind, topic, minutes) in enumerate(listed, start=1)
        ),
        exam_minutes=None,
        budget=budget,
    )
    own = [
        Task(
            id=stable_id(board_id, index, "task", i),
            exam_id=exam_id,
            kind=TaskKind(kind),
            estimated_minutes=minutes,
            focus=5,
            topic_id=None if topic is None else topic_ids[topic],
            topic_weight=None if topic is None else weights[topic],
        )
        for i, (kind, topic, minutes) in enumerate(listed)
    ]
    bank = _bank_rounds(board_id, index, exam, exam_list, own, budget, window)
    assert bank  # a board with rounds to compare

    def bank_shape(task: Task) -> tuple[Any, ...]:
        own_index = {t.id: f"task {i}" for i, t in enumerate(own)}
        round_index = {t.id: f"round {i}" for i, t in enumerate(bank)}
        assert task.topic_id is not None  # every round has its topic
        topic = {value: key for key, value in topic_ids.items()}[task.topic_id]
        prerequisite = (
            None
            if task.depends_on is None
            else own_index.get(task.depends_on) or round_index[task.depends_on]
        )
        return (
            task.kind.value,
            topic,
            task.estimated_minutes,
            task.gap_days,
            task.optional,
            prerequisite,
        )

    _insert(transaction, user, analysis)
    rows = _plan_rows(db, exam_id)

    def service_shape(row: dict[str, Any]) -> tuple[Any, ...]:
        own_index = {task_id: f"task {i}" for i, task_id in enumerate(analysis.tasks)}
        round_index = {r["id"]: f"round {i}" for i, r in enumerate(rows)}
        topic = {value: key for key, value in analysis.topics.items()}[row["topic_id"]]
        depends_on = row["depends_on_task_id"]
        prerequisite = (
            None if depends_on is None else own_index.get(depends_on) or round_index[depends_on]
        )
        return (
            row["kind"],
            topic,
            row["estimated_minutes"],
            row["gap_days"],
            row["optional"],
            prerequisite,
        )

    assert [service_shape(row) for row in rows] == [bank_shape(task) for task in bank]


def test_a_light_topic_gets_a_first_recall_and_no_second(
    db: psycopg.Connection,
    user: CurrentUser,
    transaction: Callable[[], AbstractContextManager[Conn]],
) -> None:
    exam = insert_exam(db, user.id, exam_date=LONG_EXAM)
    analysis = Analysis(db, user, exam)
    analysis.topic("Light", 2)
    analysis.topic("Heavy", 3)
    analysis.task("learn", "Light")
    analysis.task("learn", "Heavy")
    window, _ = _window_and_budget(transaction, user, exam)
    assert len(window) == 14

    _insert(transaction, user, analysis)

    recalls = [
        (r["title"], r["gap_days"], r["optional"])
        for r in _plan_rows(db, exam)
        if r["kind"] == "recall"
    ]
    assert recalls == [("Heavy", 2, False), ("Light", 2, False), ("Heavy", 5, True)]
