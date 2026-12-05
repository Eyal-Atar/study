// The geometry of the day view (W04 Task 12), in the numbers of the canvas (Calendar.dc.html). Pure:
// hours in, pixels out. A time is a number of hours from the midnight that opens the day (16.75 is
// 16:45), so an item that runs past midnight simply counts on past 24.

/** The height of one hour, in pixels. */
export const HOUR = 54
// The day opens at 08:00 unless something is earlier, and never shows fewer than ten hours.
const FIRST_HOUR = 8
const MIN_ROWS = 10
// The mark of "now" is a 12px dot: its middle sits on the time.
const NOW_MARK = 12
// The lowest box that holds one line of a title: the height of half an hour on the canvas.
const MIN_BOX = 24

export interface Span {
  start: number
  end: number
}

export interface DayGrid {
  /** The hour of the first line. */
  first: number
  rows: number
  /** rows times HOUR. */
  height: number
  /** The hour written at each line, 0 to 23. */
  hours: number[]
}

// The hours a day draws: from the earlier of 08:00 and the hour its first item starts in, to the end
// of its last item rounded up to the hour, and ten rows at least. On today the hour of now (`now`,
// in hours) is one of them too, with a whole row under it: the mark of "now" is always drawn, before
// the first item and after the last one alike.
export function dayGrid(spans: readonly Span[], now?: number): DayGrid {
  const starts = spans.map((span) => Math.floor(span.start))
  const ends = spans.map((span) => Math.ceil(span.end))
  if (now !== undefined) {
    starts.push(Math.floor(now))
    ends.push(Math.floor(now) + 1)
  }
  const first = Math.max(0, Math.min(FIRST_HOUR, ...starts))
  const last = Math.max(first, ...ends)
  const rows = Math.max(MIN_ROWS, last - first)
  return { first, rows, height: rows * HOUR, hours: Array.from({ length: rows }, (_, index) => (first + index) % 24) }
}

export interface Box {
  top: number
  height: number
  /** High enough (38px) for a second line under the title. */
  tall: boolean
}

// The box of an item: 1px under the line of its start, and 3px short of its length, so two items in
// a row keep a gap between them. Never lower than MIN_BOX: an item under 25 minutes is drawn as
// high as half an hour, or its title would be cut.
export function boxOf(span: Span, first: number): Box {
  const height = Math.max(MIN_BOX, Math.round((span.end - span.start) * HOUR) - 3)
  return { top: Math.round((span.start - first) * HOUR + 1), height, tall: height >= 38 }
}

// Where the mark of "now" starts, or null when now is outside the hours that are drawn.
export function nowTop(hour: number, grid: Pick<DayGrid, 'first' | 'rows'>): number | null {
  if (hour < grid.first || hour > grid.first + grid.rows) return null
  return Math.round((hour - grid.first) * HOUR) - NOW_MARK / 2
}

// Where the page stands when a day opens. `at` is how far down the page the thing to see is (the
// mark of "now" on today, the first item on another day), `windowHeight` the height of the window.
// When it is in the first window with three hours drawn under it, the page stays where it is (null),
// and the date and the days stay in sight. Otherwise (what comes next would be below the window) the
// page moves so that it stands an hour under the top of the window, as the canvas draws now.
export function openingScroll(at: number, windowHeight: number): number | null {
  if (at + 3 * HOUR <= windowHeight) return null
  return at - HOUR
}

const parts = new Map<string, Intl.DateTimeFormat>()

function wallClock(at: Date, tz: string): { date: string; hours: number } {
  let format = parts.get(tz)
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    parts.set(tz, format)
  }
  const read: Record<string, string> = {}
  for (const part of format.formatToParts(at)) read[part.type] = part.value
  return { date: `${read.year ?? ''}-${read.month ?? ''}-${read.day ?? ''}`, hours: Number(read.hour) + Number(read.minute) / 60 }
}

const DAY_MS = 86_400_000

// An instant as hours from the midnight that opens `date` ('YYYY-MM-DD') on the wall clock of `tz`.
// Read from the wall clock and not from the length of the day, so a day the clock changes on still
// puts 16:00 at 16.
export function hoursOf(at: string | Date, date: string, tz: string): number {
  const wall = wallClock(typeof at === 'string' ? new Date(at) : at, tz)
  const days = Math.round((Date.parse(`${wall.date}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS)
  return days * 24 + wall.hours
}
