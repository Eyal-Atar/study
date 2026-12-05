import type { Block } from '../board/types'
import type { Dictionary } from '../i18n/dict'
import type { Locale } from '../i18n/locales'
import { timeOf } from './time'

const DAY_MS = 86_400_000

// Where a block went after "Not now" (final review I1): its new start and its study day.
export interface MovedPlace {
  startsAt: string
  studyDate: string
}

// The defer's answer holds every live block of the task (done ones and other parts too), so the moved
// block is the first planned one of the task that starts at or after the end of the block that was
// deferred: the server places it after that end, today or tomorrow. An answer with no such block (an
// older server, or a fake one) leaves the block GET /next shows after the defer, when it is the same
// task placed after that end. Otherwise where it went is not known: null.
export function movedPlace(
  deferred: Pick<Block, 'task_id' | 'ends_at'>,
  answer: readonly Block[] | undefined,
  after: Block | null | undefined,
): MovedPlace | null {
  const end = Date.parse(deferred.ends_at)
  const isPlace = (b: Block) => b.task_id === deferred.task_id && b.status === 'planned' && Date.parse(b.starts_at) >= end
  const placed = (answer ?? []).filter(isPlace).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  const found = placed[0] ?? (after != null && isPlace(after) ? after : undefined)
  return found === undefined ? null : { startsAt: found.starts_at, studyDate: found.study_date }
}

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS)

// The line under the card: "Moved to 15:00." on the same study day as `today` (GET /next's date when
// it was pressed), "Moved to tomorrow, 09:00." on the day after, and "Moved to later." when the place is
// not known or further away (a time alone would name the wrong day).
export function movedText(t: Dictionary, place: MovedPlace | null, today: string, locale: Locale, tz: string): string {
  if (place === null) return t.next.moved
  const time = timeOf(place.startsAt, locale, tz)
  const ahead = days(today, place.studyDate)
  if (ahead === 0) return t.next.movedTo(time)
  if (ahead === 1) return t.next.movedTomorrow(time)
  return t.next.moved
}
