import type { GenerateResult, Job, JobPreview, JobPreviewBlock } from '../../../src/onboarding/types'
import { addDays } from '../../../src/exam/dates'
import { TODAY } from '../../clock.ts'
import { firstPlanBlocks } from './calendar.ts'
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

// The draft of the first two study days a running job carries (S59): what the first plan has on today and tomorrow
// (server/calendar.ts), so the final calendar keeps the draft's blocks where they were. Each kind of block has
// the reason the planner gives it; one has none.
const WHY: Partial<Record<JobPreviewBlock['kind'], JobPreviewBlock['why']>> = {
  learn: { code: 'phase_learn' },
  simulation: { code: 'simulation_spread' },
  practice: { code: 'phase_practice' },
}

function nextKey(counts: Map<string, number>, examId: string): string {
  const n = (counts.get(examId) ?? 0) + 1
  counts.set(examId, n)
  return `K${String(n)}`
}

function draft(): JobPreview {
  const days = [TODAY, addDays(TODAY, 1)]
  const blocks = firstPlanBlocks()
    .filter((b) => days.includes(b.study_date))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const counts = new Map<string, number>()
  return {
    v: 1,
    written_at: '2026-11-24T09:21:00Z',
    days,
    blocks: blocks.map((b) => ({
      exam_id: b.exam_id,
      // The keys start from K1 in every exam, as the API writes them.
      key: nextKey(counts, b.exam_id),
      title: b.task_title,
      kind: b.task_kind,
      starts_at: b.starts_at,
      ends_at: b.ends_at,
      part_index: 1,
      part_count: 1,
      why: WHY[b.task_kind] ?? null,
    })),
  }
}

// The user in the onboarding: two exams (or none), the files of step 2, the busy times of step 4, and the build job.
export function onboardingRoutes(ctx: ShotContext): void {
  if (ctx.scene.user !== 'onboarding') return
  const { scene, has } = ctx
  // S48: one of the two has a start time, so the row of step 1 shows both shapes of its date.
  const two = EXAMS.filter((e) => e.id === 'e1' || e.id === 'e2').map((e) => (e.id === 'e2' ? { ...e, start_time: '09:00' } : e))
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
  // job-expected: the server said a draft will come, and none has yet. job-draft: the draft is there, so the building
  // screen hands the student to the calendar. With job-built too, the job is done from its third read on (the first
  // reads show the draft on the calendar): the plan is written, one block of the draft changed, and the 50 XP came.
  else if (has('job-expected')) ctx.fake.on(`GET /jobs/${JOB}`, job({ preview_expected: true, preview: null }))
  else if (has('job-draft')) {
    const preview = draft()
    let reads = 0
    ctx.fake.on(`GET /jobs/${JOB}`, () => {
      reads += 1
      if (!has('job-built') || reads < 3) return job({ stage: 'planning', percent: 88, preview_expected: true, preview })
      ctx.state.planBuilt = true
      const built = result(50, ids)
      const kept = { blocks: preview.blocks.length, kept: preview.blocks.length - 1 }
      return job({ status: 'done', stage: 'planning', percent: 100, finished_at: '2026-11-24T09:24:00Z', preview: null, preview_expected: true, result: { ...built, plan: { ...built.plan, preview: kept } } })
    })
  }
  else ctx.fake.on(`GET /jobs/${JOB}`, job({}))
}
