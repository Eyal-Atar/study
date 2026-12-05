import type { DeferResult, RescheduleResult } from '../../../src/board/types'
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

export function nextRoutes(ctx: ShotContext): void {
  const { scene, has, fake } = ctx
  if (scene.route !== '/next' && !scene.route.startsWith('/next/')) return
  fake
    .on('GET /next', () => nextOf(has))
    // Done on the focus screen (W04 Task 10): the server takes it; the screen has already moved on.
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, () => ({}))
    // "Not now": the block moved; the screen asks again what is next.
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/defer$/ }, (): DeferResult => ({ blocks: [], version_id: 'v-defer-1' }))
    // "Move it" and "Tomorrow" on the missed card: the same answer shape as a defer.
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/reschedule$/ }, (): RescheduleResult => ({ blocks: [], version_id: 'v-reschedule-1' }))
}
