import type { BusyItem, FreeTimeResponse } from '../../../src/availability/types'
import type { Block, CompleteResult, Plan, ReplanPreview, Review, Today } from '../../../src/board/types'
import type { SplitOffer, SplitOffers } from '../../../src/calendar/splitOffers'
import { addDays } from '../../../src/exam/dates'
import type { Exam } from '../../../src/onboarding/types'
import { NOW_ISO, TODAY } from '../../clock.ts'
import { exam } from './exams.ts'
import { meOf } from './me.ts'
import { PROGRESS } from './progress.ts'
import type { ShotContext } from './index.ts'

// The calendar of the binding prototype (docs/design/prototype/all-screens.html, its sample data), as the S45 harness
// had it: the week Sun 22 - Sat 28 Nov 2026, today Tue 24 Nov (TODAY), now 11:25 in Jerusalem (NOW_ISO); four exams,
// 18 blocks, work shifts and two classes, and a wedding on Thursday 19:00-23:00. Flags (scene.data):
//   review   the Monday 14:00 block (b4) went by without a mark: GET /review has it
//   report   one task did not fit: GET /plan has it unplaced, and the replan preview says why
//   empty    no block and no busy time (also the state 'empty')
//   break    today's first block is 09:45-11:15 and done: 90 minutes in a row that ended 10 minutes ago
//   split    the 17:30 practice block of today (b8) has a split offer
//   closure  (with server/closure.ts) the exams in their closure states: e1 sat today and e3 waits for its retake, so
//            their blocks after today are gone

// The exams of the prototype; their names are user content in Hebrew.
const EXAMS: Exam[] = [
  exam({ id: 'e1', name: 'הסתברות', exam_date: '2026-12-16', difficulty: 4, color_index: 0 }),
  exam({ id: 'e2', name: 'אלגוריתמים', exam_date: '2026-12-27', difficulty: 4, color_index: 1 }),
  exam({ id: 'e3', name: 'שפת C', exam_date: '2027-01-11', difficulty: 3, color_index: 2 }),
  exam({ id: 'e4', name: 'אלגברה לינארית 2', exam_date: '2027-01-18', difficulty: 3, color_index: 3 }),
]

// The first day of the prototype's week: Sunday 22 Nov, two days before TODAY.
const SUNDAY = addDays(TODAY, -2)
const dateOf = (day: number) => addDays(SUNDAY, day)
// Jerusalem is UTC+2 in November.
const OFFSET_MIN = 120

// A wall-clock time in Jerusalem (minutes after midnight) of a day of the week, as an ISO instant.
export function at(day: number, minutes: number): string {
  return new Date(Date.parse(`${dateOf(day)}T00:00:00Z`) + (minutes - OFFSET_MIN) * 60_000).toISOString()
}

// The study date (Jerusalem) of an instant.
function dateOfInstant(iso: string): string {
  return new Date(Date.parse(iso) + OFFSET_MIN * 60_000).toISOString().slice(0, 10)
}

const LONG = 'תרגול: תכנון דינמי, בעיית התרמיל ותת-מחרוזת משותפת ארוכה ביותר'
type Kind = Block['task_kind']
// day (0 = Sunday), start (minutes), length, exam (5: חדו״א 1, not one of the four), kind, title, done: the
// prototype's BL, in order. The id of a block is b<index>: b6 is today's 10:00 review, b7 the next block (12:00),
// b8 today's 17:30 practice.
const BL: [number, number, number, number, Kind, string, 0 | 1][] = [
  [0, 540, 90, 1, 'learn', 'למידה: משתנים מקריים', 1],
  [0, 660, 60, 2, 'practice', 'תרגול: עצי חיפוש', 1],
  [0, 1050, 60, 3, 'review', 'חזרה: מצביעים', 1],
  [1, 540, 90, 2, 'learn', 'למידה: מיון מהיר', 1],
  [1, 840, 90, 1, 'practice', 'תרגול: נורמלית', 0],
  [1, 1140, 60, 4, 'learn', 'Eigenvalues and eigenvectors', 1],
  [2, 600, 90, 1, 'review', 'חזרה: תוחלת ושונות', 1],
  [2, 720, 60, 2, 'learn', 'למידה: גרפים ו-BFS', 0],
  [2, 1050, 90, 3, 'practice', 'תרגול: malloc ו-free', 0],
  [2, 1200, 45, 4, 'review', 'Review: vector spaces', 0],
  [3, 540, 60, 3, 'learn', 'למידה: מבנים', 0],
  [3, 840, 90, 1, 'simulation', 'סימולציה: מועד א׳ 2025', 0],
  [3, 1140, 60, 2, 'practice', LONG, 0],
  [4, 600, 90, 2, 'practice', 'תרגול: דייקסטרה', 0],
  [4, 780, 60, 4, 'learn', 'Diagonalization', 0],
  // The prototype has it on Thu 18:30; the wedding (Thu 19:00-23:00) took it to Fri 11:00.
  [5, 660, 60, 1, 'review', 'חזרה: הסתברות מותנית', 0],
  [5, 600, 60, 3, 'review', 'חזרה: קבצים', 0],
  [5, 720, 60, 5, 'learn', 'למידה: גבולות ורציפות', 0],
  // S47: the plan's own rounds, to see the short blocks of the grid. b18 is an extra recall with its reason (Tue 08:30, 20
  // minutes), b19 a final review (Tue 21:00), b20 a block of 30 minutes (Thu 08:30), b21 a recall of 20 minutes that sits
  // right before the next block (b21 and b22, Fri 14:00, only with the 'adjacent' flag).
  [2, 510, 20, 1, 'recall', 'שליפה: הסתברות מותנית', 0],
  [2, 1260, 45, 3, 'final_review', 'חזרה מסכמת: שפת C', 0],
  [4, 510, 30, 2, 'review', 'חזרה: עצי חיפוש', 0],
]

// The two blocks of the 'adjacent' scene: a recall of 20 minutes that ends where the next block starts (b21, b22).
// Only there, since the neighbour leaves it less than the 24px that axe asks of a target on its own.
const ADJACENT: typeof BL = [
  [5, 840, 20, 2, 'recall', 'שליפה: גרפים', 0],
  [5, 860, 60, 2, 'practice', 'תרגול: גרפים', 0],
]

// What the API adds to a block of the rounds: why it is on its day, and whether its task is extra.
const ROUND_EXTRAS: Record<number, Pick<Block, 'why' | 'task_optional'>> = {
  18: { why: { code: 'recall_round', round: 2, days: 5 }, task_optional: true },
  19: { why: { code: 'phase_final' }, task_optional: false },
  21: { why: { code: 'recall_round', round: 1, days: 2 }, task_optional: false },
}

const REVIEW_INDEX = 4

// Exam 5 of the prototype: its one block is on Friday. It is not in GET /exams (the prototype lists four exams).
const E5 = { id: 'e5', name: 'חדו״א 1', color_index: 4 }

// The state the server gives a block at `now` (api/app/services/plan_views.py, block_state): by status, and a planned
// block is overdue once it ended, in_progress while it runs, upcoming before.
function stateAt(b: Block, now: number): Block['state'] {
  if (b.status !== 'planned') return b.status
  if (Date.parse(b.ends_at) <= now) return 'overdue'
  if (Date.parse(b.starts_at) <= now) return 'in_progress'
  return 'upcoming'
}

// The first plan of the student of the onboarding scenes (S59): the blocks of their two exams that start after now,
// so the first of them is today (12:00). The draft of a running build job is the part of it on the first two days,
// today and tomorrow (server/onboarding.ts).
export function firstPlanBlocks(): Block[] {
  const now = Date.parse(NOW_ISO)
  return buildBlocks(false).filter((b) => (b.exam_id === 'e1' || b.exam_id === 'e2') && Date.parse(b.starts_at) > now)
}

function buildBlocks(review: boolean, adjacent = false): Block[] {
  return (adjacent ? [...BL, ...ADJACENT] : BL).map(([day, start, length, examNo, kind, title, done], i) => {
    const e = examNo === 5 ? E5 : EXAMS[examNo - 1]
    if (e === undefined) throw new Error(`no exam ${String(examNo)}`)
    // A block of an earlier day that went by without a mark is missed, but the one the morning review asks about.
    const status: Block['status'] = done === 1 ? 'done' : day < 2 && !(review && i === REVIEW_INDEX) ? 'missed' : 'planned'
    return {
      id: `b${String(i)}`,
      task_id: `task-b${String(i)}`,
      exam_id: e.id,
      exam_name: e.name,
      exam_color_index: e.color_index,
      task_title: title,
      task_kind: kind,
      starts_at: at(day, start),
      ends_at: at(day, start + length),
      study_date: dateOf(day),
      part_index: 1,
      part_count: 1,
      pinned: false,
      status,
      // Set from the scene's clock in calendarRoutes.
      state: 'upcoming',
      ...ROUND_EXTRAS[i],
    }
  })
}

// The weekly commitments of the week and the event, as GET /plan and GET /today carry them.
const BUSY: BusyItem[] = [
  { source: 'commitment', id: 'cm-work-0', title: 'משמרת עבודה', kind: 'work', starts_at: at(0, 840), ends_at: at(0, 1020) },
  { source: 'commitment', id: 'cm-work-2', title: 'משמרת עבודה', kind: 'work', starts_at: at(2, 840), ends_at: at(2, 1020) },
  { source: 'commitment', id: 'cm-class-3', title: 'הרצאה: אלגוריתמים', kind: 'class', starts_at: at(3, 600), ends_at: at(3, 720) },
  { source: 'commitment', id: 'cm-class-4', title: 'תרגול: הסתברות', kind: 'class', starts_at: at(4, 960), ends_at: at(4, 1080) },
  { source: 'event', id: 'ev-wedding', title: 'חתונה של נועה', kind: null, starts_at: at(4, 1140), ends_at: at(4, 1380) },
]

const minutesOf = (b: Pick<Block, 'starts_at' | 'ends_at'>) => (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60_000

function splitOffer(b: Block): SplitOffer {
  const part = (day: number, start: number, minutes: number) => ({ starts_at: at(day, start), ends_at: at(day, start + minutes), minutes })
  return {
    task_id: b.task_id,
    exam_id: b.exam_id,
    task_title: b.task_title,
    task_kind: b.task_kind,
    deferrals: 3,
    block: { id: b.id, starts_at: b.starts_at, ends_at: b.ends_at, minutes: minutesOf(b) },
    bite_minutes: 30,
    split_minutes: minutesOf(b),
    // The first part at the block's own start; the others in free time: Tue 19:15 and Wed 16:00.
    parts: [part(2, 1050, 30), part(2, 1155, 30), part(3, 960, 30)],
    basis: 'basis-split-1',
  }
}

// The calendar and the focus screen. Registered after the other modules, so its /plan, /exams and /me win there.
export function calendarRoutes(ctx: ShotContext): void {
  const { scene, has, fake } = ctx
  // 'job-draft' (S59): an onboarding scene that ends on the calendar.
  if (scene.route !== '/calendar' && scene.route !== '/focus/:blockId' && !has('job-draft')) return
  const empty = has('empty') || scene.state === 'empty'
  // S59: the calendar of a plan that is still being built has no block, and gets the first plan once the job is done
  // (ctx.state.planBuilt, set by server/onboarding.ts).
  const building = has('job-draft')
  const built = () => !building || ctx.state.planBuilt
  let blocks = empty ? [] : building ? firstPlanBlocks() : buildBlocks(has('review'), has('adjacent'))
  // An exam that was sat today or waits for its retake has no study blocks after today; e5 is another course in the
  // closure world (server/closure.ts), so its block goes too.
  if (has('closure')) blocks = blocks.filter((b) => !(['e1', 'e3', 'e5'].includes(b.exam_id) && b.study_date > TODAY))
  if (has('break')) blocks = blocks.map((b) => (b.id === 'b6' ? { ...b, starts_at: at(2, 585), ends_at: at(2, 675) } : b))
  const now = Date.parse(scene.clock ?? NOW_ISO)
  blocks = blocks.map((b) => ({ ...b, state: stateAt(b, now) }))
  const unplaced: Plan['unplaced'] = has('report')
    ? [{ task_id: 'task-sim-b', exam_id: 'e1', exam_color_index: 0, title: 'סימולציה: מועד ב׳ 2025', minutes: 90 }]
    : []
  const busyIn = (from: string, to: string) =>
    empty ? [] : BUSY.filter((b) => dateOfInstant(b.starts_at) >= from && dateOfInstant(b.starts_at) <= to)
  let doneToday = false

  function today(): Today {
    const mine = built() ? blocks.filter((b) => b.study_date === TODAY) : []
    return {
      date: TODAY,
      blocks: mine,
      planned_minutes: mine.filter((b) => b.status === 'planned').reduce((sum, b) => sum + minutesOf(b), 0),
      done_minutes: mine.filter((b) => b.status === 'done').reduce((sum, b) => sum + minutesOf(b), 0),
      // The waking hours of the profile below: 08:00-23:00.
      day_starts_at: at(2, 480),
      day_ends_at: at(2, 1380),
      busy: busyIn(TODAY, TODAY),
    }
  }

  // Without a range the server shows seven days from today.
  function plan(call: { path: string }): Plan {
    const params = new URLSearchParams(call.path.split('?')[1] ?? '')
    const from = params.get('from') ?? TODAY
    const to = params.get('to') ?? addDays(from, 6)
    const inRange = built() ? blocks.filter((b) => b.study_date >= from && b.study_date <= to) : []
    return { from, to, blocks: inRange, unplaced, undo: null, busy: busyIn(from, to) }
  }

  const blockOf = (call: { path: string }) => blocks.find((b) => b.id === call.path.split('/')[2])
  const offerBlock = has('split') ? blocks.find((b) => b.id === 'b8') : undefined
  let offers: SplitOffer[] = offerBlock === undefined ? [] : [splitOffer(offerBlock)]

  // A build scene keeps the two exams of its onboarding (server/onboarding.ts).
  if (!has('closure') && !building) fake.on('GET /exams', EXAMS)
  fake
    // The prototype's grid: waking hours 08:00-23:00. While the plan is being built the profile has no plan yet.
    .on('GET /me', () => ({ ...meOf(built() ? 'onboarded' : 'onboarding'), wake_time: '08:00', sleep_time: '23:00' }))
    .on('GET /today', () => today())
    .on({ method: 'GET', path: /^\/plan(\?.*)?$/ }, plan)
    .on('GET /review', (): Review => ({ blocks: has('review') ? blocks.filter((b) => b.id === `b${String(REVIEW_INDEX)}` && b.status === 'planned') : [] }))
    .on('GET /split-offers', (): SplitOffers => ({ offers }))
    .on('GET /progress', () => ({ ...PROGRESS, streak: { ...PROGRESS.streak, studied_today: PROGRESS.streak.studied_today || doneToday } }))
    .on(
      'POST /plan/replan',
      (): ReplanPreview => ({
        basis: 'basis-1',
        changed: true,
        version_id: null,
        added: [],
        removed: [],
        unscheduled: [{ task_id: 'task-sim-b', minutes: 90, reason: 'no_contiguous_window', blocked_by: null }],
        shortfalls: [{ exam_id: 'e1', minutes: 90, daily_minutes: 300 }],
        warnings: [],
      }),
    )
    // Done: the block turns done on the server too, so the refetch after it agrees with the card.
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, (call: { path: string }): CompleteResult => {
      const found = blockOf(call)
      if (found === undefined) throw new Error(`no block in ${call.path}`)
      const done = { ...found, status: 'done' as const, state: 'done' as const }
      blocks = blocks.map((b) => (b.id === found.id ? done : b))
      doneToday = true
      return {
        block: done,
        task_status: 'done',
        progress: { xp_change: 20, total_xp: PROGRESS.total_xp + 20, level: PROGRESS.level, level_up: false, badges_earned: [], badges_lost: [] },
      }
    })
    // "Start now" of the free-time sheet: the next block comes forward to now, and the app opens its focus screen.
    .on('POST /plan/free-time', (): FreeTimeResponse => {
      const next = blocks.find((b) => b.id === 'b7')
      const start = Date.parse(NOW_ISO)
      const moved = next === undefined ? [] : [{ ...next, starts_at: NOW_ISO, ends_at: new Date(start + minutesOf(next) * 60_000).toISOString(), pinned: true }]
      blocks = blocks.map((b) => moved.find((m) => m.id === b.id) ?? b)
      return {
        session_starts_at: NOW_ISO,
        session_ends_at: moved[0]?.ends_at ?? NOW_ISO,
        placed_task_ids: moved.map((b) => b.task_id),
        blocks: moved,
        version_id: 'v-free-1',
      }
    })
    .on({ method: 'POST', path: /^\/tasks\/[^/]+\/split\/dismiss$/ }, () => {
      offers = []
      return undefined
    })
}
