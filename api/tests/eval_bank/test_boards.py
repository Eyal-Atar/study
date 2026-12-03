"""Tests for the boards: case x profile x fill (S46a Task 3)."""

import datetime as dt
import re

import pytest

from app.domain.pace import DEFAULT_PACE_PERCENT
from app.domain.planner import TaskKind, exam_budgets, exam_study_dates, phase_bounds, plan, replan
from app.domain.planner.dependencies import recall_rounds
from app.domain.rounds import RECALL_GAPS, analysis_budget
from eval import bank_eval
from eval.bank.boards import FILLS, Board, build_board, build_boards, paced, planner_tasks
from eval.bank.cases import load_cases
from eval.bank.clock import NOW, stable_id
from eval.bank.paths import SAVED_RUNS_FILE
from eval.bank.profiles import load_profiles, profile_by_id
from eval.bank.tasklists import (
    MOED_B_GENERAL_KIND,
    ListTask,
    ListTopic,
    TaskList,
    scale_saved,
    synthetic_list,
)
from tests.planner.factories import as_existing

BOARD_ID = re.compile(r"^[a-z0-9][a-z0-9_:.\-]{0,79}$")


def _saved(index: int) -> TaskList:
    return TaskList(
        id=f"saved:demo{index}:model",
        source="saved",
        course_type="problem_solving",
        topics=(ListTopic(key="t01", weight=3), ListTopic(key="t02", weight=2)),
        tasks=(
            ListTask(
                key="k001", kind=TaskKind.LEARN, minutes=60, focus=7, depends_on=None, topic="t01"
            ),
            ListTask(
                key="k002",
                kind=TaskKind.PRACTICE,
                minutes=60,
                focus=8,
                depends_on="k001",
                topic="t01",
            ),
            ListTask(
                key="k003", kind=TaskKind.LEARN, minutes=60, focus=7, depends_on=None, topic="t02"
            ),
            ListTask(
                key="k004",
                kind=TaskKind.PRACTICE,
                minutes=60,
                focus=8,
                depends_on="k003",
                topic="t02",
            ),
            ListTask(
                key="k005",
                kind=TaskKind.SIMULATION,
                minutes=120,
                focus=9,
                depends_on=None,
                topic=None,
            ),
        ),
        exam_minutes=None,
        budget=1500,
    )


def _all() -> tuple[Board, ...]:
    return build_boards(load_cases(), (_saved(1), _saved(2)), load_profiles())


def test_board_counts() -> None:
    cases = load_cases()
    profiles = load_profiles()
    assert len(cases) == 12
    assert len(profiles) == 11
    assert FILLS == (0.5, 1.0)
    boards = _all()
    assert len(boards) == 12 * 11 * 2 + 2 * 11 == 286
    ids = [b.id for b in boards]
    assert len(set(ids)) == len(ids)
    assert all(BOARD_ID.match(i) for i in ids)
    first = boards[0]
    assert first.id == f"{cases[0].id}:f50:{profiles[0].id}"
    assert first.list_id == f"{cases[0].id}:f50"
    # Order: case, profile (file order), fill; then the saved lists.
    assert boards[1].list_id == f"{cases[0].id}:f100"
    assert boards[1].profile_id == profiles[0].id
    assert boards[2].list_id == f"{cases[0].id}:f50"
    assert boards[2].profile_id == profiles[1].id
    assert boards[11 * 2].list_id == f"{cases[1].id}:f50"
    assert boards[12 * 11 * 2].source == "saved"
    assert boards[12 * 11 * 2].fill is None
    assert boards[12 * 11 * 2].id == f"saved:demo1:model:{profiles[0].id}"


def test_duplicate_board_ids_are_an_error() -> None:
    saved = _saved(1)
    with pytest.raises(RuntimeError):
        build_boards((), (saved, saved), load_profiles())


def test_marathon_has_six_exams_with_own_topics() -> None:
    cases = load_cases()
    profiles = load_profiles()
    case = next(c for c in cases if c.id.startswith("s01"))
    board = build_board(case, profile_by_id(profiles, "marathon"), fill=1.0)
    assert len(board.exams) == 6
    assert len({e.id for e in board.exams}) == 6
    assert [e.exam_date for e in board.exams] == sorted(e.exam_date for e in board.exams)
    per_exam: dict[object, set[object]] = {}
    for ref in board.topics.values():
        per_exam.setdefault(ref.exam_id, set()).add(ref.id)
    assert len(per_exam) == 6
    all_ids = [ref.id for ref in board.topics.values()]
    assert len(set(all_ids)) == len(all_ids)  # topics are never shared between exams
    assert {t.exam_id for t in board.tasks} <= {e.id for e in board.exams}


def test_timeline_overrides_days() -> None:
    cases = load_cases()
    case = next(c for c in cases if c.id.startswith("s01"))
    board = build_board(case, profile_by_id(load_profiles(), "late_starter_4d"), fill=0.5)
    assert [e.exam_date for e in board.exams] == [dt.date(2026, 12, 10)]
    plain = build_board(case, profile_by_id(load_profiles(), "full_time"), fill=0.5)
    assert plain.exams[0].exam_date == NOW.date() + dt.timedelta(days=case.course.days_to_exam)
    assert plain.now == NOW
    assert plain.exams[0].difficulty == 3
    assert plain.exams[0].id == stable_id(plain.id, "exam", 0)


def test_saved_board_exam_is_35_days_out() -> None:
    board = build_board(_saved(1), profile_by_id(load_profiles(), "full_time"), fill=None)
    assert [e.exam_date for e in board.exams] == [NOW.date() + dt.timedelta(days=35)]
    assert board.course_type == "problem_solving"
    assert board.exam_minutes is None


def test_every_topic_task_is_mapped() -> None:
    profiles = load_profiles()
    for board in _all()[::7]:
        for task in board.tasks:
            if task.kind in (TaskKind.LEARN, TaskKind.PRACTICE):
                topic_id = board.task_topic[task.id]
                assert board.topics[topic_id].exam_id == task.exam_id
                assert board.topics[topic_id].has_tasks
    assert profiles  # the sample above is not empty
    assert len(_all()[::7]) > 30


def test_missing_topic_in_map_without_tasks() -> None:
    cases = load_cases()
    case = next(c for c in cases if c.id.startswith("s03"))
    assert case.expect.missing_topic == "t12"
    board = build_board(case, profile_by_id(load_profiles(), "full_time"), fill=1.0)
    exam = board.exams[0]
    expected = stable_id(board.id, 0, "topic", "t12")
    assert expected in board.topics
    ref = board.topics[expected]
    assert ref.key == "t12"
    assert ref.exam_id == exam.id
    assert not ref.has_tasks
    assert expected not in set(board.task_topic.values())
    assert board.topics[stable_id(board.id, 0, "topic", "t01")].has_tasks


def test_gap_fields_come_from_the_profile() -> None:
    case = next(c for c in load_cases() if c.id.startswith("s01"))
    profile = profile_by_id(load_profiles(), "adhd")
    board = build_board(case, profile, fill=1.0)
    assert board.gap == profile.gap
    assert board.gap_value == profile.gap_value
    assert board.gap is not None
    assert board.exam_minutes == case.course.exam_minutes


def test_moed_b_board_uses_moed_b_tasks() -> None:
    case = next(c for c in load_cases() if c.id.startswith("s03"))
    board = build_board(case, profile_by_id(load_profiles(), "moed_b"), fill=1.0)
    assert board.tasks
    # Moed B tasks come from the product builder: no learn task, ids derived from b-keys.
    assert not [t for t in board.tasks if t.kind is TaskKind.LEARN]
    assert board.tasks[0].id == stable_id(board.id, 0, "b000")
    assert board.topics[stable_id(board.id, 0, "topic", "t12")].has_tasks is False


def test_boards_are_deterministic() -> None:
    first = _all()
    second = _all()
    assert [b.id for b in first] == [b.id for b in second]
    assert [b.tasks for b in first] == [b.tasks for b in second]
    assert [b.exams for b in first] == [b.exams for b in second]


def test_plan_runs_on_every_board() -> None:
    boards = _all()
    assert len(boards) == 286
    for board in boards:
        result = plan(board.profile, board.exams, planner_tasks(board), (), board.now)
        assert result is not None


# --- S47 Task 16: the boards as the product makes them after S47 -----------------------


def _full(board: Board) -> bool:
    """A board whose list fills its budget: fill 1.0 or a saved run."""
    return board.fill == 1.0 or board.source == "saved"


def test_topic_tasks_carry_their_topic_and_weight() -> None:
    """Test 1: every task of the list with a topic carries topic_id and topic_weight; the
    eval maps say the same as before (task_topic holds exactly those tasks)."""
    for board in _all()[::5]:
        for task in board.tasks:
            topic_id = board.task_topic.get(task.id)
            if topic_id is None:
                assert (task.topic_id, task.topic_weight) == (None, None)
            else:
                assert task.topic_id == topic_id
                assert task.topic_weight == board.topics[topic_id].weight
        assert set(board.task_topic) == {t.id for t in board.tasks if t.topic_id is not None}


def _trimmable(board: Board, exam_id: object) -> bool:
    """The list of the exam still has a practice task nothing depends on: the builders'
    trim (synthetic_list, scale_saved) would have dropped it if the list were over its
    bound. Lists of only simulations and their prerequisites stay over (s12, small
    marathon budgets), as before S47."""
    own = [t for t in board.tasks if t.exam_id == exam_id]
    depended = {t.depends_on for t in own}
    return any(t.kind is TaskKind.PRACTICE and t.id not in depended for t in own)


def test_the_analysis_list_is_built_for_the_analysis_budget() -> None:
    """Test 2: the list is made for analysis_budget(budget): it is exactly what the list
    builder gives for that budget, and at fill 1.0 its sum is at most 110% of it wherever
    the builder could still trim."""
    case = next(c for c in load_cases() if c.id.startswith("s01"))
    for profile_id in ("full_time", "worker"):
        board = build_board(case, profile_by_id(load_profiles(), profile_id), fill=1.0)
        (exam,) = board.exams
        budget = exam_budgets(board.profile, board.exams, board.now)[exam.id]
        expected = synthetic_list(case, analysis_budget(budget), 1.0)
        assert [(t.kind, t.estimated_minutes) for t in board.tasks] == [
            (t.kind, t.minutes) for t in expected.tasks
        ]
    saved = build_board(_saved(1), profile_by_id(load_profiles(), "full_time"), fill=None)
    budget = exam_budgets(saved.profile, saved.exams, saved.now)[saved.exams[0].id]
    assert [t.estimated_minutes for t in saved.tasks] == [
        t.minutes for t in scale_saved(_saved(1), analysis_budget(budget)).tasks
    ]

    checked = 0
    for board in _all():
        if not _full(board) or board.sitting == "moed_b":
            continue
        budgets = exam_budgets(board.profile, board.exams, board.now)
        for exam in board.exams:
            own = sum(t.estimated_minutes for t in board.tasks if t.exam_id == exam.id)
            if _trimmable(board, exam.id):
                assert own * 10 <= analysis_budget(budgets[exam.id]) * 11, board.id
                checked += 1
    assert checked > 100


def test_planner_tasks_are_the_list_then_the_rounds() -> None:
    """Test 3: planner_tasks is the list's tasks and then the code-made rounds; a round has
    a topic of the list with tasks, gap_days, optional and a deterministic id; at fill 1.0
    the planner's minutes stay within 110% of the exam's budget."""
    rounds_seen = 0
    for board in _all():
        assert planner_tasks(board) == (*board.tasks, *board.rounds)
        if board.sitting == "moed_b":
            assert board.rounds == ()
            continue
        exam_index = {exam.id: index for index, exam in enumerate(board.exams)}
        keys: dict[object, int] = {}
        for task in board.rounds:
            assert task.kind in (TaskKind.RECALL, TaskKind.FINAL_REVIEW)
            assert task.topic_id is not None
            ref = board.topics[task.topic_id]
            assert ref.has_tasks
            assert ref.exam_id == task.exam_id
            assert task.topic_weight == ref.weight
            if task.kind is TaskKind.FINAL_REVIEW:
                assert (task.gap_days, task.optional) == (0, False)
            else:
                assert task.gap_days in RECALL_GAPS
                # Rounds 2-4 are optional (round 2 since the ruling of 2.12, Task 19).
                assert task.optional == (task.gap_days >= RECALL_GAPS[1])
            key = keys.get(task.exam_id, 0)
            keys[task.exam_id] = key + 1
            assert task.id == stable_id(board.id, exam_index[task.exam_id], "round", key)
            rounds_seen += 1
        budgets = exam_budgets(board.profile, board.exams, board.now)
        for exam in board.exams:
            listed = sum(t.estimated_minutes for t in board.tasks if t.exam_id == exam.id)
            made = sum(t.estimated_minutes for t in board.rounds if t.exam_id == exam.id)
            assert made <= max(0, budgets[exam.id] - listed), board.id
            if _full(board) and _trimmable(board, exam.id):
                assert (listed + made) * 10 <= budgets[exam.id] * 11, board.id
    assert rounds_seen > 1000


def test_the_rounds_window_is_the_planners_study_dates() -> None:
    """Task 19: a board's recall round k is made only when the last day of learning of
    the exam's study dates (exam_study_dates), plus the round's spacing, is at most the
    last study date. Some reservist boards have holes in their calendar, so the dates let
    in rounds that a count of the days (2 x spacing <= days) would leave out."""
    beyond_count = 0
    for board in _all():
        if board.sitting == "moed_b":
            continue
        dates = exam_study_dates(board.profile, board.exams, board.now)
        number = recall_rounds(planner_tasks(board))
        for task in board.rounds:
            if task.kind is not TaskKind.RECALL:
                continue
            window = dates[task.exam_id]
            spacing = sum(RECALL_GAPS[: number[task.id]])
            b1, _ = phase_bounds(len(window))
            assert window[b1 - 1] + dt.timedelta(days=spacing) <= window[-1], board.id
            beyond_count += 2 * spacing > len(window)
    assert beyond_count > 0


def test_a_recall_round_waits_after_its_topics_learning() -> None:
    case = next(c for c in load_cases() if c.id.startswith("s01"))
    board = build_board(case, profile_by_id(load_profiles(), "full_time"), fill=1.0)
    by_id = {task.id: task for task in planner_tasks(board)}
    firsts = [t for t in board.rounds if t.kind is TaskKind.RECALL and t.gap_days == 2]
    assert firsts
    for recall in firsts:
        assert recall.depends_on is not None
        learn = by_id[recall.depends_on]
        assert (learn.kind, learn.topic_id) == (TaskKind.LEARN, recall.topic_id)
        assert learn in board.tasks
    assert build_board(case, profile_by_id(load_profiles(), "full_time"), fill=1.0) == board


def test_moed_b_general_review_is_a_final_review() -> None:
    """Decision 3: the bank's Moed B list asks build_moed_b_tasks for final_review general
    reviews, as the service will (MOED_B_GENERAL_KIND); a weak topic's review stays review."""
    assert MOED_B_GENERAL_KIND is TaskKind.FINAL_REVIEW
    case = next(c for c in load_cases() if c.id.startswith("s03"))
    board = build_board(case, profile_by_id(load_profiles(), "moed_b"), fill=1.0)
    assert board.sitting == "moed_b"
    kinds = {task.kind for task in board.tasks}
    assert TaskKind.FINAL_REVIEW in kinds
    assert TaskKind.REVIEW in kinds
    assert board.rounds == ()


def test_a_replan_right_after_a_plan_changes_nothing_on_the_quick_boards() -> None:
    """Test 8 (N4): on every board of --quick, a replan right after plan() at the same now
    adds no block and removes none."""
    *_, boards = bank_eval._inputs(quick=True, saved_path=SAVED_RUNS_FILE)
    assert len(boards) == 9
    for board in boards:
        tasks = planner_tasks(board)
        first = plan(board.profile, board.exams, tasks, (), board.now)
        again = replan(board.profile, board.exams, tasks, as_existing(first), board.now)
        assert again.removed == (), board.id
        assert all(block.block_id is not None for block in again.blocks), board.id
        assert len(again.blocks) == len(first.blocks), board.id


def test_board_plans_at_full_pace() -> None:
    boards = _all()
    assert boards
    for board in boards:
        assert board.profile.pace_percent == 100
        assert board.profile.preferred_window is None
    experiment = paced(boards[0])
    assert experiment.profile.pace_percent == DEFAULT_PACE_PERCENT
    assert experiment.profile.preferred_window is None
    assert experiment.id == boards[0].id
    assert boards[0].profile.pace_percent == 100  # a copy, not a change
