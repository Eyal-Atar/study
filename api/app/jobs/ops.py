"""The worker's heartbeat to the uptime check.

`OpsLoop` runs in a thread of its own, every `worker_heartbeat_seconds`, and sends one GET to
`worker_heartbeat_url` only when the worker is really working: the job loop made progress
in the last 5 minutes (a round started or a lock was renewed), and, when push is configured,
the reminders thread is alive. A worker that hangs or lost its ticker then stops pinging, and
the uptime check raises the alarm.

Logging: the URL is a secret (whoever holds it can fake a live worker), so it is never
logged; a failure logs the exception class name or the HTTP status only.
"""

import logging
import threading
import time
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Final, Protocol

import httpx2
import psycopg

from app.config import Settings
from app.domain.ai_cost import month_to_date_usd

logger = logging.getLogger(__name__)

# The longest the job loop may go without progress (a round started, a lock renewed) before
# the worker counts as stuck.
STALE_AFTER_SECONDS: Final = 300
REQUEST_TIMEOUT_SECONDS: Final = 10.0
SPEND_CHECK_SECONDS: Final = 3600


class LoopStamp(Protocol):
    last_progress_at: float


class OpsLoop:
    def __init__(
        self,
        settings: Settings,
        worker: LoopStamp,
        ticker_thread: threading.Thread | None,
        stop: threading.Event,
        http_client: httpx2.Client | None,
        clock: Callable[[], float] = time.monotonic,
        *,
        push_configured: bool | None = None,
        wall_clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._url = (
            settings.worker_heartbeat_url.get_secret_value()
            if settings.worker_heartbeat_url is not None
            else None
        )
        self._interval = settings.worker_heartbeat_seconds
        self._push_configured = (
            settings.push_configured if push_configured is None else push_configured
        )
        self._worker = worker
        self._ticker_thread = ticker_thread
        self._stop = stop
        self._http = http_client
        self._clock = clock
        self._wall_clock = wall_clock
        self._database_url = settings.worker_database_url
        self._alert_usd = settings.ai_monthly_alert_usd
        self._last_spend_check: float | None = None
        self._last_alert_day: date | None = None

    def run(self) -> None:
        while not self._stop.wait(self._interval):
            try:
                self.tick(self._clock())
            except Exception:
                # Never log the exception text: it can quote the URL.
                logger.warning("heartbeat failed: unexpected error")

    def tick(self, now: float) -> None:
        self._heartbeat(now)
        self._check_spend(now)

    def _check_spend(self, now: float) -> None:
        if self._alert_usd is None or self._database_url is None:
            return
        if (
            self._last_spend_check is not None
            and now - self._last_spend_check < SPEND_CHECK_SECONDS
        ):
            return
        self._last_spend_check = now
        wall = self._wall_clock()
        try:
            # A short connection per check, as the schema owner (which already writes
            # ai_usage); nothing stays open between checks.
            with psycopg.connect(self._database_url, connect_timeout=10) as conn:
                spent = month_to_date_usd(conn, wall)
        except Exception as exc:
            logger.warning("ai spend check failed: %s", type(exc).__name__)
            return
        today = wall.astimezone(UTC).date()
        if spent >= self._alert_usd and self._last_alert_day != today:
            self._last_alert_day = today
            logger.error(
                "ai spend alert: about $%.2f this month, alert line $%.2f",
                spent,
                self._alert_usd,
            )

    def _heartbeat(self, now: float) -> None:
        if self._url is None or self._http is None:
            return
        if now - self._worker.last_progress_at > STALE_AFTER_SECONDS:
            logger.warning("heartbeat skipped: worker loop stale")
            return
        if self._push_configured and (
            self._ticker_thread is None or not self._ticker_thread.is_alive()
        ):
            logger.warning("heartbeat skipped: reminders thread is not running")
            return
        try:
            response = self._http.get(self._url, timeout=REQUEST_TIMEOUT_SECONDS)
        except Exception as exc:
            logger.warning("heartbeat failed: %s", type(exc).__name__)
            return
        if not response.is_success:
            logger.warning("heartbeat failed: %s", response.status_code)


def start_heartbeat(
    settings: Settings,
    worker: LoopStamp,
    ticker_thread: threading.Thread | None,
    stop: threading.Event,
    http_client: httpx2.Client | None,
) -> threading.Thread | None:
    """Start the ops thread, or return None (and say so) when it has nothing to do.

    It has something to do when the heartbeat is configured (URL and client) or the monthly
    AI spend alert is.
    """
    heartbeat = settings.worker_heartbeat_url is not None and http_client is not None
    spend = settings.ai_monthly_alert_usd is not None and settings.worker_database_url is not None
    if not heartbeat and not spend:
        logger.info("heartbeat not configured")
        return None
    if not heartbeat:
        logger.info("heartbeat not configured; spend alert only")
        http_client = None
    loop = OpsLoop(settings, worker, ticker_thread, stop, http_client)
    # Not a daemon, like the reminders ticker: main joins it on shutdown.
    thread = threading.Thread(target=loop.run, name="heartbeat")
    thread.start()
    return thread
