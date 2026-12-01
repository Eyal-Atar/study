import { addDays } from '../board/time'

const MINUTE_MS = 60_000

const offsetFormats = new Map<string, Intl.DateTimeFormat>()

function offsetMinutes(ms: number, tz: string): number {
  let format = offsetFormats.get(tz)
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    })
    offsetFormats.set(tz, format)
  }
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(format.formatToParts(ms).find((p) => p.type === type)?.value ?? 0)
  const local = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'))
  return Math.round((local - Math.floor(ms / MINUTE_MS) * MINUTE_MS) / MINUTE_MS)
}

// The instant of a wall-clock date and "HH:MM" in `tz` (two passes, so a clock change is right).
export function instantOf(date: string, time: string, tz: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null
  const guess = Date.parse(`${date}T${time}:00Z`)
  if (Number.isNaN(guess)) return null
  const first = guess - offsetMinutes(guess, tz) * MINUTE_MS
  return guess - offsetMinutes(first, tz) * MINUTE_MS
}

function dateOf(ms: number, tz: string): string {
  const offset = offsetMinutes(ms, tz)
  return new Date(ms + offset * MINUTE_MS).toISOString().slice(0, 10)
}

export interface DayPiece {
  // The local day of the piece, in `tz`.
  date: string
  starts_at: string
  ends_at: string
}

// Busy time cut at every midnight of `tz` (S29 Task 12): one piece per day it covers, so an event of
// several days is drawn in the column of each. One piece when it stays inside a day or ends at midnight.
export function dayPieces(item: { starts_at: string; ends_at: string }, tz: string): DayPiece[] {
  const start = Date.parse(item.starts_at)
  const end = Date.parse(item.ends_at)
  const pieces: DayPiece[] = []
  let from = start
  let date = dateOf(start, tz)
  while (from < end) {
    const following = addDays(date, 1)
    const midnight = instantOf(following, '00:00', tz) ?? end
    const to = Math.min(end, midnight)
    if (to > from) {
      pieces.push({ date, starts_at: new Date(from).toISOString(), ends_at: new Date(to).toISOString() })
      from = to
    }
    // The dates always move on, so the loop ends once a midnight passes the end.
    date = following
  }
  return pieces
}
