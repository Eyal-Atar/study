"""The study rounds the code adds to an exam (S47): a final review for each topic and
spaced recall rounds after each topic's learning. Pure.

Claude's analysis gets `analysis_budget` of the exam's budget; the rounds come out of the
rest (ROUNDS_SHARE_PERCENT, and what the analysis left unused). They are offered in
ROUND_ORDER, and inside each step the topics go by weight, heaviest first (ties: topic
position). An item goes in only while its minutes still fit in what is left; one that
does not is skipped and the next is tried. What does not fit is not made.

1. recall_1: for each topic with a learn task, a recall of RECALL_MINUTES that waits
   RECALL_GAPS[0] calendar days after the topic's last learn (by position).
2. final_review: for each topic, FINAL_BASE_MINUTES + FINAL_MINUTES_PER_WEIGHT * weight,
   with no dependency (the planner places it at the end of the window).
3. recall_2: optional, for a topic of weight SECOND_RECALL_MIN_WEIGHT and up that got a
   first (optional since the manager's ruling of 2.12, S47 Task 19: most core recalls
   reported dependency_too_late in the bank were second rounds).
4. recall_3, recall_4: optional, for each topic with a round before, after its last one.

The window is the dates of the exam's study days as the planner counts them
(`exam_study_dates`). Recall rounds come only in a window of MIN_RECALL_WINDOW_DAYS study
days or more, and round k only when its spacing fits after the learning phase: the last
day of learning, window[b1 - 1] with b1 from phase_bounds(len(window)), plus
sum(RECALL_GAPS[:k]) calendar days is at most the window's last day (decision 6 of the
S47 plan). On study days in a row this is 2 * sum(RECALL_GAPS[:k]) <= len(window), the
rule of Task 9; with holes in the calendar, the dates decide (Task 19).

A first recall for every learned topic comes before the final reviews (decision 2), so
that each topic is met twice even when the minutes are few. ROUND_ORDER is the switch:
the order of the design document is ("final_review", "recall_1", ...).

A round carries no title: the caller names it after its topic, which is user content,
and the interface shows its kind. `round_tasks` turns the rounds into planner tasks, the
one conversion the case bank and the analysis service share.
"""

import datetime as dt
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Final
from uuid import UUID

from app.domain.planner import Exam, Task, TaskKind, phase_bounds

ROUNDS_SHARE_PERCENT: Final = 20
ROUND_ORDER: Final = ("recall_1", "final_review", "recall_2", "recall_3", "recall_4")
# The calendar days each recall round waits after the round before (the first: after
# the topic's learning).
RECALL_GAPS: Final = (2, 5, 12, 25)

RECALL_MINUTES: Final = 20
RECALL_FOCUS: Final = 6
FINAL_BASE_MINUTES: Final = 30
FINAL_MINUTES_PER_WEIGHT: Final = 15
FINAL_FOCUS: Final = 5
MIN_RECALL_WINDOW_DAYS: Final = 5
SECOND_RECALL_MIN_WEIGHT: Final = 3
FIRST_OPTIONAL_ROUND: Final = 2

# The round number of each step of ROUND_ORDER: 0 is the final review.
_STEPS: Final = {
    "final_review": 0,
    "recall_1": 1,
    "recall_2": 2,
    "recall_3": 3,
    "recall_4": 4,
}


def analysis_budget(budget: int) -> int:
    """What the analysis gets of an exam's budget: budget - budget * 20 // 100."""
    return budget - budget * ROUNDS_SHARE_PERCENT // 100


@dataclass(frozen=True, slots=True, kw_only=True)
class RoundTopic:
    """A topic of the exam; weight 1-5."""

    id: UUID
    weight: int
    position: int

    def __post_init__(self) -> None:
        # bool is an int in Python, but True is not a weight or a position.
        if type(self.weight) is not int or not 1 <= self.weight <= 5:
            raise ValueError(f"weight must be an int 1-5, not {self.weight!r}")
        if type(self.position) is not int:
            raise ValueError(f"position must be an int, not {self.position!r}")


@dataclass(frozen=True, slots=True, kw_only=True)
class RoundSource:
    """A task of the exam (the analysis's), which the first recall of its topic may
    follow."""

    id: UUID
    kind: TaskKind
    topic_id: UUID | None
    position: int


@dataclass(frozen=True, slots=True, kw_only=True)
class NewRound:
    """A round to create. key is its index in the result; a recall depends either on an
    existing task (depends_on, the topic's last learn) or on an earlier round of the
    result (depends_on_key)."""

    key: int
    kind: TaskKind  # FINAL_REVIEW or RECALL
    minutes: int
    focus: int
    topic_id: UUID
    depends_on: UUID | None
    depends_on_key: int | None
    gap_days: int
    optional: bool
    round: int  # 0 for a final review, 1-4 for a recall


def _last_learns(tasks: Sequence[RoundSource]) -> dict[UUID, UUID]:
    """Topic -> its learn task of the highest position (on a tie, the later one)."""
    last: dict[UUID, RoundSource] = {}
    for task in tasks:
        if task.kind is not TaskKind.LEARN or task.topic_id is None:
            continue
        current = last.get(task.topic_id)
        if current is None or task.position >= current.position:
            last[task.topic_id] = task
    return {topic_id: task.id for topic_id, task in last.items()}


def _recall_fits(number: int, window: Sequence[dt.date]) -> bool:
    if len(window) < MIN_RECALL_WINDOW_DAYS:
        return False
    b1, _ = phase_bounds(len(window))
    spacing = dt.timedelta(days=sum(RECALL_GAPS[:number]))
    return window[b1 - 1] + spacing <= window[-1]


def study_rounds(
    topics: Sequence[RoundTopic],
    tasks: Sequence[RoundSource],
    window: Sequence[dt.date],
    minutes: int,
) -> tuple[NewRound, ...]:
    """The rounds of one exam within `minutes` (see the module docstring).

    `tasks` are the exam's tasks; a learn of a topic not in `topics` is ignored.
    `window` is the dates of the exam's study days, in order (`exam_study_dates`).
    """
    if minutes <= 0 or not topics:
        return ()
    ranked = sorted(topics, key=lambda topic: (-topic.weight, topic.position))
    last_learn = _last_learns(tasks)
    rounds: list[NewRound] = []
    chain: dict[UUID, int] = {}  # topic -> the key of its last recall
    left = minutes

    def offer(topic: RoundTopic, number: int) -> None:
        nonlocal left
        if number == 0:
            cost = FINAL_BASE_MINUTES + FINAL_MINUTES_PER_WEIGHT * topic.weight
        else:
            cost = RECALL_MINUTES
        if cost > left:
            return
        left -= cost
        key = len(rounds)
        if number == 0:
            rounds.append(
                NewRound(
                    key=key,
                    kind=TaskKind.FINAL_REVIEW,
                    minutes=cost,
                    focus=FINAL_FOCUS,
                    topic_id=topic.id,
                    depends_on=None,
                    depends_on_key=None,
                    gap_days=0,
                    optional=False,
                    round=0,
                )
            )
            return
        rounds.append(
            NewRound(
                key=key,
                kind=TaskKind.RECALL,
                minutes=cost,
                focus=RECALL_FOCUS,
                topic_id=topic.id,
                depends_on=last_learn[topic.id] if number == 1 else None,
                depends_on_key=None if number == 1 else chain[topic.id],
                gap_days=RECALL_GAPS[number - 1],
                optional=number >= FIRST_OPTIONAL_ROUND,
                round=number,
            )
        )
        chain[topic.id] = key

    for step in ROUND_ORDER:
        number = _STEPS[step]
        if number > 0 and not _recall_fits(number, window):
            continue
        for topic in ranked:
            if number == 1 and topic.id not in last_learn:
                continue
            if number >= 2 and topic.id not in chain:
                continue
            if number == 2 and topic.weight < SECOND_RECALL_MIN_WEIGHT:
                continue
            offer(topic, number)
    return tuple(rounds)


def round_tasks(
    exam: Exam,
    topics: Sequence[RoundTopic],
    rounds: Sequence[NewRound],
    new_id: Callable[[int], UUID],
) -> tuple[Task, ...]:
    """The rounds of one exam as planner tasks, in their order. Pure.

    Each round's task id is new_id(round.key), so the ids are as deterministic as new_id;
    a depends_on_key becomes that round's id, and the task carries its topic's weight
    (every round's topic is one of `topics`).
    """
    weight = {topic.id: topic.weight for topic in topics}
    ids = {new.key: new_id(new.key) for new in rounds}
    return tuple(
        Task(
            id=ids[new.key],
            exam_id=exam.id,
            kind=new.kind,
            estimated_minutes=new.minutes,
            focus=new.focus,
            depends_on=new.depends_on if new.depends_on_key is None else ids[new.depends_on_key],
            topic_id=new.topic_id,
            topic_weight=weight[new.topic_id],
            gap_days=new.gap_days,
            optional=new.optional,
        )
        for new in rounds
    )
