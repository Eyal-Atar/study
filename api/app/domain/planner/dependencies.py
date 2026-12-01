"""Which task waits for which, once finished, skipped and deleted tasks are gone."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from types import MappingProxyType
from uuid import UUID

from app.domain.planner.model import Task, TaskKind, TaskStatus


@dataclass(frozen=True, slots=True)
class Dependencies:
    # A todo task -> the todo task it waits for. A task depends on at most one other.
    prerequisite: Mapping[UUID, UUID]
    # The todo tasks on a dependency cycle; a task that only leads into a cycle is not.
    in_cycle: frozenset[UUID]


def resolve_dependencies(tasks: Sequence[Task]) -> Dependencies:
    """The dependencies that still hold: between two todo tasks of the input.

    A dependency on a task that is done, skipped or missing from the input
    (deleted) does not hold the dependent back, so it is dropped.
    """
    todo = {task.id for task in tasks if task.status is TaskStatus.TODO}
    prerequisite = {
        task.id: task.depends_on
        for task in tasks
        if task.status is TaskStatus.TODO
        and task.depends_on is not None
        and task.depends_on in todo
    }
    return Dependencies(
        prerequisite=MappingProxyType(prerequisite),
        in_cycle=_cycle_members(prerequisite),
    )


def wait_days(task: Task, prerequisite: Task) -> int:
    """The calendar days the task waits after its prerequisite's last day: its own
    gap_days, and at least one when either of the two is a simulation.

    0 lets the task go on the prerequisite's last day, after it. Calendar days, not
    study days: what counts for memory is the time that passed. A simulation pair
    never shares a day: packing puts a simulation at the start of the smallest
    window that holds it, which may come after every window its dependent could use
    that day, and a simulation goes first in its day, before a prerequisite that
    finishes that day. This is the one place the rule lives.
    """
    simulation = TaskKind.SIMULATION in (task.kind, prerequisite.kind)
    return max(task.gap_days, 1 if simulation else 0)


def optional_layer(tasks: Sequence[Task]) -> frozenset[UUID]:
    """The todo tasks of the optional layer: the optional ones that no core task waits
    for, directly or through other tasks. The one definition of "optional" (S47).

    An optional task that a core task waits for is core in everything: it goes with
    the core work, its block is not released, and it is a shortfall when it does not
    fit. Everything else that says "optional" or "core minutes" reads this layer, not
    Task.optional.
    """
    dependencies = resolve_dependencies(tasks)
    needed: set[UUID] = set()
    for task in tasks:
        if task.status is not TaskStatus.TODO or task.optional:
            continue
        node = dependencies.prerequisite.get(task.id)
        while node is not None and node not in needed:
            needed.add(node)
            node = dependencies.prerequisite.get(node)
    return frozenset(
        task.id
        for task in tasks
        if task.status is TaskStatus.TODO and task.optional and task.id not in needed
    )


# The highest round a recall's why speaks of (BlockWhy.round).
MAX_RECALL_ROUND = 4


def recall_rounds(tasks: Sequence[Task]) -> dict[UUID, int]:
    """Recall task -> its round, for the why of its blocks (S47 Task 10): 1 and one more
    for each recall in a row up its chain of prerequisites, of any status, up to
    MAX_RECALL_ROUND. Read from every input task, so a round whose earlier rounds are
    done or covered by their blocks is still counted right."""
    by_id = {task.id: task for task in tasks}
    rounds: dict[UUID, int] = {}
    for task in tasks:
        if task.kind is not TaskKind.RECALL:
            continue
        count = 1
        seen = {task.id}
        node = by_id.get(task.depends_on) if task.depends_on is not None else None
        while (
            count < MAX_RECALL_ROUND
            and node is not None
            and node.kind is TaskKind.RECALL
            and node.id not in seen
        ):
            count += 1
            seen.add(node.id)
            node = by_id.get(node.depends_on) if node.depends_on is not None else None
        rounds[task.id] = count
    return rounds


def _cycle_members(prerequisite: Mapping[UUID, UUID]) -> frozenset[UUID]:
    """Each task has at most one prerequisite, so following them from any task
    either ends or runs into a cycle; every task is walked once."""
    members: set[UUID] = set()
    visited: set[UUID] = set()
    for start in prerequisite:
        path: dict[UUID, int] = {}  # task -> its position on the current walk
        node: UUID | None = start
        while node is not None and node not in visited and node not in path:
            path[node] = len(path)
            node = prerequisite.get(node)
        if node is not None and node in path:
            members.update(task for task, position in path.items() if position >= path[node])
        visited.update(path)
    return frozenset(members)
