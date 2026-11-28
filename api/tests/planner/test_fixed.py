from dataclasses import replace
from datetime import UTC, date, datetime
from uuid import uuid4

import pytest

from app.domain.planner import (
    BlockRole,
    BlockStatus,
    ExistingBlock,
    Interval,
    TaskKind,
    TaskStatus,
    block_role,
    fixed_state,
)
from tests.planner.factories import make_block, make_exam, make_profile, make_task

# make_profile(): one window, 07:00Z-15:00Z, and a budget of 240.


def Z(y: int, mo: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, mo, d, h, mi, tzinfo=UTC)


def nov(day: int) -> date:
    return date(2026, 11, day)


START = Z(2026, 11, 1, 9)


@pytest.mark.parametrize(
    ("status", "pinned", "start", "end", "role"),
    [
        pytest.param(BlockStatus.DONE, False, 7, 8, BlockRole.FIXED, id="done-past"),
        pytest.param(BlockStatus.DONE, False, 10, 11, BlockRole.FIXED, id="done-future"),
        pytest.param(BlockStatus.PLANNED, True, 10, 11, BlockRole.FIXED, id="pinned-future"),
        pytest.param(BlockStatus.PLANNED, True, 8, 10, BlockRole.FIXED, id="pinned-in-progress"),
        pytest.param(BlockStatus.PLANNED, False, 8, 10, BlockRole.FIXED, id="in-progress"),
        pytest.param(BlockStatus.PLANNED, False, 10, 11, BlockRole.CANDIDATE, id="future"),
        pytest.param(BlockStatus.PLANNED, False, 9, 10, BlockRole.CANDIDATE, id="starts-at-start"),
        pytest.param(BlockStatus.PLANNED, False, 7, 8, BlockRole.HISTORY, id="planned-past"),
        pytest.param(BlockStatus.PLANNED, True, 8, 9, BlockRole.HISTORY, id="pinned-ends-at-start"),
        pytest.param(BlockStatus.PLANNED, False, 8, 9, BlockRole.HISTORY, id="ends-at-start"),
        pytest.param(BlockStatus.MISSED, True, 10, 11, BlockRole.HISTORY, id="pinned-missed"),
        pytest.param(BlockStatus.MISSED, False, 10, 11, BlockRole.HISTORY, id="missed"),
        pytest.param(BlockStatus.SKIPPED, False, 10, 11, BlockRole.HISTORY, id="skipped"),
    ],
)
def test_block_role(
    status: BlockStatus, pinned: bool, start: int, end: int, role: BlockRole
) -> None:
    task = make_task(make_exam(nov(5)), 60)
    block = make_block(
        task, Z(2026, 11, 1, start), Z(2026, 11, 1, end), status=status, pinned=pinned
    )
    assert block_role(block, START) is role


def test_fixed_state() -> None:
    profile = make_profile()
    exam = make_exam(nov(10))
    a = make_task(exam, 120)  # 60 minutes fixed: 60 left
    b = make_task(exam, 60)  # 60 minutes fixed: covered, so it leaves the list
    c = make_task(exam, 60, depends_on=a.id)  # waits until after November 2
    d = make_task(exam, 60, depends_on=b.id)  # waits until after November 3
    simulation = make_task(exam, 180, TaskKind.SIMULATION)  # any fixed block covers it
    done = make_task(exam, 60, status=TaskStatus.DONE)  # not todo: as it is
    e = make_task(exam, 60, depends_on=done.id)  # its prerequisite is not todo
    f = make_task(exam, 60)  # no fixed blocks: as it is
    deleted = uuid4()
    blocks = [
        # Before start: counts in the day and shortens a, but is not busy.
        make_block(a, Z(2026, 11, 1, 7), Z(2026, 11, 1, 7, 30), status=BlockStatus.DONE),
        make_block(a, Z(2026, 11, 2, 7), Z(2026, 11, 2, 7, 30), pinned=True),
        make_block(b, Z(2026, 11, 3, 7), Z(2026, 11, 3, 8), pinned=True),
        make_block(simulation, Z(2026, 11, 2, 10), Z(2026, 11, 2, 11), pinned=True),
        make_block(done, Z(2026, 11, 1, 10), Z(2026, 11, 1, 11), status=BlockStatus.DONE),
        # Of a deleted task: it counts in the day only.
        ExistingBlock(
            id=uuid4(),
            task_id=deleted,
            interval=Interval(Z(2026, 11, 1, 6), Z(2026, 11, 1, 6, 30)),
            status=BlockStatus.DONE,
            pinned=False,
        ),
    ]
    tasks = [a, b, c, d, simulation, done, e, f]
    state = fixed_state(profile, tasks, blocks, START)

    assert state.busy == (
        Interval(Z(2026, 11, 2, 6, 50), Z(2026, 11, 2, 7, 40)),
        Interval(Z(2026, 11, 3, 6, 50), Z(2026, 11, 3, 8, 10)),
        Interval(Z(2026, 11, 2, 9, 50), Z(2026, 11, 2, 11, 10)),
        Interval(Z(2026, 11, 1, 9, 50), Z(2026, 11, 1, 11, 10)),
    )
    # 06:00Z is 08:00 in Israel, the wake time, so it is November 1 too.
    assert dict(state.used) == {nov(1): 30 + 60 + 30, nov(2): 30 + 60, nov(3): 60}
    assert list(state.used) == [nov(1), nov(2), nov(3)]
    assert state.simulation_days == frozenset({nov(2)})
    assert state.tasks == (
        replace(a, estimated_minutes=60),
        c,
        d,
        done,
        e,
        f,
    )
    assert dict(state.after) == {c.id: nov(2), d.id: nov(3)}


@pytest.mark.parametrize(
    ("p_kind", "t_kind", "after"),
    [
        pytest.param(TaskKind.SIMULATION, TaskKind.REVIEW, True, id="simulation-prerequisite"),
        pytest.param(TaskKind.LEARN, TaskKind.SIMULATION, True, id="simulation-dependent"),
        pytest.param(TaskKind.LEARN, TaskKind.REVIEW, False, id="plain-pair"),
    ],
)
def test_a_simulation_pair_counts_the_prerequisites_past_blocks(
    p_kind: TaskKind, t_kind: TaskKind, after: bool
) -> None:
    profile = make_profile()
    exam = make_exam(nov(5))
    p = make_task(exam, 60, p_kind)
    t = make_task(exam, 60, t_kind, depends_on=p.id)
    done = make_block(p, Z(2026, 11, 1, 6), Z(2026, 11, 1, 7), status=BlockStatus.DONE)
    state = fixed_state(profile, [p, t], [done], START)
    assert state.tasks == (t,)
    assert dict(state.after) == ({t.id: nov(1)} if after else {})
    assert state.busy == ()


@pytest.mark.parametrize(
    ("status", "block_day", "block_hours", "gap", "after"),
    [
        # A done block that ended before the start counts too.
        pytest.param(TaskStatus.TODO, 1, (6, 7), 2, nov(2), id="todo-past-block"),
        pytest.param(TaskStatus.TODO, 2, (7, 8), 2, nov(3), id="todo-later-block"),
        pytest.param(TaskStatus.TODO, 2, (7, 8), 3, nov(4), id="todo-gap-3"),
        pytest.param(TaskStatus.DONE, 1, (6, 7), 2, nov(2), id="done"),
        pytest.param(TaskStatus.DONE, 2, (7, 8), 2, nov(3), id="done-later-block"),
        pytest.param(TaskStatus.SKIPPED, 1, (6, 7), 2, None, id="skipped"),
        pytest.param(TaskStatus.DONE, None, (6, 7), 2, None, id="done-no-blocks"),
        pytest.param(TaskStatus.TODO, None, (6, 7), 2, None, id="todo-no-blocks"),
        # Without a gap nothing changes: a plain pair counts only blocks that end
        # after the start, and a done prerequisite holds nothing back.
        pytest.param(TaskStatus.TODO, 1, (6, 7), 0, None, id="todo-past-block-no-gap"),
        pytest.param(TaskStatus.TODO, 2, (7, 8), 0, nov(2), id="todo-later-block-no-gap"),
        pytest.param(TaskStatus.DONE, 1, (6, 7), 0, None, id="done-no-gap"),
    ],
)
def test_a_gap_counts_calendar_days_from_the_prerequisites_last_fixed_block(
    status: TaskStatus,
    block_day: int | None,
    block_hours: tuple[int, int],
    gap: int,
    after: date | None,
) -> None:
    profile = make_profile()
    exam = make_exam(nov(10))
    p = make_task(exam, 120, status=status)  # 60 minutes left when todo
    t = make_task(exam, 20, TaskKind.RECALL, depends_on=p.id, gap_days=gap)
    start, end = block_hours
    blocks = (
        []
        if block_day is None
        else [
            make_block(
                p,
                Z(2026, 11, block_day, start),
                Z(2026, 11, block_day, end),
                status=BlockStatus.DONE,
            )
        ]
    )
    state = fixed_state(profile, [p, t], blocks, START)
    assert dict(state.after) == ({} if after is None else {t.id: after})
