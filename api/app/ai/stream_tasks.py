"""The analysis output as it streams in: the tasks and topics that already closed (S59).

The analysis output is ``{"topics": [...], "tasks": [...], "gaps": [...]}`` in that order
(``app/ai/schema.py``). ``ObjectScanner`` reads that text in arbitrary chunks and reports
each object at depth 3 (an item of one of the three top-level arrays) the moment it
closes. ``TaskStream`` sits on top of it and keeps, per attempt, every task and topic that
closed and passed the same Pydantic model as the full reply (``TaskOut``, ``TopicOut``).
An item that fails is dropped silently: no log, since the item is model-written text.
"""

import json
import threading
from collections.abc import Mapping
from typing import Any

from pydantic import ValidationError

from app.ai.schema import TaskOut, TopicOut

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


class TaskStream:
    """The checked tasks and topic weights of the current attempt, safe across threads.

    One thread feeds the text deltas (``feed``) and calls ``new_attempt`` when a retry
    starts a new message; any thread may read at any time. Every read returns copies,
    and ``snapshot`` returns the tasks and the weights from the same moment.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._scanner = ObjectScanner()
        self._tasks: list[TaskOut] = []
        self._weights: dict[str, int] = {}
        self._minutes = 0

    def feed(self, text: str) -> int:
        """Feed one chunk of the reply; returns how many new tasks were accepted.

        When a topic key appears twice, the last valid one wins here; the full reply's
        ``validate_analysis`` rejects it (``duplicate_key``).
        """
        with self._lock:
            added = 0
            for key, obj in self._scanner.feed(text):
                if key == "tasks":
                    try:
                        task = TaskOut.model_validate(obj)
                    except ValidationError:
                        continue
                    self._tasks.append(task)
                    self._minutes += task.minutes
                    added += 1
                elif key == "topics":
                    try:
                        topic = TopicOut.model_validate(obj)
                    except ValidationError:
                        continue
                    self._weights[topic.key] = topic.weight
            return added

    def new_attempt(self) -> None:
        """Forget everything: a new message starts from an empty reply."""
        with self._lock:
            self._scanner = ObjectScanner()
            self._tasks = []
            self._weights = {}
            self._minutes = 0

    def tasks(self) -> tuple[TaskOut, ...]:
        with self._lock:
            return tuple(self._tasks)

    def topic_weights(self) -> Mapping[str, int]:
        with self._lock:
            return dict(self._weights)

    def minutes(self) -> int:
        """The sum of ``minutes`` over ``tasks()``."""
        with self._lock:
            return self._minutes

    def snapshot(self) -> tuple[tuple[TaskOut, ...], Mapping[str, int]]:
        """The tasks and the topic weights, read together under one lock."""
        with self._lock:
            return tuple(self._tasks), dict(self._weights)
