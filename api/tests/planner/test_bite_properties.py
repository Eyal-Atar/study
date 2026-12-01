"""The invariants of split tasks (Task.bite_minutes, S44), on replanning scenarios.

Some todo tasks of each scenario get a bite. Then plan, replan and place_task keep
every rule test_replan_properties checks, and on top of them the bite rules: what
the planner places for a split task on one study day, its one bite, holds at most
B + MIN_PART_MINUTES - 1 minutes. That bite is one day item, which packing may still
cut at a window edge (busy time and kept blocks break a day into several windows),
so the rule bounds the day's minutes, not its number of blocks. The one exception
is the task's last usable day, which takes the rest of the task so that it can
finish: no later study day of its exam has a budget and holds none of its blocks.

Placing one bite again keeps one bite a day: when some other day could take the
whole bite, it does not join another block of the task on its day.
"""

import datetime as dt
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import replace
from typing import Any
from uuid import NAMESPACE_OID, UUID, uuid5
from zoneinfo import ZoneInfo

from hypothesis import example, given
from hypothesis import strategies as st

from app.domain.planner import (
    BREAK_MINUTES,
    LONG_BREAK_MINUTES,
    MIN_PART_MINUTES,
    BlockRole,
    BlockStatus,
    Commitment,
    Exam,
    ExistingBlock,
    Interval,
    PlanResult,
    Profile,
    StudyWindow,
    Task,
    TaskKind,
    TaskStatus,
    assign_days,
    block_role,
    day_fits,
    fixed_state,
    last_study_day,
    place_task,
    plan,
    replan,
    resolve_dependencies,
    start_minute,
    study_date,
    study_days,
)
from app.domain.planner.plan import _held
from app.domain.planner.split import bite_for
from tests.planner.factories import NOW, make_profile
from tests.planner.strategies import PROPERTY_SETTINGS, ReplanScenario, replan_scenarios
from tests.planner.test_properties import _core_tasks
from tests.planner.test_replan_properties import (
    _apart,
    _applied,
    _check_invariants,
    _free,
    _roles,
    _settles,
    _window_date,
)

# Bites a user gets from the split rule, and any the database accepts.
_BITES = st.one_of(st.sampled_from((30, 35, 40, 45, 60, 90)), st.integers(30, 300))


@st.composite
def _bitten(draw: st.DrawFn) -> ReplanScenario:
    """A replanning scenario where about half of the todo tasks were split. A bite
    comes from the split rule for the task's estimate, or is any valid one; some
    simulations get one too, which the planner must ignore."""
    scenario = draw(replan_scenarios())
    tasks: list[Task] = []
    for task in scenario.tasks:
        if task.status is TaskStatus.TODO and draw(st.booleans()):
            rule = bite_for(task.estimated_minutes)
            bite = draw(_BITES if rule is None else st.one_of(st.just(rule), _BITES))
            task = replace(task, bite_minutes=bite)
        tasks.append(task)
    return scenario._replace(tasks=tuple(tasks))


def _bites(tasks: Iterable[Task]) -> dict[UUID, int]:
    """Split task -> its bite; a simulation never splits."""
    return {
        task.id: task.bite_minutes
        for task in tasks
        if task.bite_minutes is not None and task.kind is not TaskKind.SIMULATION
    }


# place_task pads every live block with a long break instead of a short one.
_LONG_BREAK_EXTRA = dt.timedelta(minutes=LONG_BREAK_MINUTES - BREAK_MINUTES)

LastDay = Callable[[UUID, dt.date], bool]


def _last_day(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    stays: Sequence[ExistingBlock],
    now: dt.datetime,
    *,
    long_breaks: bool = False,
) -> LastDay:
    """Whether a day is a task's last usable one, around the blocks that stay: no
    later study day of its exam has windows, some budget left and none of its
    blocks. long_breaks pads the blocks as place_task does."""
    start = start_minute(now)
    state = fixed_state(profile, tasks, stays, start)
    busy = state.busy
    if long_breaks:
        busy = tuple(Interval(i.start - _LONG_BREAK_EXTRA, i.end + _LONG_BREAK_EXTRA) for i in busy)
    days = study_days(profile, exams, start if long_breaks else now, busy)
    last = {exam.id: last_study_day(exam, profile) for exam in exams}
    exam_of = {task.id: task.exam_id for task in tasks}
    holding: dict[UUID, set[dt.date]] = defaultdict(set)
    for block in stays:
        holding[block.task_id].add(study_date(profile, block.interval.start))

    def is_last(task_id: UUID, day: dt.date) -> bool:
        return not any(
            day < study.date <= last[exam_of[task_id]]
            and study.windows
            and profile.daily_study_minutes - state.used.get(study.date, 0) > 0
            and study.date not in holding[task_id]
            for study in days
        )

    return is_last


def _check_bite_rules(
    profile: Profile,
    bites: dict[UUID, int],
    placed: Iterable[tuple[UUID, Interval]],
    is_last: LastDay,
) -> None:
    """What a study day holds of a split task, among these blocks, is one bite:
    shorter than a bite and a part, but on the task's last usable day."""
    per_day: Counter[tuple[UUID, dt.date]] = Counter()
    for task_id, interval in placed:
        if task_id in bites:
            per_day[task_id, study_date(profile, interval.start)] += interval.minutes
    for (task_id, day), minutes in per_day.items():
        bite = bites[task_id]
        assert minutes <= bite + MIN_PART_MINUTES - 1 or is_last(task_id, day), (
            f"task {task_id} has {minutes} minutes on {day} with a bite of {bite}"
        )


def _new(result: PlanResult) -> list[tuple[UUID, Interval]]:
    return [(block.task_id, block.interval) for block in result.blocks if block.block_id is None]


def _stays(scenario: ReplanScenario, result: PlanResult) -> list[ExistingBlock]:
    """The blocks the planner worked around: the fixed ones and the kept candidates."""
    roles = _roles(scenario)
    kept = {block.block_id for block in result.blocks if block.block_id is not None}
    return [*roles.fixed, *(block for block in roles.candidates if block.id in kept)]


def _last_day_of(scenario: ReplanScenario, result: PlanResult) -> LastDay:
    """The task's last usable day, or any day of a split task the bites cannot hold."""
    profile, exams, tasks, _, now = scenario
    stays = _stays(scenario, result)
    last = _last_day(profile, exams, tasks, stays, now)
    stuck = _stuck(profile, exams, tasks, stays, now, spread=result.fallback is None)
    return lambda task_id, day: task_id in stuck or last(task_id, day)


def _settled_last_day_of(scenario: ReplanScenario, result: PlanResult) -> LastDay:
    """_last_day_of for a settled plan (S47 Task 8). A plan places some tasks in later
    rounds, around the blocks of the rounds before, as a replan of the result would: a
    split task's day may also be its last usable day, or the task one that its bites
    cannot hold, around the blocks that stay and the result's new blocks of every
    other task (what a replan of the stored result keeps of the others). The board is
    rebuilt from the result itself, task by task, and only for a day over its bite."""
    profile, exams, tasks, _, now = scenario
    first_round = _last_day_of(scenario, result)
    stays = _stays(scenario, result)
    spread = result.fallback is None
    later: dict[UUID, LastDay] = {}

    def around_the_others(task_id: UUID) -> LastDay:
        if task_id not in later:
            others = [
                ExistingBlock(
                    id=uuid5(NAMESPACE_OID, f"others:{block.task_id}:{block.interval.start}"),
                    task_id=block.task_id,
                    interval=block.interval,
                    status=BlockStatus.PLANNED,
                    pinned=False,
                )
                for block in result.blocks
                if block.block_id is None and block.task_id != task_id
            ]
            board = [*stays, *others]
            last = _last_day(profile, exams, tasks, board, now)
            stuck = _stuck(profile, exams, tasks, board, now, spread=spread)
            later[task_id] = lambda task, day: task in stuck or last(task, day)
        return later[task_id]

    return lambda task_id, day: (
        first_round(task_id, day) or around_the_others(task_id)(task_id, day)
    )


def _stuck(
    profile: Profile,
    exams: Sequence[Exam],
    tasks: Sequence[Task],
    stays: Sequence[ExistingBlock],
    now: dt.datetime,
    *,
    spread: bool = True,
) -> frozenset[UUID]:
    """The split tasks an assignment that keeps their bites leaves unscheduled, with
    the held days or without them: the planner then places them without the bite
    rather than lose them (plan._assign), so their days are not held to it. As plan()
    does, the optional layer is the input tasks' (an optional task that a covered core
    task waits for is core). The fill is the one plan() kept: with spread, or without
    it when its guard took that fill (S47 Task 8: the guard is plan()'s, and the
    result's fallback says which)."""
    start = start_minute(now)
    state = fixed_state(profile, tasks, stays, start)
    stuck: set[UUID] = set()
    for held in (_held(profile, tasks, stays), None):
        assignment = assign_days(
            profile,
            exams,
            state.tasks,
            now,
            state.busy,
            used=state.used,
            simulation_days=state.simulation_days,
            after=state.after,
            held=held,
            optional_layer=_input_layer(tasks),
            spread=spread,
        )
        stuck.update(item.task_id for item in assignment.unscheduled)
    return frozenset(stuck)


def _input_layer(tasks: Sequence[Task]) -> frozenset[UUID]:
    """The optional layer of the input tasks: optional, and no core task waits for it."""
    core = _core_tasks(tasks)
    return frozenset(task.id for task in tasks if task.optional and task.id not in core)


def _moved(scenario: ReplanScenario, result: PlanResult) -> list[tuple[UUID, Interval]]:
    """The new blocks and the kept candidates: every block the planner placed."""
    candidates = {block.id for block in _roles(scenario).candidates}
    return [
        (block.task_id, block.interval)
        for block in result.blocks
        if block.block_id is None or block.block_id in candidates
    ]


def _after_release() -> ReplanScenario:
    """S47 Task 8 review: a split task's bites after an optional block makes room. One
    window of 60 a day (06:00-07:00) and a budget of 60, study days October 25-31; each
    candidate takes a day's only room. In the stable plan the optional candidates stay,
    so October 25 is the split learn's last usable day and takes all 60 of it; the
    release frees October 30 and 31, so 60 there is two bites on a day that is no
    longer the last."""

    def task(number: int, kind: TaskKind, minutes: int, **fields: object) -> Task:
        return Task(
            id=UUID(int=number),
            exam_id=UUID(int=1),
            kind=kind,
            estimated_minutes=minutes,
            focus=1,
            **fields,  # type: ignore[arg-type]
        )

    def block(
        number: int, task_id: int, day: int, hour: int, minutes: int, **fields: object
    ) -> ExistingBlock:
        start = dt.datetime(2026, 10, day, hour, tzinfo=dt.UTC)
        return ExistingBlock(
            id=UUID(int=number),
            task_id=UUID(int=task_id),
            interval=Interval(start, start + dt.timedelta(minutes=minutes)),
            status=BlockStatus.PLANNED,
            pinned=bool(fields.get("pinned", False)),
        )

    return ReplanScenario(
        profile=Profile(
            timezone=ZoneInfo("Asia/Jerusalem"),
            wake_time=dt.time(0),
            sleep_time=dt.time(7),
            daily_study_minutes=60,
            study_windows=frozenset({StudyWindow.MORNING}),
            rest_days_before_exam=2,
            study_start_delay=dt.timedelta(hours=1),
        ),
        exams=(Exam(id=UUID(int=1), exam_date=dt.date(2026, 11, 3), difficulty=1),),
        tasks=(
            task(10, TaskKind.LEARN, 30, status=TaskStatus.DONE),
            task(11, TaskKind.SIMULATION_REVIEW, 30, optional=True),
            task(12, TaskKind.RECALL, 30),
            task(13, TaskKind.LEARN, 30, optional=True),
            task(14, TaskKind.LEARN, 90, bite_minutes=30),
            task(15, TaskKind.LEARN, 30),
            task(16, TaskKind.LEARN, 30),
        ),
        existing_blocks=(
            block(100, 16, 29, 4, 30),
            block(101, 11, 30, 4, 30),
            block(102, 13, 31, 4, 30),
            block(103, 10, 25, 22, 45, pinned=True),
        ),
        now=dt.datetime(2026, 10, 24, 12, tzinfo=dt.UTC),
    )


AFTER_RELEASE = _after_release()


def _kept_part() -> ReplanScenario:
    """S47 Task 8 review, fix round 2 (Hypothesis, task 25afadb4): one of the split
    learn's parts that the stable plan placed stayed on the release's board, held its
    day, and when the held run left something out the rerun without held days put a
    second bite next to it, on 28.10, a day that is not its last."""
    exam_ids = [UUID(int=number) for number in (1, 2, 3, 4)]
    exams = (
        Exam(id=exam_ids[0], exam_date=dt.date(2026, 11, 2), difficulty=1),
        Exam(id=exam_ids[1], exam_date=dt.date(2026, 11, 2), difficulty=5),
        Exam(id=exam_ids[2], exam_date=dt.date(2026, 10, 31), difficulty=3),
        Exam(id=exam_ids[3], exam_date=dt.date(2026, 11, 2), difficulty=1),
    )

    def task(
        number: int, exam: int, kind: TaskKind, minutes: int, focus: int, **fields: Any
    ) -> Task:
        return Task(
            id=UUID(int=number),
            exam_id=exam_ids[exam],
            kind=kind,
            estimated_minutes=minutes,
            focus=focus,
            **fields,
        )

    def at(day: int, hour: int, minute: int = 0) -> dt.datetime:
        return dt.datetime(2026, 10, day, hour, minute, tzinfo=dt.UTC)

    return ReplanScenario(
        profile=Profile(
            timezone=ZoneInfo("Asia/Kolkata"),
            wake_time=dt.time(6, 30),
            sleep_time=dt.time(21),
            daily_study_minutes=90,
            study_windows=frozenset(
                {StudyWindow.MORNING, StudyWindow.AFTERNOON, StudyWindow.EVENING}
            ),
            rest_days_before_exam=3,
            study_start_delay=dt.timedelta(hours=1),
            busy=(Interval(at(26, 10, 45), at(26, 14)), Interval(at(28, 23, 30), at(29, 3))),
        ),
        exams=exams,
        tasks=(
            task(10, 1, TaskKind.LEARN, 30, 10, optional=True),
            task(11, 1, TaskKind.LEARN, 90, 2, bite_minutes=30),
            task(12, 3, TaskKind.SIMULATION, 30, 2, bite_minutes=128, optional=True),
            task(13, 2, TaskKind.LEARN, 90, 4),
            task(14, 3, TaskKind.LEARN, 90, 6, bite_minutes=60),
            task(15, 2, TaskKind.SIMULATION_REVIEW, 45, 1, bite_minutes=128),
        ),
        existing_blocks=(
            ExistingBlock(
                id=UUID(int=100),
                task_id=UUID(int=12),
                interval=Interval(at(28, 2), at(28, 2, 30)),
                status=BlockStatus.PLANNED,
                pinned=True,
            ),
            ExistingBlock(
                id=UUID(int=101),
                task_id=UUID(int=13),
                interval=Interval(at(26, 2), at(26, 3, 30)),
                status=BlockStatus.PLANNED,
                pinned=False,
            ),
            ExistingBlock(
                id=UUID(int=102),
                task_id=UUID(int=14),
                interval=Interval(at(27, 2, 55), at(27, 3, 40)),
                status=BlockStatus.DONE,
                pinned=False,
            ),
        ),
        now=at(25, 19, 44),
    )


def _other_new_block() -> ReplanScenario:
    """S47 Task 8 review, fix round 2 (constructed, c1): study days 1-3.11, a budget of
    60. The stable plan keeps the optional candidate on 3.11, so the split learn's
    bites do not fit and it goes in without its bite (60 and 60). When the release kept
    the stable plan's new blocks, the split learn was planned again around another
    task's new block on 3.11, its bites still did not fit, and it went in without its
    bite again; around the blocks that stay (none) its bites fit: 30, 30 and the rest
    on 3.11. Judging the bites against the input's blocks instead (option C) made a
    replan of the result move the board, so this board is also an example of N4."""
    exam = Exam(id=UUID(int=1), exam_date=dt.date(2026, 11, 5), difficulty=3)

    def learn(number: int, minutes: int, **fields: Any) -> Task:
        return Task(
            id=UUID(int=number),
            exam_id=exam.id,
            kind=TaskKind.LEARN,
            estimated_minutes=minutes,
            **fields,
        )

    start = dt.datetime(2026, 11, 3, 7, tzinfo=dt.UTC)
    return ReplanScenario(
        profile=make_profile(daily_study_minutes=60),
        exams=(exam,),
        tasks=(
            learn(10, 120, bite_minutes=30),
            learn(20, 30),
            learn(21, 30),
            learn(30, 30),
            learn(40, 30, optional=True),
        ),
        existing_blocks=(
            ExistingBlock(
                id=UUID(int=400),
                task_id=UUID(int=40),
                interval=Interval(start, start + dt.timedelta(minutes=30)),
                status=BlockStatus.PLANNED,
                pinned=False,
            ),
        ),
        now=NOW,
    )


KEPT_PART = _kept_part()
OTHER_NEW_BLOCK = _other_new_block()


# S47 Task 8, fix round 4 (fail_0): round 1's bite-less rerun of the split custom
# pushes the simulation review out, and settling places it around round 1's blocks, on
# its last usable day there (200 on 11.9, a bite of 60).
RERUN_PUSHED_OUT = ReplanScenario(
    profile=Profile(
        timezone=ZoneInfo("Asia/Kolkata"),
        wake_time=dt.time(23, 30),
        sleep_time=dt.time(15, 15),
        daily_study_minutes=930,
        study_windows=frozenset({StudyWindow.MORNING}),
        rest_days_before_exam=0,
        study_start_delay=dt.timedelta(minutes=60),
        commitments=(
            Commitment(
                weekday=3,
                start=dt.time(23, 55),
                end=dt.time(11, 18),
                valid_from=dt.date(2026, 9, 1),
                valid_until=None,
            ),
            Commitment(
                weekday=5,
                start=dt.time(11, 50),
                end=dt.time(15, 50),
                valid_from=dt.date(2026, 9, 8),
                valid_until=dt.date(2026, 9, 17),
            ),
        ),
        busy=(),
    ),
    exams=(
        Exam(
            id=UUID("593acbf1-fdba-f293-c1e2-d07d1bc791f9"),
            exam_date=dt.date(2026, 9, 11),
            difficulty=5,
        ),
        Exam(
            id=UUID("f1592422-1ffb-cf35-650b-328fd42907a6"),
            exam_date=dt.date(2026, 10, 1),
            difficulty=3,
        ),
        Exam(
            id=UUID("135e7823-cb4e-141d-7d9b-e513bd528bb5"),
            exam_date=dt.date(2026, 9, 18),
            difficulty=2,
        ),
        Exam(
            id=UUID("eb68552c-dca9-dfcc-4496-79d75e002094"),
            exam_date=dt.date(2026, 9, 18),
            difficulty=3,
        ),
    ),
    tasks=(
        Task(
            id=UUID("3ca1562c-48e6-a3e9-b14c-4c7881335a9a"),
            exam_id=UUID("593acbf1-fdba-f293-c1e2-d07d1bc791f9"),
            kind=TaskKind.LEARN,
            estimated_minutes=30,
            focus=7,
            bite_minutes=90,
            gap_days=2,
        ),
        Task(
            id=UUID("b3518efc-6d9f-6646-fce6-0063d50f78bf"),
            exam_id=UUID("593acbf1-fdba-f293-c1e2-d07d1bc791f9"),
            kind=TaskKind.CUSTOM,
            estimated_minutes=600,
            focus=9,
            bite_minutes=86,
        ),
        Task(
            id=UUID("9fa6c6a6-50d8-10e3-0755-3412b5b8feb7"),
            exam_id=UUID("135e7823-cb4e-141d-7d9b-e513bd528bb5"),
            kind=TaskKind.REVIEW,
            estimated_minutes=5,
            focus=9,
            bite_minutes=40,
        ),
        Task(
            id=UUID("5b635041-e4fd-91d9-4163-60d8e8922ffa"),
            exam_id=UUID("593acbf1-fdba-f293-c1e2-d07d1bc791f9"),
            kind=TaskKind.LEARN,
            estimated_minutes=90,
            focus=7,
        ),
        Task(
            id=UUID("a2320e84-86e6-a1a7-f220-8b9e9d35f730"),
            exam_id=UUID("135e7823-cb4e-141d-7d9b-e513bd528bb5"),
            kind=TaskKind.SIMULATION_REVIEW,
            estimated_minutes=600,
            focus=9,
            bite_minutes=60,
        ),
        Task(
            id=UUID("d1bcc9ae-abfd-d560-0f17-a24703ceb119"),
            exam_id=UUID("593acbf1-fdba-f293-c1e2-d07d1bc791f9"),
            kind=TaskKind.SIMULATION_REVIEW,
            estimated_minutes=180,
            focus=2,
            bite_minutes=90,
        ),
        Task(
            id=UUID("773ac508-8ce8-9049-5553-f8c2b1c72229"),
            exam_id=UUID("f1592422-1ffb-cf35-650b-328fd42907a6"),
            kind=TaskKind.REVIEW,
            estimated_minutes=45,
            focus=1,
            bite_minutes=60,
        ),
        Task(
            id=UUID("d050fc5d-01e1-e92d-d4c0-6f5951d5c40a"),
            exam_id=UUID("eb68552c-dca9-dfcc-4496-79d75e002094"),
            kind=TaskKind.PRACTICE,
            estimated_minutes=240,
            focus=1,
        ),
    ),
    existing_blocks=(
        ExistingBlock(
            id=UUID("b1404f43-834c-575c-9701-f80ed843b210"),
            task_id=UUID("3ca1562c-48e6-a3e9-b14c-4c7881335a9a"),
            interval=Interval(
                start=dt.datetime(2026, 9, 8, 4, 10, tzinfo=dt.UTC),
                end=dt.datetime(2026, 9, 8, 4, 40, tzinfo=dt.UTC),
            ),
            status=BlockStatus.DONE,
            pinned=False,
        ),
        ExistingBlock(
            id=UUID("4326e688-4e36-5d5f-82af-0f3ac98ea4d1"),
            task_id=UUID("a2320e84-86e6-a1a7-f220-8b9e9d35f730"),
            interval=Interval(
                start=dt.datetime(2026, 9, 12, 0, 30, tzinfo=dt.UTC),
                end=dt.datetime(2026, 9, 12, 3, 0, tzinfo=dt.UTC),
            ),
            status=BlockStatus.PLANNED,
            pinned=True,
        ),
    ),
    now=dt.datetime(2026, 9, 5, 14, 32, tzinfo=dt.UTC),
)

# S47 Task 8, fix round 4 (fail_1): the optional split custom is first offered after
# the core work settled, around its blocks, where its bites do not fit up to its last
# day, so it goes in without its bite (120 on 27.10).
OPTIONAL_AFTER_CORE = ReplanScenario(
    profile=Profile(
        timezone=ZoneInfo("America/Santiago"),
        wake_time=dt.time(13, 45),
        sleep_time=dt.time(5, 15),
        daily_study_minutes=240,
        study_windows=frozenset({StudyWindow.EVENING, StudyWindow.NIGHT}),
        rest_days_before_exam=3,
        study_start_delay=dt.timedelta(minutes=360),
        commitments=(
            Commitment(
                weekday=3,
                start=dt.time(12, 55),
                end=dt.time(13, 10),
                valid_from=dt.date(2026, 10, 22),
                valid_until=None,
            ),
        ),
        busy=(),
    ),
    exams=(
        Exam(
            id=UUID("03a124de-bbb7-3c86-8762-74863c5fb94e"),
            exam_date=dt.date(2026, 11, 2),
            difficulty=2,
        ),
        Exam(
            id=UUID("92df491d-b555-9cf9-f8cf-6aea0baaea35"),
            exam_date=dt.date(2026, 10, 29),
            difficulty=1,
        ),
    ),
    tasks=(
        Task(
            id=UUID("a1d30541-350e-eadf-7994-22a5344f2241"),
            exam_id=UUID("03a124de-bbb7-3c86-8762-74863c5fb94e"),
            kind=TaskKind.SIMULATION_REVIEW,
            estimated_minutes=30,
            focus=3,
            depends_on=UUID("5eb6b319-916c-6f28-de41-05a983d8fbf9"),
        ),
        Task(
            id=UUID("60c537b8-0844-c4a8-959f-81c374040802"),
            exam_id=UUID("03a124de-bbb7-3c86-8762-74863c5fb94e"),
            kind=TaskKind.SIMULATION,
            estimated_minutes=120,
            focus=10,
            bite_minutes=90,
            gap_days=3,
            optional=True,
        ),
        Task(
            id=UUID("32196e7c-c920-e35b-dd39-6ad6b23cb62d"),
            exam_id=UUID("03a124de-bbb7-3c86-8762-74863c5fb94e"),
            kind=TaskKind.CUSTOM,
            estimated_minutes=120,
            focus=7,
            depends_on=UUID("a1d30541-350e-eadf-7994-22a5344f2241"),
            bite_minutes=30,
            optional=True,
        ),
        Task(
            id=UUID("95f74732-bb78-55cf-1c69-466c07b9349c"),
            exam_id=UUID("03a124de-bbb7-3c86-8762-74863c5fb94e"),
            kind=TaskKind.FINAL_REVIEW,
            estimated_minutes=90,
            focus=1,
            bite_minutes=40,
        ),
        Task(
            id=UUID("5eb6b319-916c-6f28-de41-05a983d8fbf9"),
            exam_id=UUID("92df491d-b555-9cf9-f8cf-6aea0baaea35"),
            kind=TaskKind.SIMULATION,
            estimated_minutes=30,
            focus=1,
        ),
        Task(
            id=UUID("7abb3848-c39e-aca0-d97d-8672e0d45c66"),
            exam_id=UUID("03a124de-bbb7-3c86-8762-74863c5fb94e"),
            kind=TaskKind.LEARN,
            estimated_minutes=90,
            focus=10,
            gap_days=3,
        ),
        Task(
            id=UUID("92b6143f-d8d4-4d56-bb1d-903b2dc583f4"),
            exam_id=UUID("92df491d-b555-9cf9-f8cf-6aea0baaea35"),
            kind=TaskKind.PRACTICE,
            estimated_minutes=60,
            focus=6,
            bite_minutes=30,
        ),
        Task(
            id=UUID("f92929c9-6867-e248-108b-dbc88e654cc9"),
            exam_id=UUID("92df491d-b555-9cf9-f8cf-6aea0baaea35"),
            kind=TaskKind.FINAL_REVIEW,
            estimated_minutes=90,
            focus=4,
            bite_minutes=35,
        ),
        Task(
            id=UUID("2f99ccee-9e6d-411c-d69c-69b91ab90e38"),
            exam_id=UUID("92df491d-b555-9cf9-f8cf-6aea0baaea35"),
            kind=TaskKind.LEARN,
            estimated_minutes=120,
            focus=6,
            bite_minutes=60,
        ),
    ),
    existing_blocks=(
        ExistingBlock(
            id=UUID("31ebabdf-a9ca-5af2-a188-f4f3960596c5"),
            task_id=UUID("7abb3848-c39e-aca0-d97d-8672e0d45c66"),
            interval=Interval(
                start=dt.datetime(2026, 10, 25, 22, 45, tzinfo=dt.UTC),
                end=dt.datetime(2026, 10, 26, 0, 15, tzinfo=dt.UTC),
            ),
            status=BlockStatus.PLANNED,
            pinned=True,
        ),
    ),
    now=dt.datetime(2026, 10, 24, 14, 23, tzinfo=dt.UTC),
)

# S47 Task 8, fix round 4 (fail_2): no release and no settling round; the optional
# simulation is core for plan() (a covered review waits for it), so the split learn is
# stuck with its bites and goes in whole (240 on 14.3). The test's _stuck used another
# layer than plan() (the one of what the blocks leave).
INPUT_LAYER = ReplanScenario(
    profile=Profile(
        timezone=ZoneInfo("Australia/Lord_Howe"),
        wake_time=dt.time(1, 30),
        sleep_time=dt.time(21, 15),
        daily_study_minutes=360,
        study_windows=frozenset(
            {StudyWindow.AFTERNOON, StudyWindow.EVENING, StudyWindow.MORNING, StudyWindow.NIGHT}
        ),
        rest_days_before_exam=2,
        study_start_delay=dt.timedelta(minutes=90),
        commitments=(),
        busy=(),
    ),
    exams=(
        Exam(
            id=UUID("13a263b7-f315-98d1-8fcd-5a22196578eb"),
            exam_date=dt.date(2027, 3, 21),
            difficulty=5,
        ),
        Exam(
            id=UUID("3671365d-a2f9-bab0-8de3-f83d15b730aa"),
            exam_date=dt.date(2027, 3, 14),
            difficulty=2,
        ),
    ),
    tasks=(
        Task(
            id=UUID("cce5b083-38c0-e7c5-53a9-95031544fa6d"),
            exam_id=UUID("13a263b7-f315-98d1-8fcd-5a22196578eb"),
            kind=TaskKind.LEARN,
            estimated_minutes=240,
            focus=4,
            depends_on=UUID("e595a04f-128f-57aa-e76b-fb79b015de62"),
            bite_minutes=35,
        ),
        Task(
            id=UUID("e595a04f-128f-57aa-e76b-fb79b015de62"),
            exam_id=UUID("13a263b7-f315-98d1-8fcd-5a22196578eb"),
            kind=TaskKind.FINAL_REVIEW,
            estimated_minutes=240,
            focus=3,
        ),
        Task(
            id=UUID("0685ee94-6172-cfae-4787-61ed7f650865"),
            exam_id=UUID("13a263b7-f315-98d1-8fcd-5a22196578eb"),
            kind=TaskKind.SIMULATION_REVIEW,
            estimated_minutes=240,
            depends_on=UUID("7c32f921-90ae-4f07-c8fc-cdd611f418d3"),
            gap_days=1,
        ),
        Task(
            id=UUID("7c32f921-90ae-4f07-c8fc-cdd611f418d3"),
            exam_id=UUID("13a263b7-f315-98d1-8fcd-5a22196578eb"),
            kind=TaskKind.SIMULATION,
            estimated_minutes=60,
            bite_minutes=45,
            optional=True,
        ),
    ),
    existing_blocks=(
        ExistingBlock(
            id=UUID("33d4af5f-dd32-5bb7-a7c7-cf2ff9f96989"),
            task_id=UUID("0685ee94-6172-cfae-4787-61ed7f650865"),
            interval=Interval(
                start=dt.datetime(2027, 3, 18, 1, 0, tzinfo=dt.UTC),
                end=dt.datetime(2027, 3, 18, 5, 0, tzinfo=dt.UTC),
            ),
            status=BlockStatus.DONE,
            pinned=True,
        ),
    ),
    now=dt.datetime(2027, 3, 12, 6, 48, tzinfo=dt.UTC),
)


@PROPERTY_SETTINGS
@given(_bitten())
@example(AFTER_RELEASE)
@example(KEPT_PART)
@example(OTHER_NEW_BLOCK)
@example(RERUN_PUSHED_OUT)
@example(OPTIONAL_AFTER_CORE)
@example(INPUT_LAYER)
def test_split_tasks_keep_their_bites_through_plan_and_replan(scenario: ReplanScenario) -> None:
    """A plan and a replan judge a split task's exceptions to the bite rule against
    the board of some round that could have placed it: the input's blocks that stay,
    or those and the result's blocks of the other tasks, which a replan of the result
    keeps (S47 Task 8: the plan settles, so it is the fixed point of such a replan).
    What this gives up: when a day is justified only around the other tasks' new
    blocks, the trade made when the plan was built (a second bite against minutes of
    another task on a later day) is not checked, only that the plan is consistent."""
    bites = _bites(scenario.tasks)
    profile = scenario.profile

    # A fresh plan removes every candidate, so all it places follows the bites.
    first = plan(*scenario)
    _check_invariants(scenario, first)
    _check_bite_rules(profile, bites, _new(first), _settled_last_day_of(scenario, first))

    # Stored and replanned: the blocks it keeps and the ones it adds follow them too.
    stored = _applied(scenario, first, "planned")
    second = replan(*stored)
    _check_invariants(stored, second)
    # The kept candidates were placed by the first plan, judged as its own check judges
    # them; the new blocks around those and the kept ones.
    before, after = _settled_last_day_of(scenario, first), _last_day_of(stored, second)
    _check_bite_rules(
        profile,
        bites,
        _moved(stored, second),
        lambda task_id, day: before(task_id, day) or after(task_id, day),
    )

    # Replanning the scenario itself may keep candidates from before the split;
    # what it adds follows the bites.
    third = replan(*scenario)
    _check_invariants(scenario, third)
    _check_bite_rules(profile, bites, _new(third), _settled_last_day_of(scenario, third))


@PROPERTY_SETTINGS
@given(_bitten())
@example(AFTER_RELEASE)
@example(KEPT_PART)
@example(OTHER_NEW_BLOCK)
@example(RERUN_PUSHED_OUT)
@example(OPTIONAL_AFTER_CORE)
@example(INPUT_LAYER)
def test_a_replan_with_split_and_optional_tasks_changes_nothing(scenario: ReplanScenario) -> None:
    """N4 with split tasks and optional tasks together (S47 Task 8 review): the optional
    release must check the board with the chosen plan exactly as the next replan does
    (chapter 5, section 8b), which a filter on the chosen plan's new blocks once broke.
    Measured here: plan, replan, replan;
    each replan of the stored result adds no block, removes none and gives the same
    report, reason codes included."""
    first = plan(*scenario)
    _settles(scenario, first, "planned")
    stored = _applied(scenario, first, "planned")
    second = replan(*stored)
    _settles(stored, second, "replanned")
    _settles(scenario, replan(*scenario), "replanned")


@PROPERTY_SETTINGS
@given(_bitten(), st.data())
def test_placing_a_split_task_touches_nothing_else(
    scenario: ReplanScenario, data: st.DataObject
) -> None:
    tasks = scenario.tasks
    bites = _bites(tasks)
    split = [task for task in tasks if task.id in bites and task.status is TaskStatus.TODO]
    if not split:
        return
    task = data.draw(st.sampled_from(split))
    roles = _roles(scenario)
    # As the split does: every planned block of the task that has not started yet.
    release = [
        block
        for block in [*roles.fixed, *roles.candidates]
        if block.task_id == task.id
        and block.status is BlockStatus.PLANNED
        and block.interval.start >= roles.start
    ]
    _check_placement(scenario, task, release)


@PROPERTY_SETTINGS
@given(_bitten(), st.data())
def test_placing_one_bite_again_keeps_one_bite_a_day(
    scenario: ReplanScenario, data: st.DataObject
) -> None:
    # A board that follows the bites, as after the split.
    board = _applied(scenario, plan(*scenario), "planned")
    profile, exams, tasks, _, _ = board
    bites = _bites(tasks)
    roles = _roles(board)
    live = [*roles.fixed, *roles.candidates]
    # As a defer or the morning review does: one live planned block of a split task
    # that has other live blocks.
    choices = [
        block
        for block in live
        if block.task_id in bites
        and block.status is BlockStatus.PLANNED
        and sum(other.task_id == block.task_id for other in live) >= 2
    ]
    if not choices:
        return
    released = data.draw(st.sampled_from(choices))
    task = next(t for t in tasks if t.id == released.task_id)
    result = _check_placement(board, task, [released])

    # Some other day could take the whole bite when its windows hold it (the
    # capacity rule), it has a budget for it, and no block of the task.
    # Dependencies decide days of their own, so a task in one is left out.
    if task.depends_on is not None or any(t.depends_on == task.id for t in tasks):
        return
    staying = [block for block in live if block.id != released.id]
    left = fixed_state(profile, [task], staying, roles.start).tasks
    if not left or left[0].estimated_minutes >= bites[task.id] + MIN_PART_MINUTES:
        return
    remainder = left[0].estimated_minutes
    state = fixed_state(profile, tasks, staying, roles.start)
    busy = tuple(
        Interval(i.start - _LONG_BREAK_EXTRA, i.end + _LONG_BREAK_EXTRA) for i in state.busy
    )
    exam = next(e for e in exams if e.id == task.exam_id)
    own_days = {study_date(profile, b.interval.start) for b in staying if b.task_id == task.id}
    free = [
        day.date
        for day in study_days(profile, exams, roles.start, busy)
        if day.date <= last_study_day(exam, profile)
        and day.date not in own_days
        and profile.daily_study_minutes - state.used.get(day.date, 0) >= remainder
        and day_fits([window.minutes for window in day.windows], [remainder])
    ]
    if not free:
        return
    assert result.unscheduled == ()
    new_days = [study_date(profile, b.interval.start) for b in result.blocks if b.block_id is None]
    assert new_days, "a released bite comes back"
    assert not own_days.intersection(new_days), (
        f"a bite of {task.id} joined another on {sorted(own_days.intersection(new_days))}"
        f" though {free} could take it"
    )


def _check_placement(
    scenario: ReplanScenario, task: Task, release: Sequence[ExistingBlock]
) -> PlanResult:
    """Place the task again with these blocks released, and check what comes back."""
    profile, exams, tasks, existing, now = scenario
    bites = _bites(tasks)
    roles = _roles(scenario)
    start = roles.start
    live = [*roles.fixed, *roles.candidates]
    released = {block.id for block in release}
    result = place_task(
        profile, exams, tasks, existing, task.id, now, release=[block.id for block in release]
    )

    if result.unscheduled:
        assert result.blocks == ()
        assert result.removed == ()
        assert [item.task_id for item in result.unscheduled] == [task.id]
        return result

    assert set(result.removed) == released
    assert len(result.removed) == len(released)
    assert all(block.task_id == task.id for block in result.blocks)
    staying = [block for block in live if block.id not in released]
    placed = {block.block_id: block for block in result.blocks if block.block_id is not None}
    # The task's live blocks that were not released come back in place; no other
    # block is in the result, so none moves.
    for stays in staying:
        if stays.task_id == task.id:
            assert placed[stays.id].interval == stays.interval
    assert placed.keys() == {block.id for block in staying if block.task_id == task.id}

    new = [block for block in result.blocks if block.block_id is None]
    # Every minute of the task is planned.
    minutes = sum(block.interval.minutes for block in result.blocks)
    assert minutes >= task.estimated_minutes
    if not new:
        return result
    last = _last_day(profile, exams, tasks, staying, now, long_breaks=True)
    # When the bites cannot hold the task, place_task places it without its bite rather
    # than fail (review of S44): then the result is exactly that placement.
    plain = [replace(t, bite_minutes=None) if t.id == task.id else t for t in tasks]
    whole = place_task(
        profile, exams, plain, existing, task.id, now, release=[block.id for block in release]
    )
    fell_back = not whole.unscheduled and whole.blocks == result.blocks

    def is_last(task_id: UUID, day: dt.date) -> bool:
        return (fell_back and task_id == task.id) or last(task_id, day)

    _check_bite_rules(profile, bites, [(block.task_id, block.interval) for block in new], is_last)

    # In one window of what the staying blocks leave, a break from each, free of busy
    # time, and within the budget of each day it uses.
    state = fixed_state(profile, tasks, staying, start)
    days = study_days(profile, exams, now, state.busy)
    standing = [block.interval for block in staying if block.interval.end > start]
    for block in new:
        assert _window_date(block.interval, days) == study_date(profile, block.interval.start)
        assert all(_apart(block.interval, other) for other in standing)
        assert _free(profile, block.interval)
    day_minutes: Counter[dt.date] = Counter()
    for interval in [*(b.interval for b in staying), *(b.interval for b in new)]:
        day_minutes[study_date(profile, interval.start)] += interval.minutes
    for block in new:
        assert day_minutes[study_date(profile, block.interval.start)] <= (
            profile.daily_study_minutes
        )
    # Dependencies: the new bites come after the prerequisite's live blocks and
    # before the first live block of a task that waits for this one.
    by_task: dict[UUID, list[Interval]] = defaultdict(list)
    for stays in staying:
        if block_role(stays, start) is not BlockRole.HISTORY:
            by_task[stays.task_id].append(stays.interval)
    first_new = min(block.interval.start for block in new)
    last_new = max(block.interval.end for block in new)
    prerequisites = resolve_dependencies(tasks).prerequisite
    prerequisite = prerequisites.get(task.id)
    if prerequisite is not None:
        assert all(interval.end <= first_new for interval in by_task.get(prerequisite, []))
    for other_id, waited in prerequisites.items():
        if waited == task.id:
            assert all(last_new <= interval.start for interval in by_task.get(other_id, []))
    return result
