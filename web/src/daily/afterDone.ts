import type { Next, NextBlock } from './types'

export interface AfterDone {
  left: number
  week: Next['week']
  then: NextBlock | null
}

// What the done screen shows after `blockId` was marked done, worked out from the last answer of
// GET /next so it needs no network.
export function afterDone(next: Next, blockId: string): AfterDone {
  const inWeek = next.week.days.some((day) => day.date === next.date)
  const week = {
    days: next.week.days.map((day) => (day.date === next.date ? { ...day, done: day.done + 1 } : day)),
    done: next.week.done + (inWeek ? 1 : 0),
  }
  let then: NextBlock | null
  if (blockId === next.block?.id) then = next.then
  else then = next.state === 'missed' ? null : next.block
  return { left: Math.max(0, next.today.total - next.today.done - 1), week, then }
}

// What the cache shows until the server answers: `blockId` is done and the next block moved up.
// A block that is not in `next` leaves it untouched.
export function advanceNext(next: Next, blockId: string): Next {
  if (blockId !== next.block?.id && blockId !== next.then?.id) return next
  const after = afterDone(next, blockId)
  return {
    ...next,
    block: after.then,
    then: null,
    today: { ...next.today, done: next.today.done + 1 },
    week: after.week,
    move_to: null,
    state: after.then === null ? 'day_done' : after.then.task_kind === 'simulation' ? 'simulation' : 'task',
  }
}
