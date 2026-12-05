import type { Next, NextBlock } from './types'

export interface AfterDone {
  left: number
  week: Next['week']
  // The day of the week shown that the block was counted on; null when that day is not in it.
  day: string | null
  then: NextBlock | null
}

// GET /next counts today, and each day of the week, by the study day of a block, so a missed block
// of an earlier day that is done now is counted on that day and not today. A block that `next` does
// not hold (one found in today) is one of today.
function doneOn(next: Next, blockId: string): string {
  const found = [next.block, next.then].find((block) => block?.id === blockId)
  return found?.study_date ?? next.date
}

// The week with the block done on `day`: that day and the count of the week go up by one, if the
// day is in the week shown.
function weekWith(next: Next, day: string): { week: Next['week']; inWeek: boolean } {
  const inWeek = next.week.days.some((d) => d.date === day)
  return {
    week: {
      days: next.week.days.map((d) => (d.date === day ? { ...d, done: d.done + 1 } : d)),
      done: next.week.done + (inWeek ? 1 : 0),
    },
    inWeek,
  }
}

// What the done screen shows after `blockId` was marked done, worked out from the last answer of
// GET /next so it needs no network.
// "Then" and the count left never disagree: on a missed block, which is still waiting when another
// block is done, the block of today after it is offered, and when there is none the missed block
// itself, as long as something is left today.
export function afterDone(next: Next, blockId: string): AfterDone {
  const day = doneOn(next, blockId)
  const { week, inWeek } = weekWith(next, day)
  const left = Math.max(0, next.today.total - next.today.done - (day === next.date ? 1 : 0))
  let then: NextBlock | null
  if (blockId === next.block?.id) then = next.then
  else if (next.state !== 'missed') then = next.block
  else if (blockId !== next.then?.id && next.then !== null) then = next.then
  else then = left > 0 ? next.block : null
  return { left, week, day: inWeek ? day : null, then }
}

// What the cache shows until the server answers: `blockId` is done and the next block moved up.
// Done on the block after the next one keeps the next one, and its state: a missed block stays the
// missed card, as it will in the next answer. A block that is not in `next` leaves it untouched.
export function advanceNext(next: Next, blockId: string): Next {
  const isBlock = blockId === next.block?.id
  if (!isBlock && blockId !== next.then?.id) return next
  const day = doneOn(next, blockId)
  const today = day === next.date ? { ...next.today, done: next.today.done + 1 } : next.today
  const { week } = weekWith(next, day)
  if (!isBlock) return { ...next, then: null, today, week }
  const block = next.then
  return {
    ...next,
    block,
    then: null,
    today,
    week,
    move_to: null,
    state: block === null ? 'day_done' : block.task_kind === 'simulation' ? 'simulation' : 'task',
  }
}
