import { deviceStorage } from '../theme/theme'

// The morning review opens by itself (S56, Eyal's decision): on the first visit of the study day,
// and only when a past block still waits for an answer. S56 did it on a phone; since S58 (a ruling
// of the manager on Eyal's C2) a computer follows the same rule. The day it was checked is kept on
// this device as YYYY-MM-DD (GET /today's `date`) under archi.reviewOpened.<userId>, checked whether
// the review opened or not, so a later visit, or a block that joins the review later that day, opens
// nothing. When storage throws (or there is none), the copy in this module wins until the page
// reloads (as closure/seen.ts).

type Store = Pick<Storage, 'getItem' | 'setItem'> | null

export function reviewOpenedKey(userId: string): string {
  return `archi.reviewOpened.${userId}`
}

const memory = new Map<string, string>()

export function readReviewOpened(userId: string, storage: Store = deviceStorage()): string | null {
  const kept = memory.get(userId)
  if (kept !== undefined) return kept
  if (storage === null) return null
  try {
    return storage.getItem(reviewOpenedKey(userId))
  } catch {
    return null
  }
}

export function writeReviewOpened(userId: string, date: string, storage: Store = deviceStorage()): void {
  try {
    if (storage === null) throw new Error('no storage')
    storage.setItem(reviewOpenedKey(userId), date)
    memory.delete(userId)
  } catch {
    memory.set(userId, date)
  }
}

export interface AutoOpenInput {
  readOnly: boolean
  // GET /today's date; undefined until it answers.
  today: string | undefined
  // GET /review answered.
  reviewKnown: boolean
  // The planned blocks the review holds.
  reviewCount: number
  // The day the review was last checked on this device.
  lastOpened: string | null
  // Something else is on its way or up: an intent of Archi's, a request to the banner, a Dialog.
  waiting: boolean
}

// 'open': ask the banner to open the row, and mark the day; 'mark': only mark the day (nothing to
// review); 'wait': do nothing yet (or ever, today).
export function shouldAutoOpenReview(input: AutoOpenInput): 'open' | 'mark' | 'wait' {
  const { readOnly, today, reviewKnown, reviewCount, lastOpened, waiting } = input
  if (readOnly || today === undefined || !reviewKnown || waiting) return 'wait'
  if (lastOpened === today) return 'wait'
  return reviewCount > 0 ? 'open' : 'mark'
}
