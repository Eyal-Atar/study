// The tasks that did not fit, split the way PlanReport does: an extra task (optional_no_time) is an
// addition and not a lack, so it is only counted, quietly, and never warned about.
export function splitUnscheduled<T extends { reason: string }>(unscheduled: readonly T[]): { core: T[]; extraLeft: number } {
  const core = unscheduled.filter((task) => task.reason !== 'optional_no_time')
  return { core, extraLeft: unscheduled.length - core.length }
}
