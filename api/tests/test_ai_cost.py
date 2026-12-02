"""The AI spend estimate: the fixed price table and the unknown-model fallback."""

import logging

import pytest

from app.domain import ai_cost
from app.domain.ai_cost import estimate_usd


def test_sonnet_prices() -> None:
    assert estimate_usd("claude-sonnet-5-5", 1_000_000, 100_000, 0, 0) == pytest.approx(3.00)
    assert estimate_usd("claude-sonnet-5-5", 0, 0, 1_000_000, 1_000_000) == pytest.approx(2.60)


def test_haiku_and_opus_prices() -> None:
    assert estimate_usd("claude-haiku-5-5", 1_000_000, 1_000_000, 1_000_000, 1_000_000) == (
        pytest.approx(0.10 + 0.50 + 0.125 + 0.01)
    )
    assert estimate_usd("claude-opus-5-5", 1_000_000, 1_000_000, 1_000_000, 1_000_000) == (
        pytest.approx(4.00 + 20.00 + 5.00 + 0.20)
    )


def test_unknown_model_costs_like_opus_and_warns_once(
    caplog: pytest.LogCaptureFixture,
) -> None:
    ai_cost._warned_models.clear()
    with caplog.at_level(logging.WARNING, logger="app.domain.ai_cost"):
        first = estimate_usd("claude-mystery-9", 1_000_000, 0, 0, 0)
        second = estimate_usd("claude-mystery-9", 1_000_000, 0, 0, 0)
        estimate_usd("claude-other-1", 1, 0, 0, 0)
    assert first == second == pytest.approx(4.00)
    warnings = [r for r in caplog.records if r.levelno == logging.WARNING]
    assert len(warnings) == 2
    assert "claude-mystery-9" in warnings[0].getMessage()
