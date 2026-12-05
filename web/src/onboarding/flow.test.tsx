import { screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { createFakeApi, type ApiCall } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { COMPLETED_AT, examResult, jobFixture, jobPreviewFixture, meFixture, resultFixture } from '../test/onboardingFixtures'
import type { Next } from '../daily/types'
import { makeBlock } from '../test/boardFixtures'
import type { MePatch } from '../api/me'
import { POLL_INTERVAL_MS } from './api'
import type { Exam, ExamCreate } from './types'

// The first block of the new plan, which the new main screen shows once the onboarding is over.
const FIRST = 'פרק 1: גבולות'
const NEXT: Next = {
  state: 'task',
  date: '2026-11-16',
  block: { ...makeBlock({ id: 'b1', task_title: FIRST }), minutes: 45, days_to_exam: 30 },
  then: null,
  move_to: null,
  today: { total: 1, done: 0 },
  week: { days: [{ date: '2026-11-16', done: 0 }], done: 0 },
}

// A server that behaves like the API across the whole onboarding: exams are kept, PATCH /me changes
// the profile, and the job ends the onboarding when it is done (S13 decision 1).
function server() {
  const state = { exams: [] as Exam[], me: meFixture(), jobReads: 0 }
  const fake = createFakeApi()
    .on('GET /me', () => state.me)
    .on('PATCH /me', (call: ApiCall) => {
      state.me = { ...state.me, ...(call.body as MePatch) }
      return { ...state.me, plan_affected: false }
    })
    .on('GET /exams', () => state.exams)
    .on('POST /exams', (call: ApiCall) => {
      const exam: Exam = { id: 'e1', ...(call.body as ExamCreate), created_at: '2026-11-16T08:00:00Z', color_index: 0 }
      state.exams = [...state.exams, exam]
      return { exam, plan_affected: false }
    })
    .on('GET /exams/e1/materials', [])
    .on('GET /commitments', { commitments: [] })
    .on('POST /plans/generate', { job_id: 'j1', created: true })
    .on('GET /next', NEXT)
    .on('GET /jobs/j1', () => {
      state.jobReads += 1
      // A draft of the first days comes while the job runs (S59); since W04 it takes nobody anywhere.
      if (state.jobReads === 1) return jobFixture({ stage: 'analyzing', percent: 30, preview_expected: true, preview: jobPreviewFixture() })
      state.me = { ...state.me, onboarding_completed_at: COMPLETED_AT }
      return jobFixture({ status: 'done', percent: 100, result: resultFixture({}, [examResult({ tasks: 8 })]) })
    })
  return { fake, state }
}

function daysFromToday(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { iso: `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, typed: pad(d.getDate()) + pad(d.getMonth() + 1) + String(d.getFullYear()) }
}

// The job is read every POLL_INTERVAL_MS (2s). On real timers the test waited those 2s for the second
// read inside the 4s it gives the summary, so a busy machine had only 2s for the rest (S29 Task 15). The
// clock is fake, and moves on with real time (shouldAdvanceTime) for the clicks and the typing; the test
// moves it past the poll instead of waiting for it.
beforeEach(() => {
  sessionStorage.clear()
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

afterEach(() => {
  vi.useRealTimers()
})

// Five screens and a job in one test: it can pass 5s on a busy machine, so it has its own budget of 15s.
describe('the onboarding, end to end', { timeout: 15_000 }, () => {
  it('/ → exams → skip materials → the two questions → building → done → the new main screen at /', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) })
    const { fake } = server()
    const { router } = renderRoute('/', { auth: createFakeAuth(fakeSession()), api: fake.api })

    // The gate: no plan yet, so the first step.
    expect(await screen.findByRole('heading', { level: 1, name: en.onboardingExams.title })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/onboarding/exams')

    // Step 1: one exam.
    await user.type(screen.getByRole('textbox', { name: en.onboardingExams.name }), 'חדו"א')
    const date = daysFromToday(30)
    const [firstSegment] = within(screen.getByRole('group', { name: en.onboardingExams.date })).getAllByRole('spinbutton')
    if (firstSegment === undefined) throw new Error('no date segments')
    await user.click(firstSegment)
    await user.keyboard(date.typed)
    await user.click(screen.getByRole('button', { name: en.onboardingExams.add }))
    expect(await screen.findByRole('list', { name: en.onboardingExams.listTitle })).toHaveTextContent('חדו"א')
    expect(fake.calls('POST', '/exams').at(0)?.body).toEqual({ name: 'חדו"א', exam_date: date.iso, difficulty: 3 })
    await user.click(screen.getByRole('button', { name: en.onboarding.continue }))

    // Step 2: no materials.
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/materials')
    })
    // The one button says that it goes on without them.
    await user.click(await screen.findByRole('button', { name: en.onboardingMaterials.continueWithout }))

    // Step 3: the defaults, then on.
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/schedule')
    })
    await user.click(await screen.findByRole('button', { name: en.onboarding.continue }))

    // Step 4 (the fixed hours): "No, I’m flexible" only chooses (S58 O4); "Build my plan" starts the
    // build, and saves nothing.
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/fixed-hours')
    })
    expect(await screen.findByRole('heading', { level: 1, name: en.onboardingFlow.fixedHours.question })).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: en.onboardingFlow.fixedHours.no }))
    await user.click(screen.getByRole('button', { name: en.onboardingSchedule.build }))

    // The build: the job runs, then is done.
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/building')
    })
    expect(fake.calls('PATCH', '/me').at(-1)?.body).toEqual({ daily_study_minutes: 240, study_windows: ['morning', 'afternoon'] })
    expect(fake.calls('POST', '/commitments')).toHaveLength(0)
    expect(await screen.findByText(en.building.stages.analyzing)).toBeInTheDocument()
    expect(router.state.location.search).toBe('?job=j1')
    // The draft did not move the student: the building screen stays until the job ends.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(router.state.location.pathname).toBe('/onboarding/building')
    // The next read of the job, now rather than in 2s.
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS)
    expect(await screen.findByRole('heading', { name: en.building.doneTitle }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByText(en.building.examTasks(8))).toBeInTheDocument()
    // The summary stays although the onboarding is now over on the server.
    expect(router.state.location.pathname).toBe('/onboarding/building')

    await user.click(screen.getByRole('button', { name: en.building.toToday }))
    expect(await screen.findByRole('heading', { level: 1, name: FIRST })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(fake.calls('POST', '/plans/generate')).toHaveLength(1)
  })

  it('a student who leaves while the job runs and comes back to / sees that job, not a new one', async () => {
    const { fake, state } = server()
    state.exams = [{ id: 'e1', name: 'חדו"א', exam_date: daysFromToday(30).iso, difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 0 }]
    fake.on('GET /jobs/j1', jobFixture({ stage: 'analyzing', percent: 30 }))
    const first = renderRoute('/onboarding/building', { auth: createFakeAuth(fakeSession()), api: fake.api })
    await waitFor(() => {
      expect(first.router.state.location.search).toBe('?job=j1')
    })
    expect(await screen.findByText(en.building.stages.analyzing)).toBeInTheDocument()
    first.unmount()

    const { router } = renderRoute('/', { auth: createFakeAuth(fakeSession()), api: fake.api })
    expect(await screen.findByText(en.building.stages.analyzing)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/onboarding/building')
    expect(router.state.location.search).toBe('?job=j1')
    expect(fake.calls('POST', '/plans/generate')).toHaveLength(1)
  })
})
