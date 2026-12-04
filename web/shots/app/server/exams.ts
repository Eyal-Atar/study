import type { ExamTask, PlanResponse, Topic, TopicsResponse } from '../../../src/exam/types'
import type { Block, Exam, Material } from '../../../src/onboarding/types'
import { addDays } from '../../../src/exam/dates'
import { TODAY } from '../../clock.ts'
import { intendedNotFound } from './problems.ts'
import type { ShotContext } from './index.ts'

// Everything about the exams of a scene: the exams, and for each its tasks, topics, materials and planned blocks.
export interface World {
  exams: Exam[]
  tasks: Record<string, ExamTask[]>
  topics: Record<string, TopicsResponse>
  materials: Record<string, Material[]>
  blocks: Block[]
}

const CREATED = '2026-11-16T08:00:00Z'

export function exam(overrides: Pick<Exam, 'id' | 'name' | 'exam_date' | 'difficulty' | 'color_index'> & Partial<Exam>): Exam {
  return { created_at: CREATED, sitting: 1, state: 'active', closed_at: null, first_exam_date: null, first_grade: null, ...overrides }
}

export function task(examId: string, n: number, title: string, minutes: number, status: ExamTask['status'], rest: Partial<ExamTask> = {}): ExamTask {
  return {
    id: `${examId}-t${String(n)}`,
    exam_id: examId,
    title,
    kind: 'learn',
    estimated_minutes: minutes,
    focus: 5,
    depends_on_task_id: null,
    status,
    source: 'ai',
    created_at: CREATED,
    topic_id: null,
    material_id: null,
    position: n,
    reason: null,
    ...rest,
  }
}

export function topic(examId: string, n: number, name: string, weight: number, evidence: string | null = null): Topic {
  return { id: `${examId}-p${String(n)}`, exam_id: examId, name, weight, evidence, position: n, analysis_id: `a-${examId}` }
}

export function topicsOf(examId: string, topics: Topic[], gaps: TopicsResponse['gaps'] = []): TopicsResponse {
  return { analysis_id: `a-${examId}`, draft_analysis_id: null, topics, gaps }
}

export function material(examId: string, n: number, filename: string, kind: Material['kind'], rest: Partial<Material> = {}): Material {
  return {
    id: `m-${examId}-${String(n)}`,
    exam_id: examId,
    filename,
    kind,
    mime: 'application/pdf',
    size_bytes: 1_250_000 * n,
    page_count: 12 * n,
    scanned_pages: 0,
    ingest_status: 'ready',
    ingest_error: null,
    warnings: [],
    created_at: '2026-11-16T08:30:00Z',
    ingested_at: '2026-11-16T08:31:00Z',
    ...rest,
  }
}

// A block of the plan on a day relative to TODAY: it starts at startHour:00 UTC (two hours later in Jerusalem in
// winter) and lasts as long as its task's estimate.
function block(id: string, e: Exam, t: ExamTask, offset: number, startHour: number, status: Block['status'] = 'planned'): Block {
  const date = addDays(TODAY, offset)
  const pad = (n: number) => String(n).padStart(2, '0')
  const minutes = t.estimated_minutes
  const start = Date.parse(`${date}T${pad(startHour)}:00:00Z`)
  return {
    id,
    task_id: t.id,
    exam_id: e.id,
    task_title: t.title,
    task_kind: t.kind,
    exam_name: e.name,
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + minutes * 60_000).toISOString(),
    study_date: date,
    part_index: 1,
    part_count: 1,
    pinned: false,
    status,
    state: offset < 0 ? 'done' : 'upcoming',
  }
}

// Four exams of the semester, Hebrew names like the prototype's: user content, which checks the BiDi isolation.
export const EXAMS: Exam[] = [
  exam({ id: 'e2', name: 'אלגוריתמים', exam_date: '2026-12-15', difficulty: 4, color_index: 1 }),
  exam({ id: 'e1', name: 'הסתברות', exam_date: '2026-12-02', difficulty: 3, color_index: 0 }),
  exam({ id: 'e3', name: 'שפת C', exam_date: '2027-01-12', difficulty: 3, color_index: 2 }),
  // S48: e4 has a start time, so its header says it; the others have none.
  exam({ id: 'e4', name: 'פיתוח משחקים (Unity)', exam_date: '2027-01-28', difficulty: 2, color_index: 3, start_time: '09:00' }),
]

const E4_TASKS: ExamTask[] = [
  task('e4', 1, 'מבוא ל-Unity: סצנות ו-GameObjects', 60, 'done', { topic_id: 'e4-p1', reason: 'The base that every later lecture builds on.', material_id: 'm-e4-1' }),
  task('e4', 2, 'סקריפטים ב-C# ומחזור החיים של MonoBehaviour', 90, 'done', { topic_id: 'e4-p1', reason: 'Appears in the first question of both past exams.', material_id: 'm-e4-1' }),
  task('e4', 3, 'פיזיקה והתנגשויות', 90, 'todo', { topic_id: 'e4-p2', reason: 'The topic with the most weight in the past exams.' }),
  task('e4', 4, 'Practice: collisions and triggers', 60, 'todo', { kind: 'practice', topic_id: 'e4-p2', reason: 'Practice right after studying, from the 2025 exam.' }),
  task('e4', 5, 'אנימציה ו-State Machines', 75, 'todo', { topic_id: 'e4-p3' }),
  task('e4', 6, 'Review: scripting and the lifecycle', 45, 'skipped', { kind: 'review', topic_id: 'e4-p1', reason: 'A short topic that returns inside other questions.' }),
  task('e4', 7, 'Simulation: 2025 exam, term A', 150, 'todo', { kind: 'simulation', reason: 'A full exam under real conditions, two days before the exam.' }),
  task('e4', 8, 'Go over the project with Yael', 45, 'todo', { kind: 'custom', source: 'user', position: null }),
  // S47: the plan's own rounds (source 'plan'): a final review, and an extra recall.
  task('e4', 9, 'Final review: the whole course', 60, 'todo', { kind: 'final_review', source: 'plan', position: null }),
  task('e4', 10, 'Collisions and triggers', 20, 'todo', { kind: 'recall', source: 'plan', optional: true, gap_days: 5, position: null }),
]

// Each exam's tasks: their done minutes give the progress bar on the list.
const TASKS: Record<string, ExamTask[]> = {
  e1: [
    task('e1', 1, 'מרחב הסתברות', 60, 'done', { topic_id: 'e1-p1' }),
    task('e1', 2, 'הסתברות מותנית', 90, 'done', { topic_id: 'e1-p1' }),
    task('e1', 3, 'משתנים מקריים', 120, 'todo', { topic_id: 'e1-p2' }),
    task('e1', 4, 'תוחלת ושונות', 90, 'todo', { topic_id: 'e1-p2' }),
  ],
  e2: [task('e2', 1, 'מיון וחיפוש', 90, 'done'), task('e2', 2, 'גרפים', 120, 'todo'), task('e2', 3, 'תכנון דינמי', 120, 'todo')],
  e3: [task('e3', 1, 'מצביעים', 60, 'todo'), task('e3', 2, 'הקצאת זיכרון', 60, 'todo')],
  e4: E4_TASKS,
}

const TOPICS: Record<string, TopicsResponse> = {
  e1: topicsOf('e1', [topic('e1', 1, 'מרחב הסתברות והסתברות מותנית', 4, 'Most questions in past exams.'), topic('e1', 2, 'משתנים מקריים', 5)]),
  e2: topicsOf('e2', [topic('e2', 1, 'מיון וחיפוש', 3), topic('e2', 2, 'גרפים', 4), topic('e2', 3, 'תכנון דינמי', 5, 'Two questions in the 2025 exam.')]),
  e3: topicsOf('e3', [topic('e3', 1, 'מצביעים', 5), topic('e3', 2, 'הקצאת זיכרון', 4)]),
  e4: topicsOf(
    'e4',
    [
      topic('e4', 1, 'סקריפטים ומחזור החיים', 5, 'The first question of every past exam.'),
      topic('e4', 2, 'פיזיקה והתנגשויות', 4, 'A whole question in the 2025 exam.'),
      topic('e4', 3, 'אנימציה', 3),
    ],
    [{ topic: 'Audio and the mixer', note: 'It is in the syllabus, but the uploaded files have no summary or practice on it.' }],
  ),
}

const MATERIALS: Record<string, Material[]> = {
  e1: [material('e1', 1, 'סיכום הרצאות 1-9.pdf', 'summary')],
  e2: [material('e2', 1, 'סילבוס אלגוריתמים.pdf', 'syllabus'), material('e2', 2, 'מבחן 2025 מועד א.pdf', 'past_exam')],
  e3: [material('e3', 1, 'שקפי מצביעים.pdf', 'notes')],
  e4: [
    material('e4', 1, 'מצגות Unity הרצאות 1-6.pdf', 'summary'),
    material('e4', 2, 'מבחן 2025 מועד א.pdf', 'past_exam'),
    material('e4', 3, 'סיכום סרוק.pdf', 'notes', { scanned_pages: 4, warnings: ['scanned_pages_skipped'] }),
  ],
}

function baseBlocks(): Block[] {
  const e4 = EXAMS.find((e) => e.id === 'e4') ?? EXAMS[0]
  if (e4 === undefined) return []
  const placements: [number, number, number, Block['status']][] = [
    [1, -3, 7, 'done'],
    [2, -2, 7, 'done'],
    [3, 1, 7, 'planned'],
    [4, 3, 8, 'planned'],
    [5, 6, 7, 'planned'],
    [7, 12, 7, 'planned'],
  ]
  return placements.flatMap(([n, offset, hour, status]) => {
    const t = E4_TASKS[n - 1]
    return t === undefined ? [] : [block(`b-e4-${String(n)}`, e4, t, offset, hour, status)]
  })
}

// The exams as they are in the archive: closed days ago, every task done.
function archived(exams: Exam[]): Exam[] {
  return exams.map((e, i) => ({ ...e, state: 'done', closed_at: `${addDays(TODAY, -3 - i)}T17:40:00Z`, exam_date: addDays(TODAY, -3 - i) }))
}

export function baseWorld(archiveOnly = false): World {
  const exams = archiveOnly ? archived(EXAMS) : EXAMS
  const tasks = archiveOnly ? Object.fromEntries(Object.entries(TASKS).map(([id, list]) => [id, list.map((t) => ({ ...t, status: 'done' as const }))])) : TASKS
  return { exams, tasks, topics: TOPICS, materials: MATERIALS, blocks: archiveOnly ? [] : baseBlocks() }
}

// Answers for the exams of a world. An exam the world does not know is a 404 that the scene means.
export function registerWorld(ctx: ShotContext, world: World): void {
  const idOf = (path: string) => path.split('/')[2]?.split('?')[0] ?? ''
  const known = (path: string) => world.exams.some((e) => e.id === idOf(path))
  const per = <T>(table: Record<string, T>, empty: T) => (call: { path: string }): T => {
    if (!known(call.path)) throw intendedNotFound()
    return table[idOf(call.path)] ?? empty
  }
  ctx.fake
    .on('GET /exams', world.exams)
    .on({ method: 'GET', path: /^\/exams\/[^/]+\/tasks$/ }, per(world.tasks, []))
    .on({ method: 'GET', path: /^\/exams\/[^/]+\/topics$/ }, per(world.topics, topicsOf('none', [])))
    .on({ method: 'GET', path: /^\/exams\/[^/]+\/materials$/ }, per(world.materials, []))
    .on({ method: 'GET', path: /^\/plan(\?.*)?$/ }, (call: { path: string }): PlanResponse => {
      const params = new URLSearchParams(call.path.split('?')[1] ?? '')
      const from = params.get('from') ?? TODAY
      const to = params.get('to') ?? addDays(from, 6)
      // `over-pace` (S48): 3 hours of the plan of e4 are past the student's measured pace.
      const over_pace = ctx.has('over-pace') ? [{ exam_id: 'e4', minutes: 180 }] : []
      return { from, to, blocks: world.blocks.filter((b) => b.study_date >= from && b.study_date <= to), unplaced: [], undo: null, over_pace }
    })
}

// The exams of the onboarded user. The empty state of /exams is a student with no exam.
export function examsRoutes(ctx: ShotContext): void {
  const empty = ctx.scene.state === 'empty' && ctx.scene.route === '/exams'
  const world = baseWorld(ctx.has('archive-only'))
  registerWorld(ctx, empty ? { ...world, exams: [], blocks: [] } : world)
  // `analysis-draft`: the exam e4 has a reanalysis draft waiting, and its preview shows what it would replace and add (S62).
  if (ctx.has('analysis-draft')) {
    const e4 = world.topics['e4']
    if (e4 !== undefined) ctx.fake.on({ method: 'GET', path: /^\/exams\/e4\/topics$/ }, { ...e4, draft_analysis_id: 'a-draft' })
    ctx.fake.on('POST /analyses/a-draft/apply', {
      basis: 'basis-1',
      version_id: null,
      replaced: [
        { id: 't1', title: 'Read chapter 3 again' },
        { id: 't2', title: 'Practice sheet 2' },
      ],
      kept: 4,
      added: [
        { task_id: 'n1', title: 'Work through the proofs of chapter 3', kind: 'learn', minutes: 60, reason: null },
        { task_id: 'n2', title: 'Timed practice on past-exam questions', kind: 'practice', minutes: 45, reason: null },
        { task_id: 'n3', title: 'Review the mistakes of the practice exam', kind: 'review', minutes: 30, reason: null },
      ],
      added_blocks: [],
      removed_blocks: [],
      unscheduled: [],
      shortfalls: [],
    })
  }
}
