import type { QueryClient } from '@tanstack/react-query'
import { planKey, reviewKey, todayKey } from '../board/api'
import type { Block, Plan, Review, Today } from '../board/types'
import { archiMoment } from '../calendar/archi'

// What Archi brings up first in his sheet (S40): the review, the report, or today's summary.
export type Lead = { kind: 'review'; count: number } | { kind: 'report'; count: number } | { kind: 'day' } | null

// A cached answer older than this is not trusted: the anchor never fetches, it only reads.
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

function fresh(queryClient: QueryClient, key: readonly unknown[], now: number): unknown {
  const state = queryClient.getQueryState(key)
  if (state?.data === undefined || now - state.dataUpdatedAt > LEAD_FRESH_MS) return undefined
  return state.data
}

// Reads the query cache only: no request, no subscription.
export function readLead(queryClient: QueryClient, userId: string | null, readOnly: boolean, now: number): Lead {
  if (userId === null) return null
  const review = fresh(queryClient, reviewKey(userId), now) as Review | undefined
  const plan = fresh(queryClient, planKey(userId), now) as Plan | undefined
  const today = fresh(queryClient, todayKey(userId), now) as Today | undefined
  return pickLead({
    readOnly,
    reviewCount: review?.blocks.filter((b) => b.status === 'planned').length,
    unplacedCount: plan?.unplaced.length,
    todayBlocks: today?.blocks,
  })
}
