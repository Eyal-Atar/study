"""The worker's heartbeat to the uptime check.

`OpsLoop` runs in a thread of its own, every `worker_heartbeat_seconds`, and sends one GET to
`worker_heartbeat_url` only when the worker is really working: the job loop started a round
in the last 5 minutes, and, when push is configured, the reminders thread is alive. A worker
that hangs or lost its ticker then stops pinging, and the uptime check raises the alarm.

Logging: the URL is a secret (whoever holds it can fake a live worker), so it is never
logged; a failure logs the exception class name or the HTTP status only.
"""

import logging
import threading
import time
from collections.abc import Callable
from typing import Final, Protocol

import httpx2

from app.config import Settings

logger = logging.getLogger(__name__)

# The longest a job-loop round may go without starting before the worker counts as stuck.
STALE_AFTER_SECONDS: Final = 300
REQUEST_TIMEOUT_SECONDS: Final = 10.0


class LoopStamp(Protocol):
    last_progress_at: float


class OpsLoop:
    def __init__(
        self,
        settings: Settings,
        worker: LoopStamp,
        ticker_thread: threading.Thread | None,
        stop: threading.Event,
        http_client: httpx2.Client,
        clock: Callable[[], float] = time.monotonic,
        *,
        push_configured: bool | None = None,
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

    def run(self) -> None:
        while not self._stop.wait(self._interval):
            try:
                self.tick(self._clock())
            except Exception:
                # Never log the exception text: it can quote the URL.
                logger.warning("heartbeat failed: unexpected error")

    def tick(self, now: float) -> None:
        if self._url is None:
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
    """Start the heartbeat thread, or return None (and say so) when no URL is set."""
    if settings.worker_heartbeat_url is None or http_client is None:
        logger.info("heartbeat not configured")
        return None
    loop = OpsLoop(settings, worker, ticker_thread, stop, http_client)
    # Not a daemon, like the reminders ticker: main joins it on shutdown.
    thread = threading.Thread(target=loop.run, name="heartbeat")
    thread.start()
    return thread
