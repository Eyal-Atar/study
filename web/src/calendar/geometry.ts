import type { BusyItem } from '../availability/types'
import { addDays, dateIn } from '../board/time'
import type { Block } from '../board/types'
import { dayPieces } from './busyTime'
import type { CalendarView } from './calendarUrl'

// Minutes from midnight of the column's day. endMin goes up to 1560 (26:00): a block just after
// midnight belongs to the day it was planned for, and hangs below that column's midnight.
export interface GridSpan {
  startMin: number
  endMin: number
}

export const HOUR_PX = { desktop: 48, phone: 60 } as const

const MAX_END = 1560
const DEFAULT_SPAN: GridSpan = { startMin: 480, endMin: 1320 }

const dateParts = new Map<string, Intl.DateTimeFormat>()

function partsFormat(tz: string): Intl.DateTimeFormat {
  let format = dateParts.get(tz)
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    dateParts.set(tz, format)
  }
  return format
}

function wallClock(at: number, tz: string): { date: string; minutes: number; utcLike: number } {
  const values: Record<string, number> = {}
  for (const part of partsFormat(tz).formatToParts(new Date(at))) {
    if (part.type !== 'literal') values[part.type] = Number(part.value)
  }
  const [y = 0, mo = 1, d = 1, h = 0, mi = 0] = [values.year, values.month, values.day, values.hour, values.minute]
  const date = `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return { date, minutes: h * 60 + mi, utcLike: Date.UTC(y, mo - 1, d, h, mi) }
}

function dayNumber(date: string): number {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

// The minutes from midnight of `columnDate` to the wall clock of `iso` in `tz`: just after midnight
// of the next day gives more than 1440. The wall clock, not the elapsed time, so across a clock change
// 10:00 local is 600 whatever the date.
export function localMinutes(iso: string, columnDate: string, tz: string): number {
  const wall = wallClock(Date.parse(iso), tz)
  return (dayNumber(wall.date) - dayNumber(columnDate)) * 1440 + wall.minutes
}

function clockMinutes(time: string): number {
  const [h = 0, m = 0] = time.split(':').map(Number)
  return h * 60 + m
}

export function gridSpan(input: {
  days: string[]
  // What a block needs to stretch the span: also given for a block of a draft (S59).
  blocks: Pick<Block, 'study_date' | 'starts_at' | 'ends_at'>[]
  busy: BusyItem[]
  wake: string | null
  sleep: string | null
  tz: string
}): GridSpan {
  const { days, blocks, busy, wake, sleep, tz } = input
  const starts: number[] = []
  const ends: number[] = []
  for (const block of blocks) {
    if (!days.includes(block.study_date)) continue
    starts.push(localMinutes(block.starts_at, block.study_date, tz))
    ends.push(localMinutes(block.ends_at, block.study_date, tz))
  }
  if (wake === null && sleep === null && starts.length === 0) return { ...DEFAULT_SPAN }
  const wakeMin = wake === null ? DEFAULT_SPAN.startMin : clockMinutes(wake)
  let sleepMin = sleep === null ? DEFAULT_SPAN.endMin : clockMinutes(sleep)
  // A sleep time before the wake time is after midnight.
  if (sleepMin <= wakeMin) sleepMin += 1440
  const baseStart = Math.floor(Math.min(wakeMin, ...starts) / 60) * 60
  const base = { startMin: baseStart, endMin: Math.max(Math.min(MAX_END, Math.ceil(Math.max(sleepMin, ...ends) / 60) * 60), baseStart + 60) }
  // Busy items are placed against the span of wake, sleep and blocks; only then do they stretch it. The
  // tail of the night before hangs under the column before and never pulls the start up.
  for (const item of busy) {
    const placed = placeBusy(item, days, base, tz)
    if (placed === null) continue
    if (!placed.tail) starts.push(placed.startMin)
    if (!placed.tail || placed.date !== placed.ownDate) ends.push(placed.endMin)
  }
  const startMin = Math.floor(Math.min(base.startMin, ...starts) / 60) * 60
  const endMin = Math.min(MAX_END, Math.ceil(Math.max(base.endMin, ...ends) / 60) * 60)
  return { startMin, endMin: Math.max(endMin, startMin + 60) }
}

interface Placed {
  date: string
  ownDate: string
  startMin: number
  endMin: number
  // The item starts before the span, where the span of the column before still reaches.
  tail: boolean
}

// Where a busy item goes, not yet clipped: the column of its start, or, early in the morning when the
// column before hangs below its midnight up to the item and is one of the days, that column.
function placeBusy(item: BusyItem, days: string[], span: GridSpan, tz: string): Placed | null {
  const ownDate = dateIn(tz, new Date(item.starts_at))
  const startMin = localMinutes(item.starts_at, ownDate, tz)
  const endMin = localMinutes(item.ends_at, ownDate, tz)
  const tail = startMin < span.startMin && span.endMin > 1440 && startMin + 1440 < span.endMin
  if (tail) {
    const before = addDays(ownDate, -1)
    if (days.includes(before)) return { date: before, ownDate, startMin: startMin + 1440, endMin: endMin + 1440, tail }
  }
  if (!days.includes(ownDate)) return null
  return { date: ownDate, ownDate, startMin, endMin, tail }
}

export interface BusyPlace {
  date: string
  startMin: number
  endMin: number
}

// The columns a busy item is drawn in, clipped to the span; none when it is outside the days or the span.
// It is cut at every midnight first (S29 Task 12), so an event of several days is drawn in each day's
// column. A piece in the early morning hangs under the column before, as far as that column reaches,
// and what is left of it goes to its own column; pieces that meet in one column are drawn as one.
export function busyColumns(item: BusyItem, days: string[], span: GridSpan, tz: string): BusyPlace[] {
  const places: BusyPlace[] = []
  function put(date: string, startMin: number, endMin: number) {
    const start = Math.max(startMin, span.startMin)
    const end = Math.min(endMin, span.endMin)
    if (end <= start) return
    const last = places.at(-1)
    if (last?.date === date && last.endMin === start) last.endMin = end
    else places.push({ date, startMin: start, endMin: end })
  }
  for (const piece of dayPieces(item, tz)) {
    const placed = placeBusy({ ...item, starts_at: piece.starts_at, ends_at: piece.ends_at }, days, span, tz)
    if (placed === null) continue
    put(placed.date, placed.startMin, placed.endMin)
    // The rest of a piece that hangs under the column before, past where that column ends.
    if (placed.date !== placed.ownDate && placed.endMin > span.endMin && days.includes(placed.ownDate)) {
      put(placed.ownDate, span.endMin - 1440, placed.endMin - 1440)
    }
  }
  return places
}

export function toPx(min: number, span: GridSpan, hourPx: number): number {
  return ((min - span.startMin) / 60) * hourPx
}

// How a title fits its block (decision 5): one line, cut at its end, in the day and in the week
// (S58: two lines in the week broke words in the middle), and the meta line (time, kind, state) only
// when there is room. In the week that is from 32px, so a block of 45 minutes (33px) has its time.
export function titleLines(heightPx: number, view: CalendarView): { lines: 1; meta: boolean } {
  if (view === 'day') return { lines: 1, meta: heightPx >= 38 }
  return { lines: 1, meta: heightPx >= 32 }
}

// The check of a block is 44px high (design language 5.8, BlockCheck).
export const CHECK_PX = 44

// How far past the block's outer edges the check may reach: the free space above and below it, which
// TimeGrid measures (half the gap to a neighbour, whose own check may reach into the other half).
export interface CheckReach {
  up: number
  down: number
}

// How far the check of a block shorter than CHECK_FITS reaches past its edges: what is missing of the
// 44px, half on each side, and where one side has no room, as much as there is on the other. Between two
// neighbours it is less than 44px: the block's own height and the gaps (design language 12).
export function checkReach(height: number, room: CheckReach): CheckReach {
  const missing = Math.max(0, CHECK_PX - height)
  let up = Math.min(room.up, missing / 2)
  const down = Math.min(room.down, missing - up)
  up = Math.min(room.up, missing - down)
  return { up, down }
}
