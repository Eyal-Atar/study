import type { ClosureItem, Closures, TopicRef } from '../../../src/closure/types'
import type { ArchivedExam } from '../../../src/progress/types'
import type { ExamTask } from '../../../src/exam/types'
import type { Exam, Material } from '../../../src/onboarding/types'
import { TODAY } from '../../clock.ts'
import { exam, material, registerWorld, task, topic, topicsOf, type World } from './exams.ts'
import type { ShotContext } from './index.ts'

interface Stats {
  studied_minutes: number
  tasks_done: number
  tasks_total: number
  completion_percent: number
}

const stats = (studied: number, done: number, total: number): Stats => ({
  studied_minutes: studied,
  tasks_done: done,
  tasks_total: total,
  completion_percent: total === 0 ? 0 : Math.round((100 * done) / total),
})

interface Entry {
  exam: Exam
  stats: Stats
  topics: TopicRef[]
}

const refs = (id: string, names: string[]): TopicRef[] => names.map((name, i) => ({ id: `${id}-p${String(i + 1)}`, name }))

// The exams of the plan on the evening of TODAY: e1 sat today (pending, Moed A), e3 waits for Moed B,
// e2 and e4 are ahead, e5 is in Moed B (active, sitting 2), e6 is done and in the archive.
const ENTRIES: Entry[] = [
  { exam: exam({ id: 'e1', name: 'הסתברות', exam_date: TODAY, difficulty: 3, color_index: 0, state: 'pending' }), stats: stats(1260, 12, 14), topics: refs('e1', ['התפלגות בינומית', 'תוחלת ושונות', 'משפט הגבול המרכזי']) },
  { exam: exam({ id: 'e2', name: 'אלגוריתמים', exam_date: '2026-12-15', difficulty: 4, color_index: 1 }), stats: stats(300, 3, 20), topics: refs('e2', ['מיון מהיר', 'גרפים ו-BFS']) },
  { exam: exam({ id: 'e3', name: 'שפת C', exam_date: '2026-11-17', difficulty: 3, color_index: 2, state: 'waiting_moed_b' }), stats: stats(900, 9, 12), topics: refs('e3', ['מצביעים', 'הקצאת זיכרון', 'קבצים']) },
  { exam: exam({ id: 'e4', name: 'אלגברה לינארית 2', exam_date: '2027-01-18', difficulty: 4, color_index: 3 }), stats: stats(240, 2, 15), topics: refs('e4', ['ערכים עצמיים']) },
  {
    exam: exam({ id: 'e5', name: 'מבני נתונים', exam_date: '2026-12-20', difficulty: 3, color_index: 4, sitting: 2, first_exam_date: '2026-11-09', first_grade: 55 }),
    stats: stats(150, 1, 9),
    topics: refs('e5', ['עצי AVL', 'טבלאות גיבוב']),
  },
  { exam: exam({ id: 'e6', name: 'חדו״א 1', exam_date: '2026-11-16', difficulty: 4, color_index: 6, state: 'done', closed_at: '2026-11-16T17:40:00Z' }), stats: stats(1800, 20, 22), topics: refs('e6', ['גבולות']) },
]

function item(e: Entry): ClosureItem {
  return {
    exam_id: e.exam.id,
    exam_name: e.exam.name,
    exam_date: e.exam.exam_date,
    color_index: e.exam.color_index,
    sitting: e.exam.sitting ?? 1,
    state: e.exam.state ?? 'active',
    options: (e.exam.sitting ?? 1) === 1 ? ['done', 'moed_b'] : ['done'],
    opens_at: `${e.exam.exam_date}T17:00:00Z`,
    ...e.stats,
    topics: e.topics,
  }
}

function tasksOf(e: Entry): ExamTask[] {
  const kinds = ['learn', 'practice', 'review', 'simulation'] as const
  return Array.from({ length: e.stats.tasks_total }, (_, i) =>
    task(e.exam.id, i + 1, `משימה ${String(i + 1)}`, 60, i < e.stats.tasks_done ? 'done' : 'todo', {
      kind: kinds[i % kinds.length] ?? 'learn',
      topic_id: e.topics[i % Math.max(1, e.topics.length)]?.id ?? null,
    }),
  )
}

function materialsOf(e: Entry): Material[] {
  return [material(e.exam.id, 1, 'סיכום הרצאות.pdf', 'summary'), ...(e.exam.id === 'e3' ? [material(e.exam.id, 2, 'מבחן קודם 2025.pdf', 'past_exam')] : [])]
}

export function closureWorld(): World {
  return {
    exams: ENTRIES.map((e) => e.exam),
    tasks: Object.fromEntries(ENTRIES.map((e) => [e.exam.id, tasksOf(e)])),
    topics: Object.fromEntries(ENTRIES.map((e) => [e.exam.id, topicsOf(e.exam.id, e.topics.map((t, i) => topic(e.exam.id, i + 1, t.name, 3)))])),
    materials: Object.fromEntries(ENTRIES.map((e) => [e.exam.id, materialsOf(e)])),
    blocks: [],
  }
}

// What the archive of /progress shows: the exams that are done.
export function closureArchive(): ArchivedExam[] {
  return ENTRIES.filter((e) => e.exam.state === 'done').map((e) => ({
    exam_id: e.exam.id,
    name: e.exam.name,
    color_index: e.exam.color_index,
    exam_date: e.exam.exam_date,
    first_exam_date: e.exam.first_exam_date ?? null,
    sitting: e.exam.sitting ?? 1,
    closed_at: e.exam.closed_at ?? null,
    ...e.stats,
  }))
}

// The `closure` flag: the exams in every closure state, and the server's list of what waits for a decision.
export function closureRoutes(ctx: ShotContext): void {
  // The shell reads it on every screen of an onboarded user: nothing waits, unless the scene says so.
  ctx.fake.on('GET /closures', { pending: [], waiting: [] })
  if (!ctx.has('closure')) return
  registerWorld(ctx, closureWorld())
  ctx.fake.on('GET /closures', (): Closures => ({
    pending: ENTRIES.filter((e) => e.exam.state === 'pending').map(item),
    waiting: ENTRIES.filter((e) => e.exam.state === 'waiting_moed_b').map(item),
  }))
}
