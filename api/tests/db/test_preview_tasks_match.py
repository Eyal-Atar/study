"""The draft is planned from the same input the real board gets (S59 Task 9).

save_analysis writes a whole answer; load_board reads its AI tasks back. preview_tasks of
the same answer must give the same planner tasks, in the same order, on every field but
the ids (the draft's are uuid5 of the job, the exam and the key; the database's are its
own), which are compared through the answer's keys.
"""

import datetime as dt
from collections.abc import Callable, Iterator
from typing import Any
from uuid import UUID

import psycopg
import pytest
from psycopg.conninfo import make_conninfo
from psycopg.rows import DictRow, dict_row

from app.ai.schema import AnalysisOutput
from app.auth import CurrentUser
from app.db.session import user_transaction
from app.domain.first_days import preview_task_id, preview_tasks
from app.domain.planner import Task
from app.services.analysis import AnalysisDraft, _Prepared, save_analysis
from app.services.board import load_board
from tests.api.factories import NOW, TEST_PROFILE, insert_exam, set_profile

type Conn = psycopg.Connection[DictRow]

JOB = UUID("00000000-0000-4000-8000-00000000a0b1")


@pytest.fixture
def user_db(migrated_database_url: str) -> Iterator[Conn]:
    url = make_conninfo(migrated_database_url, user="studyflow_api")
    with psycopg.connect(url, row_factory=dict_row, autocommit=True) as conn:
        yield conn


def _task(
    key: str, kind: str, topic: str | None, minutes: int, depends: str | None = None, focus: int = 5
) -> dict[str, Any]:
    return {
        "key": key,
        "title": f"משימה {key}",
        "kind": kind,
        "topic_key": topic,
        "minutes": minutes,
        "focus": focus,
        "depends_on": depends,
        "material_key": None,
        "reason": "",
    }


ANSWER = AnalysisOutput.model_validate(
    {
        "topics": [
            {"key": "T1", "name": "גבולות", "weight": 5, "evidence": ""},
            {"key": "T2", "name": "נגזרות", "weight": 2, "evidence": ""},
            {"key": "T3", "name": "אינטגרלים", "weight": 3, "evidence": ""},
        ],
        "tasks": [
            _task("K1", "learn", "T1", 120, focus=7),
            _task("K2", "practice", "T1", 90, depends="K1"),
            _task("K3", "learn", "T2", 60),
            _task("K4", "review", "T2", 45, depends="K3", focus=4),
            _task("K5", "learn", "T3", 150),
            _task("K6", "practice", "T3", 90, depends="K5"),
            _task("K7", "simulation", None, 180),
            _task("K8", "simulation_review", None, 60, depends="K7"),
        ],
        "gaps": [],
    }
)


def _by_key(task: Task, names: dict[UUID, str]) -> tuple[Any, ...]:
    """Every field of the task, its ids replaced by the answer's keys."""
    return (
        names[task.id],
        task.exam_id,
        task.kind,
        task.estimated_minutes,
        task.focus,
        None if task.depends_on is None else names[task.depends_on],
        task.status,
        task.bite_minutes,
        None if task.topic_id is None else names[task.topic_id],
        task.topic_weight,
        task.gap_days,
        task.optional,
    )


def test_preview_tasks_equal_the_ai_tasks_load_board_reads(
    db: psycopg.Connection, user_db: Conn, make_user: Callable[[], CurrentUser]
) -> None:
    user = make_user()
    set_profile(db, user.id, **TEST_PROFILE)
    exam_id = insert_exam(db, user.id, exam_date=NOW.date() + dt.timedelta(days=30))
    total = sum(task.minutes for task in ANSWER.tasks)
    prepared = _Prepared(
        draft=AnalysisDraft(output=ANSWER, dropped=(), total_minutes=total, warnings=(), usage=()),
        material_ids={},
        warnings=(),
        budget_minutes=total,
    )

    with user_transaction(user_db, user) as conn:
        _, saved = save_analysis(conn, user.id, exam_id, prepared, now=NOW)
    with user_transaction(user_db, user) as conn:
        board = load_board(conn, user.id, NOW)

    # The same save added the study rounds (source 'plan'). They are not in the draft:
    # they are built from all the topics and each topic's last learn, known only from the
    # whole answer (section 3 of "what S47 changed" in the S59 plan).
    ai_ids = set(saved.task_ids.values())
    assert any(t.exam_id == exam_id and t.id not in ai_ids for t in board.tasks)
    saved_tasks = [t for t in board.tasks if t.id in ai_ids]
    [exam] = [e for e in board.exams if e.id == exam_id]
    weights = {topic.key: topic.weight for topic in ANSWER.topics}

    draft = preview_tasks(JOB, exam, ANSWER.tasks, weights)

    saved_names = {task_id: key for key, task_id in saved.task_ids.items()}
    saved_names |= {topic_id: key for key, topic_id in saved.topic_ids.items()}
    draft_names = {preview_task_id(JOB, exam_id, t.key): t.key for t in ANSWER.tasks}
    draft_names |= {preview_task_id(JOB, exam_id, key): key for key in weights}
    assert len(draft) == len(ANSWER.tasks)
    assert [_by_key(t, draft_names) for t in draft] == [
        _by_key(t, saved_names) for t in saved_tasks
    ]
