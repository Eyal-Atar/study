"""Timing the analysis stream: when did each task of the output arrive (S61).

The analysis output is ``{"topics": [...], "tasks": [...], "gaps": [...]}`` in that order
(``app/ai/schema.py``). ``ObjectScanner`` reads that text in arbitrary chunks and reports
each object at depth 3 (an item of one of the three top-level arrays) the moment it
closes. ``StreamObserver`` is the ``on_event`` callback of ``AnthropicAnalysisClient``: it
feeds the text deltas to a scanner and records, per attempt, when the stream started, when
the text started, when each task closed and when the message stopped.
"""

import json
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

# Depth of an item of a top-level array: 1 is the root object, 2 the array.
_ITEM_DEPTH = 3


class ObjectScanner:
    """Feed text in arbitrary chunks; returns the (key, obj) of each depth-3 object that closed.

    ``key`` is the top-level array the object sits in: "topics", "tasks" or "gaps". The
    state (inside a string, after a backslash, bracket depth, the current top-level key and
    the text of the open item) carries over between calls, so a chunk may end anywhere,
    including in the middle of an escape. An item that fails to parse is dropped silently.
    """

    def __init__(self) -> None:
        self._depth = 0
        self._in_string = False
        self._escaped = False
        self._key = ""
        # The raw text of the last string closed at depth 1, waiting for its ':'.
        self._pending_key: str | None = None
        self._key_chars: list[str] | None = None
        self._item: list[str] | None = None

    def feed(self, chunk: str) -> list[tuple[str, dict[str, Any]]]:
        closed: list[tuple[str, dict[str, Any]]] = []
        for char in chunk:
            if self._item is not None:
                self._item.append(char)
            if self._in_string:
                self._string_char(char)
                continue
            if char == '"':
                self._in_string = True
                self._key_chars = [] if self._depth == 1 else None
            elif char in "{[":
                self._depth += 1
                if char == "{" and self._depth == _ITEM_DEPTH:
                    self._item = [char]
            elif char in "}]":
                if char == "}" and self._depth == _ITEM_DEPTH and self._item is not None:
                    parsed = self._parse("".join(self._item))
                    if parsed is not None:
                        closed.append((self._key, parsed))
                    self._item = None
                self._depth -= 1
            elif char == ":" and self._depth == 1 and self._pending_key is not None:
                self._key = self._pending_key
                self._pending_key = None
        return closed

    def _string_char(self, char: str) -> None:
        if self._key_chars is not None:
            self._key_chars.append(char)
        if self._escaped:
            self._escaped = False
        elif char == "\\":
            self._escaped = True
        elif char == '"':
            self._in_string = False
            if self._key_chars is not None:
                raw = "".join(self._key_chars[:-1])
                self._key_chars = None
                self._pending_key = self._decode_key(raw)

    @staticmethod
    def _decode_key(raw: str) -> str:
        try:
            value = json.loads(f'"{raw}"')
        except ValueError:
            return raw
        return value if isinstance(value, str) else raw

    @staticmethod
    def _parse(text: str) -> dict[str, Any] | None:
        try:
            value = json.loads(text)
        except ValueError:
            return None
        return value if isinstance(value, dict) else None


@dataclass
class TaskClosed:
    """One task whose full object arrived."""

    t: float  # seconds from observer.start()
    title: str
    kind: str
    minutes: int
    cumulative_minutes: int


@dataclass
class AttemptTimeline:
    """One request attempt (one message_start), times in seconds from observer.start()."""

    t_first_event: float | None = None
    # First text_delta: the end of thinking, or the first event after it.
    t_text_start: float | None = None
    t_end: float | None = None  # message_stop
    thinking_seen: bool = False
    topics_closed: int = 0
    tasks: list[TaskClosed] = field(default_factory=list)  # tasks only, in stream order


class StreamObserver:
    """The ``on_event`` callback that times the analysis stream.

    It reads only the raw ``event.type`` values: ``message_start`` opens a new attempt
    (a retry sends a second one), ``content_block_start`` of a thinking block marks
    ``thinking_seen``, ``content_block_delta`` with a ``text_delta`` feeds the scanner, and
    ``message_stop`` sets ``t_end``. The SDK's convenience events (``text``, ``thinking``)
    repeat the deltas and are ignored, as are ``ping``, ``thinking_delta`` and
    ``signature_delta``. Any event sets ``t_first_event`` if it is the attempt's first; an
    event before the first ``message_start`` opens a provisional timeline that the first
    ``message_start`` adopts.

    Resolution: the clock is read once per event, so every task closed by the same text
    delta gets the same ``t``, the moment that delta was processed.
    """

    def __init__(self, clock: Callable[[], float] = time.perf_counter) -> None:
        self._clock = clock
        self._t0: float | None = None
        self.attempts: list[AttemptTimeline] = []
        self._current: AttemptTimeline | None = None
        self._provisional = False
        self._scanner = ObjectScanner()
        self._minutes = 0

    def start(self) -> None:
        """Set t0 and clear every timeline."""
        self._t0 = self._clock()
        self.attempts = []
        self._current = None
        self._provisional = False
        self._scanner = ObjectScanner()
        self._minutes = 0

    def __call__(self, event: Any) -> None:
        now = self._clock()
        if self._t0 is None:
            self._t0 = now
        t = now - self._t0
        kind = getattr(event, "type", None)

        attempt = self._current
        if kind == "message_start":
            if attempt is not None and self._provisional:
                self._provisional = False
            else:
                attempt = self._open(t)
        elif attempt is None:
            attempt = self._open(t)
            self._provisional = True

        if kind == "content_block_start":
            block = getattr(event, "content_block", None)
            if getattr(block, "type", None) == "thinking":
                attempt.thinking_seen = True
        elif kind == "content_block_delta":
            delta = getattr(event, "delta", None)
            if getattr(delta, "type", None) == "text_delta":
                if attempt.t_text_start is None:
                    attempt.t_text_start = t
                self._feed(attempt, str(getattr(delta, "text", "")), t)
        elif kind == "message_stop":
            attempt.t_end = t

    def _open(self, t: float) -> AttemptTimeline:
        attempt = AttemptTimeline(t_first_event=t)
        self._current = attempt
        self.attempts.append(attempt)
        self._scanner = ObjectScanner()
        self._minutes = 0
        return attempt

    def _feed(self, attempt: AttemptTimeline, text: str, t: float) -> None:
        for key, obj in self._scanner.feed(text):
            if key == "topics":
                attempt.topics_closed += 1
            elif key == "tasks":
                minutes = obj.get("minutes")
                minutes = (
                    minutes if isinstance(minutes, int) and not isinstance(minutes, bool) else 0
                )
                self._minutes += minutes
                attempt.tasks.append(
                    TaskClosed(
                        t=t,
                        title=_text(obj.get("title")),
                        kind=_text(obj.get("kind")),
                        minutes=minutes,
                        cumulative_minutes=self._minutes,
                    )
                )


def _text(value: object) -> str:
    return value if isinstance(value, str) else ""
