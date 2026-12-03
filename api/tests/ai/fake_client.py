import re
import threading
from collections.abc import Callable, Mapping, Sequence
from typing import Any

from app.ai.client import AiError, AnalysisReply, Usage


def reply(
    text: str,
    *,
    stop_reason: str = "end_turn",
    input_tokens: int = 1000,
    output_tokens: int = 500,
) -> AnalysisReply:
    return AnalysisReply(
        text=text,
        stop_reason=stop_reason,
        usage=Usage(
            model="test-model",
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cache_creation_input_tokens=0,
            cache_read_input_tokens=0,
        ),
        content=[{"type": "text", "text": text}],
        request_id="req_test",
    )


class FakeAnalysisClient:
    def __init__(self, replies: Sequence[AnalysisReply | AiError]) -> None:
        self._replies = list(replies)
        self.calls: list[dict[str, Any]] = []

    def complete(
        self,
        *,
        system: str,
        messages: Sequence[Mapping[str, Any]],
        schema: Mapping[str, Any],
        keepalive: Callable[[], None] | None = None,
        on_text: Callable[[str], None] | None = None,
    ) -> AnalysisReply:
        self.calls.append({"system": system, "messages": list(messages), "schema": schema})
        if len(self.calls) > len(self._replies):
            raise AssertionError("FakeAnalysisClient was called more often than it has replies")
        if keepalive is not None:
            keepalive()
        item = self._replies[len(self.calls) - 1]
        if isinstance(item, AiError):
            raise item
        return item


def stream_text(reply_: AnalysisReply, on_text: Callable[[str], None] | None, chunk: int) -> None:
    """Hand a reply's text to on_text in pieces of `chunk` characters, as a stream would."""
    if on_text is None or reply_.text is None:
        return
    for start in range(0, len(reply_.text), chunk):
        on_text(reply_.text[start : start + chunk])


class StreamingFakeClient(FakeAnalysisClient):
    """FakeAnalysisClient that also streams each reply's text to on_text before returning it."""

    def __init__(self, replies: Sequence[AnalysisReply | AiError], chunk: int = 16) -> None:
        super().__init__(replies)
        self._chunk = chunk

    def complete(
        self,
        *,
        system: str,
        messages: Sequence[Mapping[str, Any]],
        schema: Mapping[str, Any],
        keepalive: Callable[[], None] | None = None,
        on_text: Callable[[str], None] | None = None,
    ) -> AnalysisReply:
        item = super().complete(
            system=system, messages=messages, schema=schema, keepalive=keepalive
        )
        stream_text(item, on_text, self._chunk)
        return item


_EXAM_NAME = re.compile(r"^name: (.*)$", re.MULTILINE)


class KeyedFakeClient:
    """A fake client for exams analyzed side by side: the replies are kept per exam.

    The exam is found by the line `name: <exam name>` that build_request writes in the
    first text block (through _attr, so tests use plain ASCII names). Thread-safe. With a
    barrier, every call waits on it before answering, which proves the calls ran together;
    pass it as Barrier(n, timeout=...), so a run that never reaches n calls breaks the
    barrier (BrokenBarrierError) instead of hanging the test.
    """

    def __init__(
        self,
        replies_by_exam: Mapping[str, Sequence[AnalysisReply | AiError]],
        *,
        barrier: threading.Barrier | None = None,
        stream_chunk: int | None = None,
    ) -> None:
        self._stream_chunk = stream_chunk
        self._replies = {name: list(replies) for name, replies in replies_by_exam.items()}
        self._used = dict.fromkeys(self._replies, 0)
        self._barrier = barrier
        self._lock = threading.Lock()
        self.calls: list[dict[str, Any]] = []

    def complete(
        self,
        *,
        system: str,
        messages: Sequence[Mapping[str, Any]],
        schema: Mapping[str, Any],
        keepalive: Callable[[], None] | None = None,
        on_text: Callable[[str], None] | None = None,
    ) -> AnalysisReply:
        found = _EXAM_NAME.search(messages[0]["content"][0]["text"])
        if found is None:
            raise AssertionError("KeyedFakeClient found no 'name:' line in the request")
        exam = found.group(1)
        with self._lock:
            self.calls.append(
                {"exam": exam, "system": system, "messages": list(messages), "schema": schema}
            )
            if exam not in self._replies:
                raise AssertionError(f"KeyedFakeClient has no replies for exam {exam!r}")
            used = self._used[exam]
            if used >= len(self._replies[exam]):
                raise AssertionError(
                    f"KeyedFakeClient was called more often than it has replies for {exam!r}"
                )
            self._used[exam] = used + 1
            item = self._replies[exam][used]
        if self._barrier is not None:
            self._barrier.wait()
        if keepalive is not None:
            keepalive()
        if isinstance(item, AiError):
            raise item
        if self._stream_chunk is not None:
            stream_text(item, on_text, self._stream_chunk)
        return item
