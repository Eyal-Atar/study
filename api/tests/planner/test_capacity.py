import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.domain.planner import (
    day_fits,
    day_fits_at,
    planning_capacity,
    room,
    simulation_window,
)
from tests.planner.strategies import PROPERTY_SETTINGS

ROOM_CASES: list[tuple[list[int], list[int], int | None, int]] = [
    ([480], [], None, 480),
    ([480], [120], None, 330),
    ([60, 60], [], None, 50),
    ([], [], None, 0),
    ([200], [], 180, 0),
    ([100], [], 200, 0),
]


def test_empty_day() -> None:
    assert day_fits([480], []) is True
    assert day_fits([], []) is True
    assert day_fits([], [30]) is False


def test_single_item_uses_the_whole_window() -> None:
    assert day_fits([60], [60]) is True
    assert day_fits([60], [61]) is False


def test_breaks_and_the_long_break() -> None:
    assert day_fits([100], [45, 45]) is False  # needs 120
    assert day_fits([120], [45, 45]) is True


def test_long_break_needs_two_blocks() -> None:
    assert day_fits([70], [60]) is True
    assert day_fits([80], [30, 30]) is False
    assert day_fits([90], [30, 30]) is True


def test_each_extra_window_reserves_70_minutes() -> None:
    assert day_fits([60, 60], [50]) is True
    assert day_fits([60, 60], [51]) is False


def test_simulation_window_is_the_smallest_that_holds_it() -> None:
    assert simulation_window([180, 240], 200) == 1
    assert simulation_window([240, 180], 180) == 1
    assert simulation_window([200, 200], 200) == 0
    assert simulation_window([100], 200) is None


def test_simulation_with_other_items() -> None:
    assert day_fits([180, 240], [60], 180) is True
    assert day_fits([200], [30], 180) is False
    assert day_fits([230], [30], 180) is False
    assert day_fits([250], [30], 180) is True


def test_room() -> None:
    for windows, minutes, simulation, expected in ROOM_CASES:
        assert room(windows, minutes, simulation) == expected


@pytest.mark.parametrize(
    ("windows", "minutes", "simulation", "expected"),
    [case for case in ROOM_CASES if case[3] > 0],
)
def test_room_is_the_exact_limit(
    windows: list[int], minutes: list[int], simulation: int | None, expected: int
) -> None:
    assert day_fits(windows, [*minutes, expected], simulation) is True
    assert day_fits(windows, [*minutes, expected + 1], simulation) is False


# The planning capacity of a day (S47 Task 5): its budget, or less when its windows are
# tight, as hour packing would see it.


@pytest.mark.parametrize(
    ("windows", "limit", "expected"),
    [
        ([720], 240, 240),
        ([240], 240, 190),  # 240 - 20 - 3 * 10
        ([240, 300], 240, 240),
        ([120], 240, 90),
        ([720], 0, 0),
        ([], 240, 0),
    ],
)
def test_planning_capacity(windows: list[int], limit: int, expected: int) -> None:
    assert planning_capacity(windows, limit) == expected


@PROPERTY_SETTINGS
@given(st.lists(st.integers(30, 960), max_size=4), st.integers(0, 960))
def test_planning_capacity_is_within_the_budget_and_the_windows(
    windows: list[int], limit: int
) -> None:
    assert 0 <= planning_capacity(windows, limit) <= min(limit, sum(windows))


def test_day_fits_at_puts_the_simulation_where_it_is_told() -> None:
    # The evening (index 1) is the smallest; in the morning the 300 no longer fits.
    assert day_fits([360, 200], [300], 180) is True
    assert day_fits_at([360, 200], [300], 180, 1) is True
    assert day_fits_at([360, 200], [300], 180, 0) is False
    assert day_fits_at([360, 240], [], 180, 0) is True
    assert day_fits_at([150, 240], [], 180, 0) is False


@PROPERTY_SETTINGS
@given(
    st.lists(st.integers(0, 600), max_size=4),
    st.lists(st.integers(30, 300), max_size=6),
    st.integers(30, 480),
)
def test_day_fits_at_matches_day_fits_on_smallest(
    windows: list[int], minutes: list[int], simulation: int
) -> None:
    index = simulation_window(windows, simulation)
    if index is None:
        assert day_fits(windows, minutes, simulation) is False
    else:
        assert day_fits_at(windows, minutes, simulation, index) == day_fits(
            windows, minutes, simulation
        )
