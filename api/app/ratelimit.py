"""Rate limiting: a per-IP layer in front of every route and a per-user layer after sign-in.

The counters live in this process's memory, because production runs one API machine: there is
nothing to share, and a restart only forgets at most a minute of counts. When a second machine
is added, each one counts on its own, so a client spread across N machines gets up to N times
the limit. At that point move the counters to a shared store (Redis, or a table in Postgres)
behind the same `hit` interface, or keep in-memory counting and divide the limits by N.
"""

import math
import threading
import time
from collections import OrderedDict, deque
from collections.abc import Callable, Hashable
from dataclasses import dataclass, field

from starlette.types import ASGIApp, Receive, Scope, Send

from app.errors import ApiError, rate_limited_response

Clock = Callable[[], float]

WINDOW_SECONDS = 60.0
# A key with no request for this long is forgotten.
IDLE_SECONDS = 600.0
# Above this many keys the least recently seen goes first, so memory stays bounded.
MAX_KEYS = 10_000

# Not counted and never blocked: a platform health check must always get through.
UNLIMITED_PATHS = frozenset({"/health", "/health/ready"})
WRITE_METHODS = frozenset({"POST", "PATCH", "DELETE"})


@dataclass
class _Entry:
    times: deque[float] = field(default_factory=deque)
    last_seen: float = 0.0


class SlidingWindowLimiter:
    """At most `limit` hits per key in any `window_seconds`; a limit of 0 turns it off.

    Thread-safe: get_current_user is a sync dependency, so it runs in FastAPI's thread pool.
    """

    def __init__(
        self,
        limit: int,
        window_seconds: float = WINDOW_SECONDS,
        *,
        clock: Clock = time.monotonic,
        idle_seconds: float = IDLE_SECONDS,
        max_keys: int = MAX_KEYS,
    ) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._clock = clock
        self._idle_seconds = idle_seconds
        self._max_keys = max_keys
        # Ordered by last_seen, oldest first: a hit moves its key to the end.
        self._entries: OrderedDict[Hashable, _Entry] = OrderedDict()
        self._lock = threading.Lock()

    @property
    def key_count(self) -> int:
        return len(self._entries)

    def retry_after(self, key: Hashable) -> float | None:
        """Seconds to wait before `key` may hit again, or None; records nothing."""
        if self.limit <= 0:
            return None
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                return None
            return self._wait(entry, self._clock())

    def hit(self, key: Hashable) -> float | None:
        """Record a hit and return None, or return the seconds to wait and record nothing."""
        if self.limit <= 0:
            return None
        with self._lock:
            now = self._clock()
            self._forget_idle(now)
            entry = self._entries.get(key)
            if entry is None:
                entry = self._entries[key] = _Entry()
            else:
                self._entries.move_to_end(key)
            entry.last_seen = now
            wait = self._wait(entry, now)
            if wait is None:
                entry.times.append(now)
            while len(self._entries) > self._max_keys:
                self._entries.popitem(last=False)
            return wait

    def _wait(self, entry: _Entry, now: float) -> float | None:
        times = entry.times
        while times and times[0] <= now - self.window_seconds:
            times.popleft()
        if len(times) < self.limit:
            return None
        return times[0] + self.window_seconds - now

    def _forget_idle(self, now: float) -> None:
        while self._entries:
            oldest = next(iter(self._entries.values()))
            if oldest.last_seen > now - self._idle_seconds:
                return
            self._entries.popitem(last=False)


class UserLimiter:
    """All of a user's requests, plus a tighter limit on writes (POST, PATCH, DELETE)."""

    def __init__(
        self, *, total_per_minute: int, writes_per_minute: int, clock: Clock = time.monotonic
    ) -> None:
        self._total = SlidingWindowLimiter(total_per_minute, clock=clock)
        self._writes = SlidingWindowLimiter(writes_per_minute, clock=clock)
        self._lock = threading.Lock()

    def check(self, key: Hashable, method: str) -> float | None:
        """Count one request, or return the seconds to wait (and count nothing) when over."""
        is_write = method.upper() in WRITE_METHODS
        with self._lock:
            if is_write and (wait := self._writes.retry_after(key)) is not None:
                return wait
            if (wait := self._total.hit(key)) is not None:
                return wait
            if is_write:
                self._writes.hit(key)
            return None


def retry_after_seconds(wait: float) -> int:
    """The Retry-After value: whole seconds, at least 1."""
    return max(1, math.ceil(wait))


def rate_limited_error(wait: float) -> ApiError:
    return ApiError("rate_limited", headers={"Retry-After": str(retry_after_seconds(wait))})


def client_key(scope: Scope, header: str | None) -> str:
    """The client's address: the proxy's header when configured and present, else the peer."""
    if header is not None:
        wanted = header.lower().encode("latin-1")
        for name, value in scope.get("headers", ()):
            if name == wanted:
                text: str = value.decode("latin-1").strip()
                if text:
                    return text
                break
    client = scope.get("client")
    return str(client[0]) if client else "unknown"


class IpRateLimitMiddleware:
    """The per-IP layer. Added inside CORSMiddleware, so a 429 still carries CORS headers."""

    def __init__(
        self, app: ASGIApp, *, limiter: SlidingWindowLimiter, client_ip_header: str | None
    ) -> None:
        self.app = app
        self.limiter = limiter
        self.client_ip_header = client_ip_header

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] == "OPTIONS"
            or scope["path"] in UNLIMITED_PATHS
        ):
            await self.app(scope, receive, send)
            return
        wait = self.limiter.hit(client_key(scope, self.client_ip_header))
        if wait is None:
            await self.app(scope, receive, send)
            return
        response = rate_limited_response(retry_after_seconds(wait))
        await response(scope, receive, send)
