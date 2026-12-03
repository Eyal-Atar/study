"""The invariants of the planner with a personal pace and a preferred window (S48 Task 2):
everything plan() keeps at full pace it keeps at any pace, the pace never reports core
work the full pace places, and a paced plan settles (N4)."""

from dataclasses import replace

from hypothesis import given
from hypothesis.strategies import SearchStrategy

from app.domain.planner import PlanResult, plan, replan
from app.domain.planner.dependencies import optional_layer
from tests.planner.strategies import (
    PROPERTY_SETTINGS,
    PlanInputs,
    ReplanScenario,
    paced,
    paced_plan_inputs,
    replan_scenarios,
)
from tests.planner.test_plan_properties import (
    test_blocks_pack_what_the_days_hold,
    test_dependencies_hold_in_time,
    test_the_report_holds_only_todo_tasks_of_the_input,
)
from tests.planner.test_replan_properties import _settles

# The bodies of the full-pace properties, run here on paced input.
_PACKS = test_blocks_pack_what_the_days_hold.hypothesis.inner_test  # type: ignore[attr-defined]
_DEPENDENCIES = test_dependencies_hold_in_time.hypothesis.inner_test  # type: ignore[attr-defined]
_REPORT = test_the_report_holds_only_todo_tasks_of_the_input.hypothesis.inner_test  # type: ignore[attr-defined]


@PROPERTY_SETTINGS
@given(paced_plan_inputs())
def test_a_paced_plan_keeps_the_invariants(inputs: PlanInputs) -> None:
    """(a) No overlap, no block outside a window or over the daily budget, every todo
    task placed whole or reported once, prerequisites first; plan() itself raises when a
    day that day_fits accepted does not pack (pack_day), so every such day packed."""
    _PACKS(inputs)
    _DEPENDENCIES(inputs)
    _REPORT(inputs)


@PROPERTY_SETTINGS
@given(paced_plan_inputs())
def test_the_pace_costs_no_core_minutes(inputs: PlanInputs) -> None:
    """(b) Core work over the pace takes the optional room (decision of 3.12.2026), and
    the pace never costs core study minutes (fix round 2): the core minutes in the report
    at the profile's pace are no more than at pace 100 on the same board."""
    layer = optional_layer(inputs.tasks)
    paced_result = plan(*inputs)
    full = plan(replace(inputs.profile, pace_percent=100), *inputs[1:])

    def core(result: PlanResult) -> int:
        return sum(item.minutes for item in result.unscheduled if item.task_id not in layer)

    assert core(paced_result) <= core(full)


@PROPERTY_SETTINGS
@given(paced_plan_inputs())
def test_a_replan_right_after_a_paced_plan_changes_nothing(inputs: PlanInputs) -> None:
    """(c) N4 at any pace: a replan of the stored plan at the same now adds no block,
    removes none and gives the same report."""
    _settles(ReplanScenario(*inputs), plan(*inputs), "planned")


def _paced_scenarios() -> SearchStrategy[ReplanScenario]:
    """A replanning scenario (replan_scenarios) whose profile has a pace (paced)."""
    return replan_scenarios().flatmap(
        lambda scenario: paced(scenario.profile).map(
            lambda profile: scenario._replace(profile=profile)
        )
    )


@PROPERTY_SETTINGS
@given(_paced_scenarios())
def test_a_replan_right_after_a_paced_replan_changes_nothing(scenario: ReplanScenario) -> None:
    """(c) N4 on a calendar a few days into its life, with a pace: a replan right after
    a replan changes nothing."""
    _settles(scenario, replan(*scenario), "replanned")
