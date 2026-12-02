"""The study rounds the code adds to an exam when an analysis is applied (S47 Task 13).

A first analysis (save_analysis) and a reanalysis (apply_analysis) both call
insert_rounds after the analysis's tasks are written: a final review for each topic of
the analysis that has tasks, and spaced recalls after each topic's learning
(app.domain.rounds). They are written with source = 'plan' and the analysis's id, so a
reanalysis replaces them by the rules of the AI tasks and its undo takes them back.

The rounds are built exactly as the case bank builds them (eval/bank/boards.py::_rounds),
because the bank is what measured them: the analysis's topics that have tasks, a source
for each of their tasks, the exam's study days as the planner counts them
(exam_study_dates) and the minutes the exam's todo tasks leave of its budget. The one
conversion from rounds to tasks is round_tasks. Moed B has no rounds: only sitting 1.

A round's title is its topic's name: user content, in the language of the materials.
"""

import datetime as dt
from dataclasses import dataclass
from uuid import UUID, uuid4

from app.domain.planner import TaskKind, TaskStatus, exam_budgets, exam_study_dates
from app.domain.rounds import RoundSource, RoundTopic, round_tasks, study_rounds
from app.services.board import load_board
from app.services.profiles import Conn


@dataclass(frozen=True)
class AddedRound:
    task_id: UUID
    title: str
    kind: TaskKind
    minutes: int


def insert_rounds(
    conn: Conn, user_id: UUID, exam_id: UUID, analysis_id: UUID, now: dt.datetime
) -> tuple[AddedRound, ...]:
    """Write the rounds of the exam's applied analysis; what was written, in order.

    The caller holds the user's lock and has written the analysis's tasks (and deleted
    the tasks it replaces). An exam off the board (closed, past or deleted), or in its
    Moed B sitting, gets none.
    """
    board = load_board(conn, user_id, now)
    exam = next((e for e in board.exams if e.id == exam_id), None)
    if exam is None:
        return ()
    row = conn.execute(
        "SELECT sitting FROM app.exams WHERE user_id = %s AND id = %s", (user_id, exam_id)
    ).fetchone()
    if row is None or row["sitting"] != 1:
        return ()

    tasks = conn.execute(
        "SELECT id, kind, topic_id, position FROM app.tasks "
        "WHERE user_id = %s AND exam_id = %s AND sitting = 1 AND deleted_at IS NULL "
        "ORDER BY position NULLS LAST, created_at, id",
        (user_id, exam_id),
    ).fetchall()
    used = {task["topic_id"] for task in tasks if task["topic_id"] is not None}
    topic_rows = [
        topic
        for topic in conn.execute(
            "SELECT id, name, weight, position FROM app.topics "
            "WHERE user_id = %s AND analysis_id = %s ORDER BY position, id",
            (user_id, analysis_id),
        ).fetchall()
        if topic["id"] in used
    ]
    if not topic_rows:
        return ()
    topics = [
        RoundTopic(id=topic["id"], weight=topic["weight"], position=topic["position"])
        for topic in topic_rows
    ]
    names: dict[UUID, str] = {topic["id"]: topic["name"] for topic in topic_rows}
    sources = [
        RoundSource(
            id=task["id"],
            kind=TaskKind(task["kind"]),
            topic_id=task["topic_id"],
            position=task["position"],
        )
        for task in tasks
        if task["topic_id"] in names
    ]

    # The board holds the exam's live tasks of its current sitting, written just now.
    todo = sum(
        task.estimated_minutes
        for task in board.tasks
        if task.exam_id == exam_id and task.status is TaskStatus.TODO
    )
    minutes = max(0, exam_budgets(board.profile, board.exams, now).get(exam_id, 0) - todo)
    window = exam_study_dates(board.profile, board.exams, now).get(exam_id, ())
    rounds = study_rounds(topics, sources, window, minutes)
    planned = round_tasks(exam, topics, rounds, lambda _key: uuid4())

    # After the analysis's tasks; one by one, in order: a round's prerequisite (a learn,
    # or an earlier round: depends_on_key < key) is always written before it.
    base = max((task["position"] for task in tasks if task["position"] is not None), default=0)
    added: list[AddedRound] = []
    for new, task in zip(rounds, planned, strict=True):
        title = names[new.topic_id]
        conn.execute(
            "INSERT INTO app.tasks (id, user_id, exam_id, title, kind, estimated_minutes, "
            "focus, depends_on_task_id, source, topic_id, gap_days, optional, position, "
            "analysis_id) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'plan', %s, %s, %s, %s, %s)",
            (
                task.id,
                user_id,
                exam_id,
                title,
                task.kind.value,
                task.estimated_minutes,
                task.focus,
                task.depends_on,
                task.topic_id,
                task.gap_days,
                task.optional,
                base + 1 + new.key,
                analysis_id,
            ),
        )
        added.append(
            AddedRound(
                task_id=task.id, title=title, kind=task.kind, minutes=task.estimated_minutes
            )
        )
    return tuple(added)
