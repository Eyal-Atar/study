"""The study rounds the code adds to an exam (S47 Task 9): a final review for each topic
and spaced recall rounds after each topic's learning, within the minutes left for them."""

import ast
import datetime as dt
from collections.abc import Sequence
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.domain import rounds as rounds_module
from app.domain.planner import Exam, Task, TaskKind
from app.domain.rounds import (
    RECALL_GAPS,
    ROUND_ORDER,
    ROUNDS_SHARE_PERCENT,
    NewRound,
    RoundSource,
    RoundTopic,
    analysis_budget,
    round_tasks,
    study_rounds,
)
from tests.planner.strategies import PROPERTY_SETTINGS

LEARN = TaskKind.LEARN
PRACTICE = TaskKind.PRACTICE
RECALL = TaskKind.RECALL
FINAL = TaskKind.FINAL_REVIEW


def _window(days: int) -> tuple[dt.date, ...]:
    """A window of this many study days in a row, from November 1 (Task 19: the rule on
    consecutive days is the rule of Task 9)."""
    return tuple(dt.date(2026, 11, 1) + dt.timedelta(days=i) for i in range(days))


def _dates(*offsets: int) -> tuple[dt.date, ...]:
    """Study days at these offsets from November 1."""
    return tuple(dt.date(2026, 11, 1) + dt.timedelta(days=i) for i in offsets)


def _topic(weight: int, position: int) -> RoundTopic:
    return RoundTopic(id=uuid4(), weight=weight, position=position)


def _source(kind: TaskKind, topic: RoundTopic | None, position: int) -> RoundSource:
    return RoundSource(
        id=uuid4(), kind=kind, topic_id=None if topic is None else topic.id, position=position
    )


def _final(key: int, topic: RoundTopic) -> NewRound:
    return NewRound(
        key=key,
        kind=FINAL,
        minutes=30 + 15 * topic.weight,
        focus=5,
        topic_id=topic.id,
        depends_on=None,
        depends_on_key=None,
        gap_days=0,
        optional=False,
        round=0,
    )


def _recall(
    key: int,
    topic: RoundTopic,
    number: int,
    *,
    depends_on: UUID | None = None,
    depends_on_key: int | None = None,
) -> NewRound:
    return NewRound(
        key=key,
        kind=RECALL,
        minutes=20,
        focus=6,
        topic_id=topic.id,
        depends_on=depends_on,
        depends_on_key=depends_on_key,
        gap_days=RECALL_GAPS[number - 1],
        optional=number >= 2,
        round=number,
    )


def _worked_example() -> tuple[list[RoundTopic], list[RoundSource]]:
    """Chapter 4: topics of weight 5, 3 and 2, each with a learn and its practice, and a
    review without a topic."""
    t1, t2, t3 = _topic(5, 1), _topic(3, 2), _topic(2, 3)
    tasks = [
        _source(TaskKind.REVIEW, None, 0),
        _source(LEARN, t1, 1),
        _source(PRACTICE, t1, 2),
        _source(PRACTICE, t1, 3),
        _source(LEARN, t2, 4),
        _source(PRACTICE, t2, 5),
        _source(LEARN, t3, 6),
        _source(PRACTICE, t3, 7),
        _source(TaskKind.SIMULATION, None, 8),
        _source(TaskKind.SIMULATION_REVIEW, None, 9),
    ]
    # Given out of weight order: the rounds follow the weight, not the input.
    return [t3, t1, t2], tasks


def _learn_of(tasks: Sequence[RoundSource], topic: RoundTopic) -> UUID:
    return next(t.id for t in tasks if t.kind is LEARN and t.topic_id == topic.id)


def test_the_constants_of_the_plan() -> None:
    assert ROUNDS_SHARE_PERCENT == 20
    assert ROUND_ORDER == ("recall_1", "final_review", "recall_2", "recall_3", "recall_4")
    assert RECALL_GAPS == (2, 5, 12, 25)


def test_the_analysis_gets_what_the_rounds_leave() -> None:
    assert analysis_budget(3000) == 2400
    assert analysis_budget(101) == 81
    assert analysis_budget(0) == 0


# Test 1: the worked example of chapter 4.


def test_the_rounds_of_the_worked_example() -> None:
    """Three final reviews (105, 75, 60) and three first recalls; no second round, since
    2 x (2 + 5) = 14 > 10."""
    topics, tasks = _worked_example()
    t3, t1, t2 = topics
    result = study_rounds(topics, tasks, _window(10), 1050)
    assert result == (
        _recall(0, t1, 1, depends_on=_learn_of(tasks, t1)),
        _recall(1, t2, 1, depends_on=_learn_of(tasks, t2)),
        _recall(2, t3, 1, depends_on=_learn_of(tasks, t3)),
        _final(3, t1),
        _final(4, t2),
        _final(5, t3),
    )
    assert [r.minutes for r in result if r.kind is FINAL] == [105, 75, 60]
    assert sum(r.minutes for r in result) == 300


# Test 2: what does not fit is skipped, and the next item is tried.


def test_a_round_that_does_not_fit_is_skipped_and_the_next_goes_in() -> None:
    """150 minutes: the three first recalls (60); of the 90 left, F1 (105) is skipped,
    F2 (75) goes in, and F3 (60) no longer does."""
    topics, tasks = _worked_example()
    t3, t1, t2 = topics
    assert study_rounds(topics, tasks, _window(10), 150) == (
        _recall(0, t1, 1, depends_on=_learn_of(tasks, t1)),
        _recall(1, t2, 1, depends_on=_learn_of(tasks, t2)),
        _recall(2, t3, 1, depends_on=_learn_of(tasks, t3)),
        _final(3, t2),
    )


def test_the_order_of_the_design_document_puts_the_final_reviews_first(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The switch of decision 2: with the document's order, 150 minutes give F1 (105),
    then two recalls (40); the third recall and F2, F3 do not fit."""
    monkeypatch.setattr(
        rounds_module,
        "ROUND_ORDER",
        ("final_review", "recall_1", "recall_2", "recall_3", "recall_4"),
    )
    topics, tasks = _worked_example()
    _, t1, t2 = topics
    assert study_rounds(topics, tasks, _window(10), 150) == (
        _final(0, t1),
        _recall(1, t1, 1, depends_on=_learn_of(tasks, t1)),
        _recall(2, t2, 1, depends_on=_learn_of(tasks, t2)),
    )


# Test 3: which rounds the window holds.


def test_a_window_of_four_days_gets_final_reviews_only() -> None:
    """2 x 2 <= 4, but recalls need a window of 5 study days or more."""
    topics, tasks = _worked_example()
    result = study_rounds(topics, tasks, _window(4), 1050)
    assert [r.kind for r in result] == [FINAL] * 3


def test_a_window_of_five_days_gets_the_first_recalls() -> None:
    topics, tasks = _worked_example()
    result = study_rounds(topics, tasks, _window(5), 1050)
    assert [(r.kind, r.round) for r in result] == [(RECALL, 1)] * 3 + [(FINAL, 0)] * 3


def test_a_window_of_fourteen_days_gets_second_rounds_for_weight_three_and_up() -> None:
    topics, tasks = _worked_example()
    _, t1, t2 = topics
    result = study_rounds(topics, tasks, _window(14), 1050)
    assert result[6:] == (
        _recall(6, t1, 2, depends_on_key=0),
        _recall(7, t2, 2, depends_on_key=1),
    )
    assert study_rounds(topics, tasks, _window(13), 1050) == result[:6]


def test_a_window_of_forty_days_gets_optional_third_rounds() -> None:
    """Each topic with a round before gets a third, after its last one: the second for
    weight 3 and up, the first for the light topic. The fourth needs 88 days."""
    topics, tasks = _worked_example()
    t3, t1, t2 = topics
    result = study_rounds(topics, tasks, _window(40), 1050)
    assert result[8:] == (
        _recall(8, t1, 3, depends_on_key=6),
        _recall(9, t2, 3, depends_on_key=7),
        _recall(10, t3, 3, depends_on_key=2),
    )
    assert all(r.optional and r.gap_days == 12 for r in result[8:])
    assert all(r.optional for r in result[6:8])
    assert not any(r.optional for r in result[:6])
    assert study_rounds(topics, tasks, _window(37), 1050) == result[:8]


def test_a_window_of_eighty_eight_days_gets_optional_fourth_rounds() -> None:
    topics, tasks = _worked_example()
    t3, t1, t2 = topics
    result = study_rounds(topics, tasks, _window(88), 1050)
    assert result[11:] == (
        _recall(11, t1, 4, depends_on_key=8),
        _recall(12, t2, 4, depends_on_key=9),
        _recall(13, t3, 4, depends_on_key=10),
    )
    assert all(r.optional and r.gap_days == 25 for r in result[11:])
    assert len(study_rounds(topics, tasks, _window(87), 1050)) == 11


def test_the_second_round_is_optional() -> None:
    """Manager ruling (2.12): the second recall round is optional like the third and the
    fourth; the first recall and the final reviews stay core."""
    topics, tasks = _worked_example()
    result = study_rounds(topics, tasks, _window(14), 1050)
    assert [(r.round, r.optional) for r in result] == [(1, False)] * 3 + [(0, False)] * 3 + [
        (2, True)
    ] * 2


# Task 19: the window is the dates of the planner's study days, and the rule is on dates.


def test_a_hole_after_the_anchor_lets_the_second_round_in() -> None:
    """Ten study days: five in a row, four days missing, five more. b1 = 5, so the anchor
    is the fifth day (November 5); 5 + 7 = November 12 <= November 14, the last day. Ten
    days in a row would not take it (2 x 7 > 10)."""
    topics, tasks = _worked_example()
    _, t1, t2 = topics
    window = _dates(0, 1, 2, 3, 4, 9, 10, 11, 12, 13)
    result = study_rounds(topics, tasks, window, 1050)
    assert result[6:] == (
        _recall(6, t1, 2, depends_on_key=0),
        _recall(7, t2, 2, depends_on_key=1),
    )
    assert study_rounds(topics, tasks, _window(10), 1050) == result[:6]


def test_a_hole_before_the_anchor_moves_it_and_keeps_the_second_round_out() -> None:
    """The same ten study days with the hole before b1: the fifth day is November 9, and
    9 + 7 = November 16 > November 14."""
    topics, tasks = _worked_example()
    window = _dates(0, 5, 6, 7, 8, 9, 10, 11, 12, 13)
    result = study_rounds(topics, tasks, window, 1050)
    assert [(r.kind, r.round) for r in result] == [(RECALL, 1)] * 3 + [(FINAL, 0)] * 3


def test_recalls_need_five_study_days_whatever_their_dates() -> None:
    """Four study days spread over two weeks: still no recall."""
    topics, tasks = _worked_example()
    result = study_rounds(topics, tasks, _dates(0, 4, 8, 13), 1050)
    assert [r.kind for r in result] == [FINAL] * 3


def test_minutes_that_run_out_in_a_round_go_to_the_heavier_topics_first() -> None:
    """Window 14, 320 minutes: the first recalls (60) and the final reviews (240) leave
    20, one second round, the heaviest topic's."""
    topics, tasks = _worked_example()
    t1 = topics[1]
    assert study_rounds(topics, tasks, _window(14), 320)[6:] == (
        _recall(6, t1, 2, depends_on_key=0),
    )


# Test 4: the topic's learning.


def test_a_topic_without_learn_gets_a_final_review_and_no_recall() -> None:
    learned, unlearned = _topic(2, 1), _topic(4, 2)
    tasks = [_source(LEARN, learned, 1), _source(PRACTICE, unlearned, 2)]
    result = study_rounds([learned, unlearned], tasks, _window(40), 1000)
    assert [(r.topic_id, r.kind) for r in result if r.topic_id == unlearned.id] == [
        (unlearned.id, FINAL)
    ]
    assert {r.round for r in result if r.topic_id == learned.id} == {0, 1, 3}


def test_the_first_recall_depends_on_the_topics_last_learn_by_position() -> None:
    topic = _topic(3, 1)
    later = _source(LEARN, topic, 7)
    earlier = _source(LEARN, topic, 2)
    other = _source(LEARN, _topic(3, 2), 9)
    (recall, _) = study_rounds([topic], [later, earlier, other], _window(10), 1000)
    assert recall.depends_on == later.id
    assert recall.depends_on_key is None


def test_ties_in_weight_follow_the_topic_position() -> None:
    a, b, c = _topic(3, 3), _topic(3, 1), _topic(3, 2)
    result = study_rounds([a, b, c], [], _window(4), 1000)
    assert [r.topic_id for r in result] == [b.id, c.id, a.id]


def test_no_minutes_or_no_topics_give_no_rounds() -> None:
    topics, tasks = _worked_example()
    assert study_rounds(topics, tasks, _window(10), 0) == ()
    assert study_rounds(topics, tasks, _window(10), -5) == ()
    assert study_rounds([], tasks, _window(10), 1000) == ()


def test_the_module_does_not_reach_the_services_or_the_database() -> None:
    tree = ast.parse(Path(rounds_module.__file__).read_text(encoding="utf-8"))
    imported: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module is not None:
            imported.append(node.module)
    banned = ("app.services", "app.db", "sqlalchemy", "psycopg", "asyncpg")
    assert not [name for name in imported if name.startswith(banned)]


# Tests 5 and 6: properties.


@st.composite
def _boards(draw: st.DrawFn) -> tuple[list[RoundTopic], list[RoundSource]]:
    topics = [
        RoundTopic(id=uuid4(), weight=draw(st.integers(1, 5)), position=draw(st.integers(0, 9)))
        for _ in range(draw(st.integers(0, 6)))
    ]
    owners: list[RoundTopic | None] = [*topics, None]
    tasks = [
        _source(
            draw(st.sampled_from([LEARN, LEARN, PRACTICE, TaskKind.REVIEW])),
            draw(st.sampled_from(owners)),
            draw(st.integers(0, 20)),
        )
        for _ in range(draw(st.integers(0, 12)))
    ]
    # A task of a topic the exam does not list is ignored.
    if draw(st.booleans()):
        tasks.append(_source(LEARN, _topic(3, 0), 0))
    return topics, tasks


def _learned(topics: Sequence[RoundTopic], tasks: Sequence[RoundSource]) -> set[UUID]:
    listed = {topic.id for topic in topics}
    return {t.topic_id for t in tasks if t.kind is LEARN and t.topic_id in listed}


@PROPERTY_SETTINGS
@given(_boards(), st.integers(0, 100), st.integers(-20, 1500))
def test_the_rounds_keep_to_their_minutes_and_their_keys(
    board: tuple[list[RoundTopic], list[RoundSource]], window_days: int, minutes: int
) -> None:
    topics, tasks = board
    result = study_rounds(topics, tasks, _window(window_days), minutes)
    assert sum(r.minutes for r in result) <= max(minutes, 0)
    assert [r.key for r in result] == list(range(len(result)))
    by_key = {r.key: r for r in result}
    learned = _learned(topics, tasks)
    for r in result:
        if r.depends_on_key is not None:
            assert r.depends_on_key < r.key
            earlier = by_key[r.depends_on_key]
            assert (earlier.kind, earlier.topic_id) == (RECALL, r.topic_id)
            assert earlier.round < r.round
        if r.kind is RECALL:
            assert r.topic_id in learned
            assert (r.depends_on is None) != (r.depends_on_key is None)
            assert (r.depends_on is not None) == (r.round == 1)
            assert r.optional == (r.round >= 2)
            assert 2 * sum(RECALL_GAPS[: r.round]) <= window_days
            assert window_days >= 5
        else:
            assert (r.kind, r.round, r.depends_on, r.depends_on_key) == (FINAL, 0, None, None)
    pairs = [(r.topic_id, r.kind, r.round) for r in result]
    assert len(pairs) == len(set(pairs))


@PROPERTY_SETTINGS
@given(_boards(), st.integers(5, 100), st.integers(0, 400))
def test_every_learned_topic_gets_a_first_recall_when_twenty_minutes_each_fit(
    board: tuple[list[RoundTopic], list[RoundSource]], window_days: int, extra: int
) -> None:
    topics, tasks = board
    learned = _learned(topics, tasks)
    minutes = 20 * len(learned) + extra
    result = study_rounds(topics, tasks, _window(window_days), minutes)
    if topics and minutes > 0:
        assert {r.topic_id for r in result if r.kind is RECALL and r.round == 1} == learned


# round_tasks (S47 Task 16): the rounds as planner tasks, the one conversion the bank and
# the analysis service (Task 13) share.


def test_round_tasks_turn_each_round_into_a_task_with_ids_from_new_id() -> None:
    """Forty study days, one topic of weight 3 with a learn: the first recall, the final
    review and the optional second and third recalls. Each key gets new_id(key); a later recall
    depends on its earlier round's task, the first on the learn."""
    exam = Exam(id=uuid4(), exam_date=dt.date(2026, 12, 31), difficulty=3)
    topic = _topic(3, 0)
    learn = _source(LEARN, topic, 0)
    made = study_rounds([topic], [learn], _window(40), 1000)
    ids = {key: uuid4() for key in range(len(made))}
    calls: list[int] = []

    def new_id(key: int) -> UUID:
        calls.append(key)
        return ids[key]

    tasks = round_tasks(exam, [topic], made, new_id)
    assert isinstance(tasks, tuple)
    assert sorted(calls) == list(range(len(made)))
    assert [task.id for task in tasks] == [ids[new.key] for new in made]
    assert tasks == tuple(
        Task(
            id=ids[new.key],
            exam_id=exam.id,
            kind=new.kind,
            estimated_minutes=new.minutes,
            focus=new.focus,
            depends_on=new.depends_on if new.depends_on_key is None else ids[new.depends_on_key],
            topic_id=topic.id,
            topic_weight=3,
            gap_days=new.gap_days,
            optional=new.optional,
        )
        for new in made
    )
    assert [(t.kind, t.depends_on) for t in tasks] == [
        (RECALL, learn.id),
        (FINAL, None),
        (RECALL, ids[0]),
        (RECALL, ids[2]),
    ]
    assert [t.optional for t in tasks] == [False, False, True, True]
    # Deterministic: the same new_id gives the same tasks.
    assert round_tasks(exam, [topic], made, lambda key: ids[key]) == tasks
    assert round_tasks(exam, [topic], (), new_id) == ()


@pytest.mark.parametrize("weight", [0, 6, True, 2.0])
def test_a_round_topic_refuses_a_weight_outside_1_to_5(weight: object) -> None:
    with pytest.raises(ValueError, match="weight"):
        RoundTopic(id=uuid4(), weight=weight, position=0)  # type: ignore[arg-type]


@pytest.mark.parametrize("position", [True, 1.0, "0"])
def test_a_round_topic_refuses_a_position_that_is_not_an_int(position: object) -> None:
    with pytest.raises(ValueError, match="position"):
        RoundTopic(id=uuid4(), weight=3, position=position)  # type: ignore[arg-type]


@pytest.mark.parametrize("weight", [1, 5])
def test_a_round_topic_takes_a_weight_of_1_to_5(weight: int) -> None:
    assert RoundTopic(id=uuid4(), weight=weight, position=0).weight == weight
