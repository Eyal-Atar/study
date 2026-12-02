"""The worker's heartbeat to the uptime check: when it pings, and that it never logs the URL."""

import logging
import threading
from collections.abc import Callable

import httpx2
import pytest
from pydantic import SecretStr

from app.auth import CurrentUser
from app.config import Settings
from app.jobs.ops import OpsLoop, start_heartbeat
from app.jobs.worker import Handler, JobContext, Worker

URL = "https://heartbeat.example.test/ping/not-a-real-secret"


class FakeWorker:
    def __init__(self, last_progress_at: float) -> None:
        self.last_progress_at = last_progress_at


class AliveThread(threading.Thread):
    def __init__(self, alive: bool) -> None:
        super().__init__()
        self._alive = alive

    def is_alive(self) -> bool:
        return self._alive


class Pings:
    def __init__(self, status: int = 200, error: Exception | None = None) -> None:
        self.urls: list[str] = []
        self.status = status
        self.error = error

    def handler(self, request: httpx2.Request) -> httpx2.Response:
        self.urls.append(str(request.url))
        if self.error is not None:
            raise self.error
        return httpx2.Response(self.status)


def make_loop(
    settings: Settings,
    pings: Pings,
    worker: FakeWorker,
    *,
    push: bool = False,
    thread: threading.Thread | None = None,
    stop: threading.Event | None = None,
    seconds: float = 60,
) -> OpsLoop:
    update: dict[str, object] = {
        "worker_heartbeat_url": SecretStr(URL),
        "worker_heartbeat_seconds": seconds,
    }
    configured = settings.model_copy(update=update)
    client = httpx2.Client(transport=httpx2.MockTransport(pings.handler))
    return OpsLoop(
        configured,
        worker,
        thread,
        stop if stop is not None else threading.Event(),
        client,
        lambda: 1000.0,
        push_configured=push,
    )


def test_worker_loop_stamps_every_round_even_without_work(
    make_worker: Callable[..., Worker], worker_settings: Settings
) -> None:
    fast = worker_settings.model_copy(update={"worker_poll_seconds": 0.02})
    handlers: dict[str, Handler] = {}
    worker = make_worker(handlers, settings=fast)
    stop = threading.Event()
    first = worker.last_progress_at
    thread = threading.Thread(target=worker.run_forever, kwargs={"stop": stop})
    thread.start()
    try:
        for _ in range(200):
            if worker.last_progress_at > first:
                break
            threading.Event().wait(0.01)
        second = worker.last_progress_at
        assert second > first
        for _ in range(200):
            if worker.last_progress_at > second:
                break
            threading.Event().wait(0.01)
        assert worker.last_progress_at > second
    finally:
        stop.set()
        thread.join(2)


def test_progress_inside_a_long_job_refreshes_the_stamp(
    make_worker: Callable[..., Worker],
    make_user: Callable[[], CurrentUser],
    make_job: Callable[..., object],
    worker_settings: Settings,
) -> None:
    """A job that runs longer than the stale limit keeps the heartbeat alive by its beats."""
    seen: list[tuple[float, float]] = []
    holder: list[Worker] = []

    def handler(ctx: JobContext) -> None:
        worker = holder[0]
        before = worker.last_progress_at
        threading.Event().wait(0.02)
        ctx.progress("work", 10)
        after_progress = worker.last_progress_at
        with ctx.keeping_alive(interval=0.02):
            threading.Event().wait(0.15)
        seen.append((before, after_progress))
        seen.append((after_progress, worker.last_progress_at))

    worker = make_worker({"k": handler}, settings=worker_settings)
    holder.append(worker)
    make_job(make_user())
    assert worker.run_once() is True
    assert len(seen) == 2
    assert seen[0][1] > seen[0][0]
    assert seen[1][1] > seen[1][0]


def test_pings_when_the_loop_is_fresh(settings: Settings) -> None:
    pings = Pings()
    make_loop(settings, pings, FakeWorker(1000.0 - 300)).tick(1000.0)
    assert pings.urls == [URL]


def test_skips_when_the_loop_is_stale(settings: Settings, caplog: pytest.LogCaptureFixture) -> None:
    pings = Pings()
    caplog.set_level(logging.INFO)
    make_loop(settings, pings, FakeWorker(1000.0 - 301)).tick(1000.0)
    assert pings.urls == []
    assert "heartbeat skipped: worker loop stale" in caplog.text
    assert URL not in caplog.text


def test_skips_when_the_reminders_thread_is_dead(
    settings: Settings, caplog: pytest.LogCaptureFixture
) -> None:
    pings = Pings()
    caplog.set_level(logging.INFO)
    loop = make_loop(settings, pings, FakeWorker(1000.0), push=True, thread=AliveThread(False))
    loop.tick(1000.0)
    assert pings.urls == []
    assert "heartbeat skipped: reminders thread is not running" in caplog.text


def test_pings_with_a_live_reminders_thread(settings: Settings) -> None:
    pings = Pings()
    make_loop(settings, pings, FakeWorker(1000.0), push=True, thread=AliveThread(True)).tick(1000.0)
    assert pings.urls == [URL]


def test_a_missing_thread_with_push_configured_skips(settings: Settings) -> None:
    pings = Pings()
    make_loop(settings, pings, FakeWorker(1000.0), push=True, thread=None).tick(1000.0)
    assert pings.urls == []


def test_network_failure_logs_the_class_name_not_the_url(
    settings: Settings, caplog: pytest.LogCaptureFixture
) -> None:
    pings = Pings(error=httpx2.ConnectError(f"cannot reach {URL}"))
    caplog.set_level(logging.INFO)
    make_loop(settings, pings, FakeWorker(1000.0)).tick(1000.0)
    assert "heartbeat failed: ConnectError" in caplog.text
    assert URL not in caplog.text
    assert "not-a-real-secret" not in caplog.text


def test_non_2xx_logs_the_status_not_the_url(
    settings: Settings, caplog: pytest.LogCaptureFixture
) -> None:
    pings = Pings(status=503)
    caplog.set_level(logging.INFO)
    # main() silences httpx2's own INFO line, which carries the URL.
    caplog.set_level(logging.WARNING, logger="httpx2")
    make_loop(settings, pings, FakeWorker(1000.0)).tick(1000.0)
    assert "heartbeat failed: 503" in caplog.text
    assert "not-a-real-secret" not in caplog.text


def test_no_url_means_no_thread(settings: Settings, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO)
    stop = threading.Event()
    thread = start_heartbeat(
        settings.model_copy(update={"worker_heartbeat_url": None}),
        FakeWorker(0.0),
        None,
        stop,
        httpx2.Client(),
    )
    assert thread is None
    assert "heartbeat not configured" in caplog.text


def test_stop_ends_the_thread_within_the_interval(settings: Settings) -> None:
    pings = Pings()
    stop = threading.Event()
    configured = settings.model_copy(
        update={"worker_heartbeat_url": SecretStr(URL), "worker_heartbeat_seconds": 0.05}
    )
    client = httpx2.Client(transport=httpx2.MockTransport(pings.handler))
    import time

    thread = start_heartbeat(configured, FakeWorker(time.monotonic()), None, stop, client)
    assert thread is not None
    assert thread.is_alive()
    assert not thread.daemon
    stop.set()
    thread.join(2)
    assert not thread.is_alive()


def test_settings_defaults_and_validation(settings: Settings) -> None:
    from pydantic import ValidationError

    base = settings.model_dump()
    s = Settings.model_validate({**base, "worker_heartbeat_url": ""})
    assert s.worker_heartbeat_url is None
    assert s.worker_heartbeat_seconds == 60
    with pytest.raises(ValidationError):
        Settings.model_validate({**base, "worker_heartbeat_seconds": 0})


# --- monthly AI spend alert ---------------------------------------------------------------

from datetime import UTC, datetime  # noqa: E402

import psycopg  # noqa: E402

from app.domain.ai_cost import month_to_date_usd  # noqa: E402

SPEND_LOGGER = "app.jobs.ops"


def add_usage(
    conn: psycopg.Connection, user_id: object, model: str, inp: int, out: int, at: datetime
) -> None:
    conn.execute(
        "INSERT INTO app.ai_usage (user_id, model, input_tokens, output_tokens, created_at) "
        "VALUES (%s, %s, %s, %s, %s)",
        (user_id, model, inp, out, at),
    )


@pytest.fixture
def usage_user(make_user: Callable[[], CurrentUser]) -> object:
    return make_user().id


def spend_loop(
    settings: Settings,
    url: str | None,
    alert: float | None,
    now: list[datetime],
    mono: list[float],
) -> OpsLoop:
    configured = settings.model_copy(
        update={"worker_database_url": url, "ai_monthly_alert_usd": alert}
    )
    return OpsLoop(
        configured,
        FakeWorker(0.0),
        None,
        threading.Event(),
        None,
        lambda: mono[0],
        push_configured=False,
        wall_clock=lambda: now[0],
    )


def test_month_to_date_counts_only_this_utc_month(
    migrated_database_url: str, db: psycopg.Connection, usage_user: object
) -> None:
    add_usage(
        db, usage_user, "claude-sonnet-5-5", 1_000_000, 100_000, datetime(2026, 12, 1, tzinfo=UTC)
    )
    add_usage(
        db,
        usage_user,
        "claude-sonnet-5-5",
        1_000_000,
        0,
        datetime(2026, 11, 30, 23, 59, tzinfo=UTC),
    )
    add_usage(db, usage_user, "claude-haiku-5-5", 1_000_000, 0, datetime(2026, 12, 2, tzinfo=UTC))
    with psycopg.connect(migrated_database_url) as conn:
        total = month_to_date_usd(conn, datetime(2026, 12, 2, 12, tzinfo=UTC))
    assert total == pytest.approx(3.00 + 0.10)


def test_alert_logs_error_once_per_day_and_again_next_day(
    settings: Settings,
    migrated_database_url: str,
    db: psycopg.Connection,
    usage_user: object,
    caplog: pytest.LogCaptureFixture,
) -> None:
    add_usage(
        db, usage_user, "claude-sonnet-5-5", 1_000_000, 100_000, datetime(2026, 12, 1, tzinfo=UTC)
    )
    now = [datetime(2026, 12, 2, 8, tzinfo=UTC)]
    mono = [10_000.0]
    loop = spend_loop(settings, migrated_database_url, 2.50, now, mono)
    with caplog.at_level(logging.INFO, logger=SPEND_LOGGER):
        loop.tick(mono[0])
        mono[0] += 3600
        now[0] = datetime(2026, 12, 2, 9, tzinfo=UTC)
        loop.tick(mono[0])
    errors = [r for r in caplog.records if r.levelno == logging.ERROR]
    assert len(errors) == 1
    assert errors[0].getMessage() == "ai spend alert: about $3.00 this month, alert line $2.50"
    assert str(usage_user) not in caplog.text
    mono[0] += 3600
    now[0] = datetime(2026, 12, 3, 9, tzinfo=UTC)
    with caplog.at_level(logging.INFO, logger=SPEND_LOGGER):
        loop.tick(mono[0])
    assert len([r for r in caplog.records if r.levelno == logging.ERROR]) == 2


def test_spend_is_checked_hourly_not_every_tick(
    settings: Settings,
    migrated_database_url: str,
    db: psycopg.Connection,
    usage_user: object,
    caplog: pytest.LogCaptureFixture,
) -> None:
    now = [datetime(2026, 12, 2, 8, tzinfo=UTC)]
    mono = [10_000.0]
    loop = spend_loop(settings, migrated_database_url, 2.50, now, mono)
    loop.tick(mono[0])  # first check: below the line
    add_usage(
        db, usage_user, "claude-sonnet-5-5", 1_000_000, 100_000, datetime(2026, 12, 1, tzinfo=UTC)
    )
    mono[0] += 60
    with caplog.at_level(logging.INFO, logger=SPEND_LOGGER):
        loop.tick(mono[0])
    assert not [r for r in caplog.records if r.levelno == logging.ERROR]
    mono[0] += 3600
    with caplog.at_level(logging.INFO, logger=SPEND_LOGGER):
        loop.tick(mono[0])
    assert len([r for r in caplog.records if r.levelno == logging.ERROR]) == 1


def test_no_alert_setting_opens_no_connection(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(*args: object, **kwargs: object) -> None:
        raise AssertionError("connected")

    monkeypatch.setattr(psycopg, "connect", boom)
    loop = spend_loop(
        settings, "postgresql://nowhere/x", None, [datetime(2026, 12, 2, tzinfo=UTC)], [1.0]
    )
    loop.tick(1.0)


def test_database_failure_warns_and_continues(
    settings: Settings, caplog: pytest.LogCaptureFixture
) -> None:
    now = [datetime(2026, 12, 2, tzinfo=UTC)]
    mono = [1.0]
    loop = spend_loop(settings, "postgresql://127.0.0.1:1/none?connect_timeout=1", 1.0, now, mono)
    with caplog.at_level(logging.INFO, logger=SPEND_LOGGER):
        loop.tick(mono[0])
    assert "ai spend check failed: OperationalError" in caplog.text
    assert not [r for r in caplog.records if r.levelno == logging.ERROR]


def test_alert_setting_validation(settings: Settings) -> None:
    from pydantic import ValidationError

    base = settings.model_dump()
    assert (
        Settings.model_validate({**base, "ai_monthly_alert_usd": ""}).ai_monthly_alert_usd is None
    )
    assert (
        Settings.model_validate({**base, "ai_monthly_alert_usd": "25"}).ai_monthly_alert_usd == 25
    )
    with pytest.raises(ValidationError):
        Settings.model_validate({**base, "ai_monthly_alert_usd": 0})
