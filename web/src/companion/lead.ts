import type { QueryClient } from '@tanstack/react-query'
import { planKey, reviewKey, todayKey } from '../board/api'
import { dateIn } from '../board/time'
import type { Block, Plan, Review, Today } from '../board/types'
import { archiMoment } from '../calendar/archi'

// What Archi brings up first in his sheet (S40): the review, the report, or today's summary.
export type Lead = { kind: 'review'; count: number } | { kind: 'report'; count: number } | { kind: 'day' } | null

// Today's blocks older than this are not trusted: the anchor never fetches, it only reads.
export const LEAD_FRESH_MS = 300_000

export function pickLead(input: {
  readOnly: boolean
  reviewCount: number | undefined
  unplacedCount: number | undefined
  todayBlocks: Block[] | undefined
}): Lead {
  if (!input.readOnly) {
    if ((input.reviewCount ?? 0) > 0) return { kind: 'review', count: input.reviewCount ?? 0 }
    if ((input.unplacedCount ?? 0) > 0) return { kind: 'report', count: input.unplacedCount ?? 0 }
  }
  // archiMoment is the existing rule for "every block of today is done" (skipped and missed not counted).
  if (
    input.todayBlocks !== undefined &&
    archiMoment({ reviewCount: 0, unplacedCount: 0, todayIsRest: false, todayBlocks: input.todayBlocks, hour: 0 }) === 'dayDone'
  ) {
    return { kind: 'day' }
  }
  return null
}

// How long a cached answer is trusted. `window`: LEAD_FRESH_MS, for today's blocks, which change by
// the minute. `sameDay`: as long as it was read on today's date of the profile's clock, for the
// review and the plan: blocks left from earlier, and tasks that did not fit, wait until someone
// answers them, so after five minutes he would ask "How can I help?" while a review waits (S29
// decision 11). A new day brings a new review, so yesterday's answer is not trusted.
type Freshness = { rule: 'window' } | { rule: 'sameDay'; tz: string }

function fresh(queryClient: QueryClient, key: readonly unknown[], now: number, freshness: Freshness): unknown {
  const state = queryClient.getQueryState(key)
  if (state?.data === undefined) return undefined
  // An invalidated review or plan waits for a refetch that only a watching screen starts: a task
  // skipped or an exam deleted elsewhere may already have answered it.
  if (freshness.rule === 'sameDay' && state.isInvalidated) return undefined
  const trusted =
    freshness.rule === 'window'
      ? now - state.dataUpdatedAt <= LEAD_FRESH_MS
      : dateIn(freshness.tz, new Date(state.dataUpdatedAt)) === dateIn(freshness.tz, new Date(now))
  return trusted ? state.data : undefined
}

// Reads the query cache only: no request, no subscription. `tz` is the profile's timezone.
export function readLead(queryClient: QueryClient, userId: string | null, readOnly: boolean, now: number, tz: string): Lead {
  if (userId === null) return null
  const sameDay: Freshness = { rule: 'sameDay', tz }
  const review = fresh(queryClient, reviewKey(userId), now, sameDay) as Review | undefined
  const plan = fresh(queryClient, planKey(userId), now, sameDay) as Plan | undefined
  const today = fresh(queryClient, todayKey(userId), now, { rule: 'window' }) as Today | undefined
  return pickLead({
    readOnly,
    reviewCount: review?.blocks.filter((b) => b.status === 'planned').length,
    unplacedCount: plan?.unplaced.length,
    todayBlocks: today?.blocks,
  })
}
