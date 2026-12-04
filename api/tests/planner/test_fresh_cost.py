"""The price of moving in rule 1 of replan (S48 Task 5): the fresh plan wins only when
the core minutes it saves pay for the blocks of the chosen plan it moves,
FRESH_MIN_GAIN_PER_MOVE minutes each. With 0 the rule is the one of S47."""

import importlib

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from app.domain.planner import replan
from tests.planner.test_replan_properties import FRESH_WINS, _applied

# The module, not the function the package exports under the same name.
_PLAN_MODULE = importlib.import_module("app.domain.planner.plan")


def _wins_in_s47(chosen_core: int, fresh_core: int) -> bool:
    """Rule 1 as S47 left it: the thresholds of minutes and percent only."""
    gain = chosen_core - fresh_core
    return bool(
        gain >= _PLAN_MODULE.FRESH_MIN_GAIN_MINUTES
        and 100 * gain >= _PLAN_MODULE.FRESH_MIN_GAIN_PERCENT * chosen_core
    )


@settings(suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(
    chosen_core=st.integers(0, 3000),
    fresh_core=st.integers(0, 3000),
    moved=st.integers(0, 200),
)
def test_fresh_cost_zero_is_today(
    chosen_core: int, fresh_core: int, moved: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    """With a price of 0, the blocks moved do not count: the rule of S47."""
    monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_PER_MOVE", 0)
    assert _PLAN_MODULE._fresh_wins(chosen_core, fresh_core, moved) == _wins_in_s47(
        chosen_core, fresh_core
    )


def test_fresh_plan_loses_when_it_moves_too_much(monkeypatch: pytest.MonkeyPatch) -> None:
    """A fresh plan that saves 90 core minutes (of 180, so both thresholds of S47 pass)
    and moves 20 blocks: at 10 minutes a block it would have to save 200, at 0 it wins."""
    monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_PER_MOVE", 10)
    assert not _PLAN_MODULE._fresh_wins(180, 90, 20)
    assert _PLAN_MODULE._fresh_wins(180, 90, 9)  # 90 >= 10 * 9
    monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_PER_MOVE", 0)
    assert _PLAN_MODULE._fresh_wins(180, 90, 20)


def test_replan_counts_the_blocks_the_fresh_plan_moves(monkeypatch: pytest.MonkeyPatch) -> None:
    """On a board: the fresh plan of FRESH_WINS saves 240 core minutes and moves the one
    old block. At 240 minutes a block it still wins; at 241 the stable plan stays."""
    old_block = FRESH_WINS.existing_blocks[0].id
    monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_PER_MOVE", 240)
    assert replan(*FRESH_WINS).removed == (old_block,)
    monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_PER_MOVE", 241)
    assert replan(*FRESH_WINS).removed == ()


def test_n4_on_the_fresh_wins_board_at_a_price(monkeypatch: pytest.MonkeyPatch) -> None:
    """N4 on the board where the price decides, on both sides of it. The properties of
    N4 in test_replan_properties run with the price in the code."""
    for price in (240, 241):
        monkeypatch.setattr(_PLAN_MODULE, "FRESH_MIN_GAIN_PER_MOVE", price)
        first = replan(*FRESH_WINS)
        second = replan(*_applied(FRESH_WINS, first, "replanned"))
        assert second.removed == ()
