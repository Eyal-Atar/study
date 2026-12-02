"""CappedClient of generate_eval.py under threads (S59): reserve and correct in one step."""

import importlib
import sys
import threading
from collections.abc import Mapping, Sequence
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from app.ai.client import AiError, AnalysisReply, Usage

EVAL_DIR = str(Path(__file__).resolve().parents[2] / "eval")
MODEL = "m"
PRICES = {MODEL: {"input": 1.0, "output": 0.0}}  # 1_000_000 input tokens cost exactly 1 USD


@pytest.fixture
def generate_eval(monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.syspath_prepend(EVAL_DIR)  # the script imports its siblings by bare name
    return importlib.import_module("eval.generate_eval")


class FakeInner:
    """Every call costs exactly 1 USD, and takes a moment so that the callers overlap."""

    def __init__(self, delay: float = 0.05) -> None:
        self.delay = delay
        self.calls = 0
        self._lock = threading.Lock()

    def complete(
        self,
        *,
        system: str,
        messages: Sequence[Mapping[str, Any]],
        schema: Mapping[str, Any],
        keepalive: Any = None,
    ) -> AnalysisReply:
        with self._lock:
            self.calls += 1
        threading.Event().wait(self.delay)
        usage = Usage(MODEL, 1_000_000, 0, 0, 0)
        return AnalysisReply(
            text="{}", stop_reason="end_turn", usage=usage, content=[], request_id=None
        )


def _client(generate_eval: Any, inner: Any, max_usd: float) -> Any:
    planned = [
        SimpleNamespace(
            case={"exam": {"name": "X"}}, prepared=SimpleNamespace(estimate_usd=lambda price: 1.0)
        )
    ]
    return generate_eval.CappedClient(inner, planned, PRICES, MODEL, max_usd)


def _hammer(client: Any, n: int) -> tuple[int, int]:
    barrier = threading.Barrier(n)
    outcomes: list[bool] = []

    def one() -> None:
        barrier.wait()
        try:
            client.complete(system="s", messages=[{"role": "user", "content": "X"}], schema={})
            outcomes.append(True)
        except AiError:
            outcomes.append(False)

    threads = [threading.Thread(target=one) for _ in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return outcomes.count(True), outcomes.count(False)


def test_spent_is_exact_under_ten_threads(generate_eval: Any) -> None:
    inner = FakeInner()
    client = _client(generate_eval, inner, max_usd=1000.0)
    ok, refused = _hammer(client, 10)
    assert (ok, refused) == (10, 0)
    assert client.spent == pytest.approx(10.0)  # not a lost update
    assert client.refused == 0


def test_cap_holds_when_calls_arrive_together(generate_eval: Any) -> None:
    safety = generate_eval.CALL_SAFETY
    inner = FakeInner()
    # Room for exactly three reservations of estimate x safety.
    client = _client(generate_eval, inner, max_usd=3 * safety + 0.01)
    ok, refused = _hammer(client, 10)
    assert (ok, refused) == (3, 7)
    assert inner.calls == 3  # nothing was paid for the refused ones
    assert client.refused == 7
    assert client.spent == pytest.approx(3.0)  # reservations corrected to the real cost


def test_failed_call_releases_its_reservation(generate_eval: Any) -> None:
    class Boom(FakeInner):
        def complete(self, **kwargs: Any) -> AnalysisReply:
            raise AiError("ai_unavailable", retry=False)

    client = _client(generate_eval, Boom(), max_usd=1000.0)
    with pytest.raises(AiError):
        client.complete(system="s", messages=[{"role": "user", "content": "X"}], schema={})
    assert client.spent == 0.0


def test_module_is_importable_without_side_effects(generate_eval: Any) -> None:
    assert "eval.generate_eval" in sys.modules
