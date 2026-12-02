"""Running the exams' analyses side by side, and reporting their combined progress.

Kept apart from plan_jobs so it can be tested without a database or Claude: plan_jobs
imports from here (never the other way round, which would be a circular import).

`run_limited` runs at most `limit` items at once in worker threads, keeps the results in
the order of the items, and starts nothing new once an item asked to stop or raised. The
calling thread waits in short steps and calls `tick` after each one (the job's keepalive
runs there, since the job's own connection belongs to that thread).
"""

import logging
import threading
from collections.abc import Callable, Sequence
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait
from dataclasses import dataclass
from typing import Final

from app.jobs.worker import JobLost

# The overall progress: reading 2, the exams share 5..85, planning 88; finish sets 100.
EXAMS_START: Final = 5
EXAMS_SPAN: Final = 80

# The stages analyze_exam reports, in the order it reaches them.
STAGE_ORDER: Final = ("reading_materials", "analyzing", "validating", "saving")
_SAVING: Final = STAGE_ORDER.index("saving")

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Outcome[T]:
    """What one item produced; `stop` asks the runner to start no further items."""

    value: T
    stop: bool = False


class NotStarted:
    """The result of an item that was never started (after a stop or a failure)."""

    def __repr__(self) -> str:
        return "NotStarted()"


def run_limited[I, T](
    items: Sequence[I],
    fn: Callable[[int, I], Outcome[T]],
    *,
    limit: int,
    tick: Callable[[], None] | None = None,
    tick_seconds: float = 0.5,
) -> list[Outcome[T] | NotStarted]:
    """Run `fn(index, item)` for every item, at most `limit` at once, in worker threads.

    An item is started only while there is room and no item has stopped or raised; the
    ones not started come back as `NotStarted`. `tick` runs in the calling thread after
    every wait (at most `tick_seconds` long) and once more after everything finished.

    An exception (any BaseException) from an item or from `tick` is kept; the items still
    running are waited for, and then the first JobLost is raised, or else the first
    exception. The final tick is skipped once there is an exception to raise.
    """
    if limit < 1:
        raise ValueError(f"limit must be at least 1, not {limit}")
    results: list[Outcome[T] | NotStarted] = [NotStarted() for _ in items]
    errors: list[BaseException] = []
    stopped = False
    running: dict[Future[Outcome[T]], int] = {}
    next_index = 0

    def call_tick() -> None:
        if tick is None:
            return
        try:
            tick()
        except BaseException as error:  # JobLost is a BaseException; kept, raised at the end
            errors.append(error)

    with ThreadPoolExecutor(max_workers=limit, thread_name_prefix="analysis") as pool:
        while True:
            while not stopped and not errors and next_index < len(items) and len(running) < limit:
                future = pool.submit(fn, next_index, items[next_index])
                running[future] = next_index
                next_index += 1
            if not running:
                break
            finished, _ = wait(running, timeout=tick_seconds, return_when=FIRST_COMPLETED)
            for future in finished:
                index = running.pop(future)
                error = future.exception()
                if error is not None:
                    errors.append(error)
                    continue
                outcome = future.result()
                results[index] = outcome
                if outcome.stop:
                    stopped = True
            call_tick()
    if not errors:
        call_tick()
    if errors:
        first = next((error for error in errors if isinstance(error, JobLost)), errors[0])
        others = [error for error in errors if error is not first]
        if others:
            # Class names only: a message can quote row data or material text.
            logger.warning(
                "run_limited: %d more exceptions not raised: %s",
                len(others),
                ", ".join(type(error).__name__ for error in others),
            )
        raise first
    return results


class ExamsProgress:
    """The exams' combined progress while they are analyzed side by side.

    Each exam reports its own (stage, 0..100) through `for_exam(index)`, the same callback
    analyze_exam takes. The overall percent is EXAMS_START + EXAMS_SPAN * the exams'
    mean / 100, rounded down; an exam marked `done` counts as 100. The stage is the
    earliest one among the exams not done, an exam not started yet (no report) counting as
    reading_materials: with more exams than run at once, the stage moves on only once the
    last one started. Neither ever goes back, and `report` is called only when one of them
    changed, or when an exam enters saving: that report is the claim's last check before
    the exam's save (JobLost there leaves the save unwritten). Thread-safe.
    """

    def __init__(self, report: Callable[[str, int], None], *, count: int) -> None:
        if count < 1:
            raise ValueError(f"count must be at least 1, not {count}")
        self._report = report
        self._count = count
        self._lock = threading.Lock()
        self._percents = [0] * count
        self._stages: list[int | None] = [None] * count  # index into STAGE_ORDER
        self._done = [False] * count
        self._reported: tuple[int, int] | None = None  # (stage index, percent)

    def for_exam(self, index: int) -> Callable[[str, int], None]:
        if not 0 <= index < self._count:
            raise IndexError(index)

        def report(stage: str, percent: int) -> None:
            stage_index = STAGE_ORDER.index(stage)
            with self._lock:
                entering_saving = stage_index == _SAVING and self._stages[index] != _SAVING
                self._percents[index] = max(0, min(100, percent))
                self._stages[index] = stage_index
                self._publish(always=entering_saving)

        return report

    def done(self, index: int) -> None:
        with self._lock:
            self._percents[index] = 100
            self._done[index] = True
            self._publish()

    def _publish(self, *, always: bool = False) -> None:
        # Under self._lock: the report goes out in the same order the values were computed.
        percent = EXAMS_START + EXAMS_SPAN * sum(self._percents) // (100 * self._count)
        running = [
            0 if stage is None else stage
            for stage, done in zip(self._stages, self._done, strict=True)
            if not done
        ]
        stage = min(running, default=0)
        if self._reported is not None:
            stage = max(stage, self._reported[0])
            percent = max(percent, self._reported[1])
            if (stage, percent) == self._reported and not always:
                return
        self._report(STAGE_ORDER[stage], percent)
        # Only after the report went out: one that raised is sent again by the next change.
        self._reported = (stage, percent)
