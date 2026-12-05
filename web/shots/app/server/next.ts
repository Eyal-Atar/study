import type { Block, DeferResult, Plan, RescheduleResult } from '../../../src/board/types'
import type { Next, NextBlock } from '../../../src/daily/types'
import { TODAY } from '../../clock.ts'
import type { ShotContext } from './index.ts'

// The main screen of the daily screens (W04): GET /next of Tuesday 24 Nov at 11:25 in Jerusalem, with the block of the
// canvas (Main.dc.html). The canvas writes "Practice shortest paths" in English, but a task's title is the student's own
// content and the AI writes it in Hebrew, so the fixture is Hebrew in both languages of the frame. Flags (scene.data):
//   long-title   a title of three lines at the smaller size
//   long-block   the block is 90 minutes long: the focus screen reads 1:30:00
//   last-block   the block is the last of the day (two of three done, nothing after it): the done view has one button
//   many         ten blocks today: the count is written in words, with no dots
//   simulation   the block is a full practice exam (state 'simulation')
//   missed       the 09:00 block went by without a mark and still fits today, at 18:00 (state 'missed')
//   missed-full  the same, with no room left today (move_to is null)
//   day-done     nothing is left today (state 'day_done')
//   evening      the day calendar late in the day (the scene's clock is 20:10): the blocks of 16:00 and 17:15 are done,
//                the block of 20:00 is the next one, and after it comes a block of 20 minutes at 21:00
// The day calendar (/calendar, W04 Task 12) reads the week from GET /plan, and there the next block is at 16:00:
// the day of the canvas (Calendar.dc.html), with a block that was done at 09:00 before it. With 'missed' the 09:00
// block is the one that went by, and the done one is at 10:15. A scene in state 'empty' has a week with nothing on it.

// Jerusalem is UTC+2 in November: a wall-clock time of TODAY as an ISO instant.
const at = (hours: number, minutes = 0) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + ((hours - 2) * 60 + minutes) * 60_000).toISOString()
const day = (offset: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)

const LONG = 'תרגול: תכנון דינמי, בעיית התרמיל ותת-מחרוזת משותפת ארוכה ביותר'

function block(overrides: Partial<NextBlock> = {}): NextBlock {
  return {
    id: 'n1',
    task_id: 'task-n1',
    exam_id: 'e2',
    exam_name: 'אלגוריתמים',
    exam_color_index: 1,
    task_title: 'לתרגל מסלולים קצרים',
    task_kind: 'practice',
    starts_at: at(12),
    ends_at: at(12, 45),
    study_date: TODAY,
    part_index: 1,
    part_count: 1,
    pinned: false,
    status: 'planned',
    state: 'upcoming',
    why: { code: 'phase_practice' },
    task_optional: false,
    minutes: 45,
    days_to_exam: 51,
    ...overrides,
  }
}

const THEN = block({ id: 'n2', task_id: 'task-n2', task_title: 'חזרה: עצי חיפוש', task_kind: 'review', starts_at: at(17, 30), ends_at: at(18, 30), minutes: 60, why: null })

// Sunday 22 to Saturday 28 Nov: three things done on Sunday, two on Monday, none yet today.
function week(doneToday: number): Next['week'] {
  const done = [3, 2, doneToday, 0, 0, 0, 0]
  return { days: done.map((count, index) => ({ date: day(index - 2), done: count })), done: done.reduce((sum, count) => sum + count, 0) }
}

function nextOf(has: (flag: string) => boolean): Next {
  const base: Next = { state: 'task', date: TODAY, block: block(), then: THEN, move_to: null, today: { total: 3, done: 0 }, week: week(0) }
  if (has('day-done')) return { ...base, state: 'day_done', block: null, then: null, today: { total: 3, done: 3 }, week: week(3) }
  if (has('missed') || has('missed-full')) {
    const missed = block({ id: 'n0', task_id: 'task-n0', starts_at: at(9), ends_at: at(9, 45), state: 'overdue' })
    return { ...base, state: 'missed', block: missed, then: block(), move_to: has('missed-full') ? null : at(18) }
  }
  if (has('simulation')) {
    const exam = block({ task_title: 'סימולציה: מועד א׳ 2025', task_kind: 'simulation', ends_at: at(15), minutes: 180, why: { code: 'simulation_spread' } })
    return { ...base, state: 'simulation', block: exam }
  }
  if (has('last-block')) return { ...base, then: null, today: { total: 3, done: 2 }, week: week(2) }
  if (has('long-block')) return { ...base, block: block({ ends_at: at(13, 30), minutes: 90 }) }
  if (has('long-title')) return { ...base, block: block({ task_title: LONG }) }
  if (has('many')) return { ...base, today: { total: 10, done: 0 } }
  return base
}

// The week of the day calendar, Sunday 22 to Saturday 28 Nov: Sunday and Monday are all done, today has the day of
// the canvas, and the days after it have a block or two. Saturday is free.
const CALENDAR_NEXT = block({ starts_at: at(16), ends_at: at(16, 45) })

function planned(id: string, offset: number, hours: number, minutes: number, length: number, overrides: Partial<Block> = {}): Block {
  const start = Date.parse(at(hours, minutes)) + offset * 86_400_000
  // A block of GET /plan may carry the two extra fields of GET /next: the screens read neither from it.
  return {
    ...block(),
    id,
    task_id: `task-${id}`,
    why: null,
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + length * 60_000).toISOString(),
    study_date: day(offset),
    ...overrides,
  }
}

const DONE = { status: 'done', state: 'done' } as const
const PROBABILITY = { exam_id: 'e1', exam_name: 'הסתברות', exam_color_index: 0 } as const
const CALENDAR_EVENING = planned('c-evening', 0, 20, 0, 30, { ...PROBABILITY, task_title: 'לעבור על תרגול 7', task_kind: 'review' })

function calendarBlocks(missed: boolean, evening: boolean): Block[] {
  const morning = missed
    ? [
        planned('n0', 0, 9, 0, 45, { state: 'overdue' }),
        planned('c-done', 0, 10, 15, 30, { ...DONE, ...PROBABILITY, task_title: 'לקרוא את שקפי הרצאה 8', task_kind: 'learn' }),
      ]
    : [planned('c-done', 0, 9, 0, 45, { ...DONE, ...PROBABILITY, task_title: 'לקרוא את שקפי הרצאה 8', task_kind: 'learn' })]
  // In the evening what was planned for the afternoon is done.
  const afternoon = evening ? DONE : {}
  return [
    planned('c-sun-1', -2, 10, 0, 60, { ...DONE, task_title: 'פרק 3: גרפים', task_kind: 'learn' }),
    planned('c-sun-2', -2, 16, 0, 45, { ...DONE, ...PROBABILITY, task_title: 'תרגול: התפלגות בינומית' }),
    planned('c-mon-1', -1, 11, 0, 45, { ...DONE, task_title: 'תרגול: BFS ו-DFS' }),
    ...morning,
    { ...CALENDAR_NEXT, ...afternoon },
    // A long name in half an hour: one line, cut at its own end.
    planned('c-long', 0, 17, 15, 30, { ...PROBABILITY, ...afternoon, task_title: LONG }),
    CALENDAR_EVENING,
    // 20 minutes: drawn as high as half an hour, so its title is whole.
    ...(evening ? [planned('c-short', 0, 21, 0, 20, { task_title: 'שינון: הגדרות של גרפים', task_kind: 'review' })] : []),
    planned('c-wed', 1, 10, 0, 60, { task_title: 'חזרה: עצי חיפוש', task_kind: 'review' }),
    planned('c-thu', 2, 18, 0, 90, { ...PROBABILITY, task_title: 'סימולציה קצרה: משתנים מקריים' }),
    planned('c-fri', 3, 9, 30, 45, { task_title: 'לתרגל זרימה ברשתות' }),
  ]
}

function calendarRoutes({ scene, has, fake }: ShotContext): void {
  const empty = scene.state === 'empty'
  const blocks = empty ? [] : calendarBlocks(has('missed'), has('evening'))
  // Busy from the student's own calendar, with no name: 12:00 to 14:00 today.
  const busy: Plan['busy'] = empty ? [] : [{ source: 'event', id: 'ev-busy', title: null, kind: null, starts_at: at(12), ends_at: at(14) }]
  const base = nextOf(has)
  const nextNow: Next = empty
    ? { ...base, state: 'day_done', block: null, then: null, today: { total: 0, done: 0 } }
    : has('missed')
      ? base
      : has('evening')
        ? { ...base, block: { ...CALENDAR_EVENING, minutes: 30, days_to_exam: 30 }, then: null, today: { total: 5, done: 3 }, week: week(3) }
        : { ...base, block: CALENDAR_NEXT, then: null, today: { total: 4, done: 1 }, week: week(1) }
  fake
    .on('GET /next', () => nextNow)
    // Without a range the server shows seven days from today (the list of the week, Task 13).
    .on({ method: 'GET', path: /^\/plan(\?.*)?$/ }, (call: { path: string }): Plan => {
      const params = new URLSearchParams(call.path.split('?')[1] ?? '')
      const from = params.get('from') ?? TODAY
      const to = params.get('to') ?? day(6)
      return {
        from,
        to,
        blocks: blocks.filter((b) => b.study_date >= from && b.study_date <= to),
        unplaced: [],
        undo: null,
        busy: busy.filter(() => from <= TODAY && TODAY <= to),
      }
    })
}

export function nextRoutes(ctx: ShotContext): void {
  const { scene, has, fake } = ctx
  if (scene.route !== '/' && scene.route !== '/focus/:blockId' && scene.route !== '/calendar') return
  fake
    .on('GET /next', () => nextOf(has))
    // Done on the focus screen (W04 Task 10): the server takes it; the screen has already moved on.
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, () => ({}))
    // "Not now": the block moved to right after its own end, 12:45 (the place the server finds when nothing else is
    // left today), and the answer holds it; the screen asks again what is next and says where it went.
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/defer$/ }, (): DeferResult => {
      const moved = nextOf(has).block ?? block()
      const minutes = Date.parse(moved.ends_at) - Date.parse(moved.starts_at)
      return { blocks: [{ ...moved, starts_at: moved.ends_at, ends_at: new Date(Date.parse(moved.ends_at) + minutes).toISOString() }], version_id: 'v-defer-1' }
    })
    // "Move it" and "Tomorrow" on the missed card: the same answer shape as a defer.
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/reschedule$/ }, (): RescheduleResult => ({ blocks: [], version_id: 'v-reschedule-1' }))
  if (scene.route === '/calendar') calendarRoutes(ctx)
}
