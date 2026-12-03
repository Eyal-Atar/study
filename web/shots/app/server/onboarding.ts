import type { GenerateResult, Job, JobPreview } from '../../../src/onboarding/types'
import { addDays } from '../../../src/exam/dates'
import { TODAY } from '../../clock.ts'
import { EXAMS, baseWorld, material, registerWorld } from './exams.ts'
import type { ShotContext } from './index.ts'

const JOB = 'j1'

function job(overrides: Partial<Job<GenerateResult>>): Job<GenerateResult> {
  return {
    id: JOB,
    kind: 'generate_plan',
    status: 'running',
    stage: 'analyzing',
    percent: 45,
    error: null,
    result: null,
    created_at: '2026-11-24T09:20:00Z',
    started_at: '2026-11-24T09:20:01Z',
    finished_at: null,
    ...overrides,
  }
}

// The result of the build: both exams analysed, 34 blocks placed. `xp` is the first plan's XP.
function result(xp: number, ids: string[]): GenerateResult {
  return {
    exams: ids.map((id, i) => ({
      exam_id: id,
      status: 'analyzed' as const,
      topics: 3 + i,
      tasks: 9 - i,
      gaps: [],
      warnings: [],
      dropped: [],
      total_minutes: 600,
      budget_minutes: 900,
    })),
    plan: { version_id: 'v1', blocks: 34, unscheduled: [], unscheduled_count: 0, shortfalls: [], warnings: [] },
    first_plan_xp: xp,
  }
}

// The draft of the first two study days a running job carries (S59).
function draft(ids: string[]): JobPreview {
  const day = (n: number) => addDays(TODAY, n)
  return {
    v: 1,
    written_at: '2026-11-24T09:21:00Z',
    days: [day(1), day(2)],
    blocks: ids.slice(0, 2).map((id, i) => ({
      exam_id: id,
      key: `K${String(i + 1)}`,
      title: i === 0 ? 'Limits and continuity' : 'Sorting algorithms',
      kind: 'learn' as const,
      starts_at: `${day(1 + i)}T09:00:00Z`,
      ends_at: `${day(1 + i)}T10:00:00Z`,
      part_index: 1,
      part_count: 1,
      why: null,
    })),
  }
}

// The user in the onboarding: two exams (or none), the files of step 2, the busy times of step 4, and the build job.
export function onboardingRoutes(ctx: ShotContext): void {
  if (ctx.scene.user !== 'onboarding') return
  const { scene, has } = ctx
  const two = EXAMS.filter((e) => e.id === 'e1' || e.id === 'e2')
  // tight: the first exam in 5 days and the next one the day after, so the live note warns.
  const exams = has('tight') ? two.map((e, i) => ({ ...e, exam_date: addDays(TODAY, 5 + i) })) : two
  const noExams = scene.state === 'empty' && scene.route === '/onboarding/exams'
  const world = baseWorld()
  const files = scene.route === '/onboarding/materials'
  const materials = {
    e1: files
      ? [
          material('e1', 1, 'סיכום הרצאות 1-9.pdf', 'summary'),
          material('e1', 2, 'מבחן 2025 מועד א.pdf', 'past_exam', { ingest_status: 'processing', page_count: null, scanned_pages: null, ingested_at: null }),
          material('e1', 3, 'סריקה של דף נוסחאות.pdf', 'notes', { ingest_status: 'failed', ingest_error: 'pdf_unreadable', page_count: null, scanned_pages: null, ingested_at: null }),
        ]
      : [material('e1', 1, 'סיכום הרצאות 1-9.pdf', 'summary')],
    e2: [material('e2', 1, 'סילבוס אלגוריתמים.pdf', 'syllabus')],
  }
  const empty = scene.state === 'empty' && files
  registerWorld(ctx, {
    ...world,
    exams: noExams ? [] : exams,
    tasks: {},
    topics: {},
    materials: empty ? { e1: [], e2: [] } : materials,
    blocks: [],
  })

  ctx.fake.on('POST /plans/generate', { job_id: JOB, created: true })
  const ids = exams.map((e) => e.id)
  if (has('job-failed')) ctx.fake.on(`GET /jobs/${JOB}`, job({ status: 'failed', error: 'ai_unavailable' }))
  else if (has('job-done')) ctx.fake.on(`GET /jobs/${JOB}`, job({ status: 'done', stage: 'planning', percent: 100, finished_at: '2026-11-24T09:24:00Z', result: result(50, ids) }))
  else if (has('job-done-xp0')) ctx.fake.on(`GET /jobs/${JOB}`, job({ status: 'done', stage: 'planning', percent: 100, finished_at: '2026-11-24T09:24:00Z', result: result(0, ids) }))
  else if (has('job-draft')) ctx.fake.on(`GET /jobs/${JOB}`, job({ preview_expected: true, preview: draft(ids) }))
  else ctx.fake.on(`GET /jobs/${JOB}`, job({}))
}
