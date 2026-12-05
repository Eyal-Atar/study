import { screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { todayIn } from '../exam/dates'
import { codeText, shortfallText } from '../i18n/codes'
import { en } from '../i18n/en'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { VAPID_KEY, installFakePush, type FakePush } from '../notifications/fakePush'
import { renderRoute } from '../test/renderRoute'
import {
  COMPLETED_AT,
  examFixture,
  examResult,
  jobFixture,
  jobPreviewFixture,
  meFixture,
  previewFixture,
  resultFixture,
} from '../test/onboardingFixtures'
import { clearMarkedCells, markedCells, setMarkedCells } from './markedHours'
import { STEP_PATHS } from './steps'
import type { Job, GenerateResult, Material } from './types'
import type { Next } from '../daily/types'
import { makeBlock } from '../test/boardFixtures'
import { expectNoAxeViolations } from '../test/axe'

// The poll is every 2 seconds, so a test that waits for a second answer waits a little longer.
const POLL = { timeout: 4000 }

function material(status: Material['ingest_status']): Material {
  return {
    id: 'm1',
    exam_id: 'e1',
    filename: 'a.pdf',
    kind: 'past_exam',
    mime: 'application/pdf',
    size_bytes: 10,
    page_count: 3,
    scanned_pages: 0,
    ingest_status: status,
    ingest_error: null,
    warnings: [],
    created_at: '2026-11-16T08:00:00Z',
    ingested_at: null,
  }
}

// The first block of the new plan: the new main screen (/) shows it once the onboarding is over.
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

// me is not onboarded until `done` is set, like the API after the first plan is written.
function server({ jobs = [jobFixture()] }: { jobs?: Job<GenerateResult>[] } = {}) {
  const state = { done: false, jobCalls: 0 }
  const fake = createFakeApi()
    .on('GET /me', () => meFixture({ onboarding_completed_at: state.done ? COMPLETED_AT : null }))
    .on('GET /exams', [examFixture(), examFixture({ id: 'e2', name: 'פיזיקה' })])
    .on('GET /exams/e1/materials', [])
    .on('GET /exams/e2/materials', [])
    .on('POST /plans/generate', { job_id: 'j1', created: true })
    .on('GET /next', NEXT)
    .on({ method: 'GET', path: /^\/jobs\// }, () => {
      const job = jobs[Math.min(state.jobCalls++, jobs.length - 1)] ?? jobFixture()
      if (job.status === 'done') state.done = true
      return job
    })
  return { fake, state }
}

function open(fake: FakeApi, path = '/onboarding/building') {
  return renderRoute(path, { auth: createFakeAuth(fakeSession()), api: fake.api })
}

const generateCalls = (fake: FakeApi) => fake.calls('POST', '/plans/generate')

const JOB_KEY = 'studyflow:onboarding-job:user-a'

// prefers-reduced-motion as the system answers it; every other query is false.
function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
}

// YYYY-MM-DD of the local day `days` from today.
function dayFromToday(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

afterEach(() => {
  vi.unstubAllGlobals()
})

beforeEach(() => {
  sessionStorage.clear()
  clearMarkedCells()
})

describe('BuildingStep', () => {
  it('waits for materials still being read, then starts the job once and puts it in the URL', async () => {
    const { fake } = server()
    let reads = 0
    fake.on('GET /exams/e1/materials', () => [material(reads++ === 0 ? 'processing' : 'ready')])
    const { router } = open(fake)

    expect(await screen.findByText(en.building.waitingMaterials)).toBeInTheDocument()
    await expectNoAxeViolations()
    expect(generateCalls(fake)).toHaveLength(0)

    await waitFor(() => {
      expect(router.state.location.search).toBe('?job=j1')
    }, POLL)
    expect(generateCalls(fake)).toHaveLength(1)
    expect(router.state.location.pathname).toBe('/onboarding/building')
  })

  it('with ?job= follows that job without a new POST /plans/generate', async () => {
    const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 40 })] })
    open(fake, '/onboarding/building?job=j1')

    const bar = await screen.findByRole('progressbar', { name: en.building.progressLabel })
    await waitFor(() => {
      expect(bar).toHaveAttribute('aria-valuenow', '40')
    })
    // The stage is read aloud once, from the one live region; the list shows it as the current one.
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent(en.building.stages.analyzing)
    const stages = screen.getByRole('list', { name: en.onboardingFlow.build.stagesLabel })
    expect(within(stages).getByText(en.building.stages.analyzing).closest('li')).toHaveAttribute('aria-current', 'step')
    expect(within(stages).getByText(en.building.stages.reading_materials).closest('li')).not.toHaveAttribute('aria-current')
    expect(generateCalls(fake)).toHaveLength(0)
  })

  it('with ?job= the time range follows the number of exams, and the lists are read once, without polling', async () => {
    const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 40 })] })
    fake.on('GET /exams/e1/materials', [material('ready')])
    fake.on('GET /exams/e2/materials', [
      { ...material('processing'), id: 'm2', exam_id: 'e2' },
      { ...material('failed'), id: 'm3', exam_id: 'e2' },
    ])
    open(fake, '/onboarding/building?job=j1')

    // Two exams: under a minute (S59).
    expect(await screen.findByText(en.building.introUnderMinute)).toBeInTheDocument()
    expect(screen.queryByText(/minutes\./)).not.toBeInTheDocument()
    const reads = fake.calls('GET', /\/materials$/).length
    // A file still processing would poll every 2 seconds without ?job=; with a job running it does not.
    await new Promise((resolve) => setTimeout(resolve, 2500))
    expect(fake.calls('GET', /\/materials$/).length).toBe(reads)
    expect(generateCalls(fake)).toHaveLength(0)
  })

  it('the time range waits for every list of files: no sentence while one is pending, then the range', async () => {
    const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 40 })] })
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    fake.on('GET /exams/e1/materials', async () => {
      await gate
      return [material('ready'), { ...material('ready'), id: 'm2' }, { ...material('ready'), id: 'm3' }]
    })
    open(fake, '/onboarding/building?job=j1')

    await screen.findByRole('list', { name: en.onboardingFlow.build.stagesLabel })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText(/This usually takes/)).not.toBeInTheDocument()

    release()
    expect(await screen.findByText(en.building.introUnderMinute)).toBeInTheDocument()
  })

  it('five exams: 1–2 minutes', async () => {
    const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 40 })] })
    fake.on('GET /exams', [1, 2, 3, 4, 5].map((n) => examFixture({ id: `e${String(n)}` })))
    open(fake, '/onboarding/building?job=j1')

    expect(await screen.findByText(/This usually takes 1–2 minutes\./)).toBeInTheDocument()
  })

  it('a list that fails to load still lets the range be said, from the lists that did load', async () => {
    const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 40 })] })
    fake.on('GET /exams/e1/materials', () => problem(500, 'internal_error'))
    fake.on('GET /exams/e2/materials', [{ ...material('ready'), exam_id: 'e2' }])
    open(fake, '/onboarding/building?job=j1')

    expect(await screen.findByText(en.building.introUnderMinute)).toBeInTheDocument()
  })

  describe('the reminders offer while waiting', () => {
    let push: FakePush | null = null
    afterEach(() => {
      push?.restore()
      push = null
    })

    function openWithPush(fake: FakeApi, vapidPublicKey: string | null) {
      push = installFakePush()
      return renderRoute('/onboarding/building?job=j1', { auth: createFakeAuth(fakeSession()), api: fake.api, vapidPublicKey })
    }

    it('with reminders set up and supported: the offer under the stages while the job runs', async () => {
      const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 40 })] })
      openWithPush(fake, VAPID_KEY)

      const offer = await screen.findByText(en.building.remindWhileWaiting)
      expect(screen.getByRole('button', { name: en.notifications.enable })).toBeInTheDocument()
      const stages = screen.getByRole('list', { name: en.onboardingFlow.build.stagesLabel })
      expect(stages.compareDocumentPosition(offer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('without a VAPID key: no offer and no empty card', async () => {
      const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 40 })] })
      const { container } = openWithPush(fake, null)

      await screen.findByRole('list', { name: en.onboardingFlow.build.stagesLabel })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByText(en.building.remindWhileWaiting)).not.toBeInTheDocument()
      expect(container.querySelector('[data-part="reminders-offer"]')).toBeNull()
    })

    it('not after the job failed, and not on the ready plan', async () => {
      const failed = server({ jobs: [jobFixture({ status: 'failed', error: 'analysis_invalid' })] })
      const first = openWithPush(failed.fake, VAPID_KEY)
      await screen.findByRole('alert', { name: en.building.failedTitle })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByText(en.building.remindWhileWaiting)).not.toBeInTheDocument()
      // Nor the time range and "I’ll keep working" over a failure.
      expect(screen.queryByText(/This usually takes/)).not.toBeInTheDocument()
      first.unmount()
      push?.restore()

      const done = server({ jobs: [jobFixture({ status: 'done', percent: 100, result: resultFixture({ blocks: 46 }) })] })
      openWithPush(done.fake, VAPID_KEY)
      await screen.findByRole('heading', { name: en.building.doneTitle })
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(screen.queryByText(en.building.remindWhileWaiting)).not.toBeInTheDocument()
    })
  })

  // S59 moved the student to the calendar once a draft of the first days came. That calendar is gone
  // (W04 Task 15): the student stays here until the job ends, whatever the job says about a draft.
  describe('the draft (S59), which no longer moves anyone', () => {
    it('a running job with a draft stays on the building screen, and leaves no flag', async () => {
      const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 30, preview_expected: true, preview: jobPreviewFixture() })] })
      const { router } = open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByRole('progressbar')).toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(router.state.location.pathname).toBe('/onboarding/building')
      expect(sessionStorage.getItem('studyflow:onboarding-moved:user-a')).toBeNull()
      expect(sessionStorage.getItem(JOB_KEY)).toBe('j1')
    })

    it('a draft that comes on a later read does not move the student either, and the summary comes at the end', async () => {
      const { fake } = server({
        jobs: [
          jobFixture({ stage: 'analyzing', percent: 20, preview_expected: true }),
          jobFixture({ stage: 'analyzing', percent: 40, preview_expected: true, preview: jobPreviewFixture() }),
          jobFixture({ status: 'done', percent: 100, preview_expected: true, result: resultFixture({ blocks: 46 }) }),
        ],
      })
      const { router } = open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByRole('progressbar')).toBeInTheDocument()
      expect(await screen.findByRole('heading', { name: en.building.doneTitle }, { timeout: 6000 })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/onboarding/building')
    }, 10_000)

    it('a job that ends before any draft came shows "Your plan is ready" as today', async () => {
      const { fake } = server({
        jobs: [
          jobFixture({ stage: 'analyzing', percent: 40, preview_expected: false }),
          jobFixture({ status: 'done', percent: 100, preview_expected: false, result: resultFixture({ blocks: 46 }) }),
        ],
      })
      const { router } = open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByRole('heading', { name: en.building.doneTitle }, POLL)).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/onboarding/building')
      expect(sessionStorage.getItem('studyflow:onboarding-moved:user-a')).toBeNull()
    })

    it('never promises to take the student to the calendar, also when the server expects a draft', async () => {
      const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 20, preview_expected: true })] })
      open(fake, '/onboarding/building?job=j1')
      expect(await screen.findByRole('progressbar')).toBeInTheDocument()
      await screen.findByText(en.building.stages.analyzing)
      expect(screen.queryByText(/take you to your calendar/)).not.toBeInTheDocument()
    })

    it('a draft that comes with a done job does not take the student away from the ready screen', async () => {
      const { fake } = server({
        jobs: [jobFixture({ status: 'done', percent: 100, preview: jobPreviewFixture(), result: resultFixture({ blocks: 46 }) })],
      })
      const { router } = open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByRole('heading', { name: en.building.doneTitle })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/onboarding/building')
    })

    it('with sessionStorage blocked the student stays on the progress screen until the end', async () => {
      const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 30, preview_expected: true, preview: jobPreviewFixture() })] })
      const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      try {
        const { router } = open(fake, '/onboarding/building?job=j1')
        expect(await screen.findByRole('progressbar')).toBeInTheDocument()
        await new Promise((resolve) => setTimeout(resolve, 100))
        expect(router.state.location.pathname).toBe('/onboarding/building')
      } finally {
        get.mockRestore()
        set.mockRestore()
      }
    })
  })

  it('the ready summary lists the exams by date, as steps 1 and 2 do, not in the server’s order', async () => {
    const result = resultFixture({}, [examResult({ exam_id: 'e1', tasks: 12 }), examResult({ exam_id: 'e2', tasks: 5 })])
    const { fake } = server({ jobs: [jobFixture({ status: 'done', percent: 100, result })] })
    fake.on('GET /exams', [examFixture({ exam_date: '2027-02-10' }), examFixture({ id: 'e2', name: 'פיזיקה', exam_date: '2027-01-05' })])
    open(fake, '/onboarding/building?job=j1')

    const exams = await screen.findByRole('list', { name: en.building.examsTitle }, POLL)
    await waitFor(() => {
      expect(within(exams).getByText('פיזיקה')).toBeInTheDocument()
    })
    const names = Array.from(exams.querySelectorAll(':scope > li')).map((li) => li.textContent)
    expect(names[0]).toContain('פיזיקה')
    expect(names[1]).toContain('חדו"א')
  })

  it('an unknown or missing stage shows the generic text', async () => {
    const { fake } = server({ jobs: [jobFixture({ stage: 'mystery', percent: null })] })
    open(fake, '/onboarding/building?job=j1')

    expect(await screen.findByText(en.building.starting)).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })

  it('done: a summary with every exam, the failed one with its reason, the shortfalls, and "See what’s next"', async () => {
    const user = userEvent.setup()
    const result = resultFixture(
      { unscheduled_count: 3, shortfalls: [{ exam_id: 'e1', minutes: 240, daily_minutes: 300 }], warnings: [] },
      [
        examResult({
          exam_id: 'e1',
          tasks: 12,
          warnings: ['under_budget'],
          gaps: [{ topic: 'אינטגרלים', note: 'אין מבחני עבר' }],
        }),
        examResult({ exam_id: 'e2', status: 'failed', error: 'analysis_invalid', tasks: 0 }),
      ],
    )
    const { fake } = server({ jobs: [jobFixture({ stage: 'planning', percent: 88 }), jobFixture({ status: 'done', percent: 100, result })] })
    const { router } = open(fake, '/onboarding/building?job=j1')

    expect(await screen.findByRole('heading', { name: en.building.doneTitle }, POLL)).toBeInTheDocument()
    // One row per exam (the gaps of an exam are a list of their own inside its row).
    const calculus = screen.getByText('חדו"א').closest('li')
    const physics = screen.getByText('פיזיקה').closest('li')
    expect(screen.getByText('פיזיקה').closest('[dir="auto"]')).not.toBeNull()
    const exams = screen.getByRole('list', { name: en.building.examsTitle })
    expect(exams).toContainElement(calculus)
    expect(exams).toContainElement(physics)
    expect(calculus).toHaveTextContent(en.building.examTasks(12))
    // The count sits at the end of the row, not in the subtitle under the name.
    const count = within(calculus as HTMLElement).getByText(en.building.examTasks(12))
    expect(count.closest('.text-small.text-ink-muted:not(.tabular-nums)')).toBeNull()
    expect(count).toHaveClass('tabular-nums')
    expect(within(calculus as HTMLElement).getByText('חדו"א')).toHaveClass('user-text-truncate')
    expect(calculus).toHaveTextContent(codeText('under_budget'))
    expect(calculus).toHaveTextContent('אינטגרלים')
    // The note is user content, in a block that takes its own direction.
    expect(screen.getByText('אין מבחני עבר').closest('[dir="auto"]')).not.toBeNull()
    expect(screen.getByText('אינטגרלים').closest('[dir="auto"]')).not.toBeNull()
    expect(physics).toHaveTextContent(codeText('analysis_invalid'))
    // The failed exam is marked by an icon and the words, not only by the red.
    expect(physics).toHaveTextContent(en.building.examFailed)
    expect(physics?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    // "See what’s next" (it leads to the main screen) is the only primary button of the summary.
    expect(en.building.toToday).toBe('See what’s next')
    expect(screen.getAllByRole('button').filter((button) => button.classList.contains('bg-brand'))).toHaveLength(1)
    // A partial failure is not a silent success.
    expect(screen.getByText(en.building.someFailed)).toBeInTheDocument()
    expect(screen.getByText(en.building.unscheduled(3))).toBeInTheDocument()
    expect(screen.getByText(shortfallText('חדו"א', 240, 300))).toBeInTheDocument()

    // The primary button is in the bar that is pinned to the bottom, as on every step.
    const bar = screen.getByRole('button', { name: en.building.toToday }).parentElement?.parentElement
    expect(bar).toHaveClass('fixed', 'bottom-0', 'md:sticky')

    const meReads = fake.calls('GET', '/me').length
    await user.click(screen.getByRole('button', { name: en.building.toToday }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    expect(fake.calls('GET', '/me').length).toBeGreaterThan(meReads)
    // From the old shell to the daily frame: the focus goes to the title of the main screen, not to <body>.
    const heading = await screen.findByRole('heading', { level: 1, name: FIRST })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
  })

  it('a failure card holds its buttons, the one that goes on first and primary', async () => {
    const { fake } = server({ jobs: [jobFixture({ status: 'failed', error: 'analysis_invalid' })] })
    open(fake, '/onboarding/building?job=j1')

    const alert = await screen.findByRole('alert', { name: en.building.failedTitle })
    const buttons = within(alert).getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual([en.common.retry, en.common.back])
    expect(buttons[0]).toHaveClass('bg-brand')
    expect(buttons[1]).not.toHaveClass('bg-brand')
  })

  it('failed with analysis_invalid: the reason, and "Try again" starts a new job', async () => {
    const user = userEvent.setup()
    const { fake } = server({ jobs: [jobFixture({ status: 'failed', error: 'analysis_invalid' })] })
    fake.on('POST /plans/generate', { job_id: 'j2', created: true })
    const { router } = open(fake, '/onboarding/building?job=j1')

    expect(await screen.findByRole('alert')).toHaveTextContent(codeText('analysis_invalid'))
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?job=j2')
    })
    expect(generateCalls(fake)).toHaveLength(1)
  })

  it('429: the local time the quota resets, without a retry button', async () => {
    const resetsAt = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    const { fake } = server()
    fake.on('POST /plans/generate', () => problem(429, 'ai_quota_exceeded', { limit: 3, resets_at: resetsAt }))
    open(fake)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(codeText('ai_quota_exceeded', { resets_at: resetsAt }))
    expect(alert.textContent).toMatch(/\d{2}:\d{2}/)
    expect(screen.queryByRole('button', { name: en.common.retry })).not.toBeInTheDocument()
  })

  it('409 nothing_to_analyze opens ReplanOffer, and applying it goes to the main screen', async () => {
    const user = userEvent.setup()
    const { fake, state } = server()
    fake.on('POST /plans/generate', () => problem(409, 'nothing_to_analyze'))
    fake.on('POST /plan/replan', (call: { body: unknown }) => {
      const body = call.body as { preview: boolean }
      if (!body.preview) state.done = true
      return previewFixture({ version_id: body.preview ? null : 'v1' })
    })
    const { router } = open(fake)

    const dialog = await screen.findByRole('dialog', { name: en.replan.title })
    expect(within(dialog).getByText(en.building.replanReason)).toBeInTheDocument()
    expect(screen.getByText(codeText('nothing_to_analyze'))).toBeInTheDocument()

    await user.click(await within(dialog).findByRole('button', { name: en.replan.confirm }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    expect(fake.calls('POST', '/plan/replan').at(-1)?.body).toEqual({ preview: false, basis: 'b1' })
  })

  it('failed with ai_no_credit: the reason, and an offer to schedule what was already analyzed', async () => {
    const user = userEvent.setup()
    const { fake } = server({ jobs: [jobFixture({ status: 'failed', error: 'ai_no_credit' })] })
    fake.on('POST /plan/replan', previewFixture())
    open(fake, '/onboarding/building?job=j1')

    expect(await screen.findByRole('alert')).toHaveTextContent(codeText('ai_no_credit'))
    expect(screen.queryByRole('button', { name: en.common.retry })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.building.scheduleAnalyzed }))
    expect(await screen.findByRole('dialog', { name: en.replan.title })).toBeInTheDocument()
    await waitFor(() => {
      expect(fake.calls('POST', '/plan/replan')).toHaveLength(1)
    })
  })

  it('another POST error shows the message and can be retried', async () => {
    const user = userEvent.setup()
    const { fake } = server()
    let fail = true
    fake.on('POST /plans/generate', () => (fail ? problem(503, 'database_unavailable') : { job_id: 'j1', created: true }))
    const { router } = open(fake)

    expect(await screen.findByRole('alert')).toHaveTextContent(codeText('database_unavailable'))
    fail = false
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?job=j1')
    })
  })

  it('remembers the running job for this user, and forgets it when the job is done', async () => {
    const result = resultFixture()
    const { fake } = server({ jobs: [jobFixture({ stage: 'analyzing', percent: 30 }), jobFixture({ status: 'done', percent: 100, result })] })
    open(fake)

    await waitFor(() => {
      expect(sessionStorage.getItem(JOB_KEY)).toBe('j1')
    })
    expect(await screen.findByRole('heading', { name: en.building.doneTitle }, POLL)).toBeInTheDocument()
    expect(sessionStorage.getItem(JOB_KEY)).toBeNull()
  })

  it('forgets a failed job', async () => {
    sessionStorage.setItem(JOB_KEY, 'j1')
    const { fake } = server({ jobs: [jobFixture({ status: 'failed', error: 'analysis_invalid' })] })
    open(fake, '/onboarding/building?job=j1')

    expect(await screen.findByRole('alert')).toHaveTextContent(codeText('analysis_invalid'))
    expect(sessionStorage.getItem(JOB_KEY)).toBeNull()
  })

  it('a ?job= that is not found is dropped, and the normal flow starts a job', async () => {
    sessionStorage.setItem(JOB_KEY, 'gone')
    const { fake } = server()
    fake.on('GET /jobs/gone', () => problem(404, 'not_found'))
    const { router } = open(fake, '/onboarding/building?job=gone')

    await waitFor(() => {
      expect(router.state.location.search).toBe('?job=j1')
    })
    expect(generateCalls(fake)).toHaveLength(1)
    // The router's state changes before React commits the screen whose effect remembers the job.
    await waitFor(() => {
      expect(sessionStorage.getItem(JOB_KEY)).toBe('j1')
    })
  })

  it('409 nothing_to_analyze without any exam goes back to the exams step', async () => {
    const { fake } = server()
    fake.on('GET /exams', [])
    fake.on('POST /plans/generate', () => problem(409, 'nothing_to_analyze'))
    const { router } = open(fake)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/exams')
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(fake.calls('POST', '/plan/replan')).toHaveLength(0)
  })

  it('applying the offer after nothing_to_analyze shows "Calendar updated" on the main screen', async () => {
    const user = userEvent.setup()
    const { fake, state } = server()
    fake.on('POST /plans/generate', () => problem(409, 'nothing_to_analyze'))
    fake.on('POST /plan/replan', (call: { body: unknown }) => {
      const body = call.body as { preview: boolean }
      if (!body.preview) state.done = true
      return previewFixture({ added: [{ task_id: 't1', starts_at: '2026-11-17T08:00:00Z', ends_at: '2026-11-17T09:00:00Z', part_index: 0, part_count: 1 }], version_id: body.preview ? null : 'v1' })
    })
    const { router } = open(fake)

    const dialog = await screen.findByRole('dialog', { name: en.replan.title })
    await user.click(await within(dialog).findByRole('button', { name: en.replan.confirm }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    expect(await screen.findByText(en.replan.applied)).toBeInTheDocument()
  })

  it.each([
    ['a failed job', { jobs: [jobFixture({ status: 'failed', error: 'analysis_invalid' })] }, '/onboarding/building?job=j1'],
    ['an account failure', { jobs: [jobFixture({ status: 'failed', error: 'ai_no_credit' })] }, '/onboarding/building?job=j1'],
  ])('%s offers "Back" to the fixed-hours step', async (_name, options, path) => {
    const user = userEvent.setup()
    const { fake } = server(options)
    const { router } = open(fake, path)

    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: en.common.back }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(STEP_PATHS.fixedHours)
    })
  })

  it('429 offers "Back" to the fixed-hours step', async () => {
    const user = userEvent.setup()
    const { fake } = server()
    fake.on('POST /plans/generate', () => problem(429, 'ai_quota_exceeded', { limit: 3, resets_at: new Date(Date.now() + 3600000).toISOString() }))
    const { router } = open(fake)

    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: en.common.back }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(STEP_PATHS.fixedHours)
    })
  })

  describe('as the build and the ready plan (not numbered steps)', () => {
    const doneJob = (extra: Partial<GenerateResult> = {}, plan: Partial<GenerateResult['plan']> = { blocks: 46 }) =>
      jobFixture({ status: 'done', percent: 100, result: { ...resultFixture(plan), ...extra } })

    it('while building: no steps bar and no count, Archi at his scroll, the five stages as a list', async () => {
      const { fake } = server({ jobs: [jobFixture({ stage: 'validating', percent: 55 })] })
      open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByRole('heading', { level: 1, name: en.building.title })).toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: en.onboarding.stepsLabel })).not.toBeInTheDocument()
      expect(screen.queryByText(/Step \d of/)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: en.common.back })).not.toBeInTheDocument()
      expect(screen.getByAltText(en.archie.alt.wisdom)).toBeInTheDocument()
      // Said once the lists of files answered (S58 follow-up).
      expect(await screen.findByText(en.building.introUnderMinute)).toBeInTheDocument()
      const stages = screen.getByRole('list', { name: en.onboardingFlow.build.stagesLabel })
      expect(within(stages).getAllByRole('listitem').map((li) => li.textContent)).toEqual(Object.values(en.building.stages))
      await waitFor(() => {
        expect(within(stages).getByText(en.building.stages.validating).closest('li')).toHaveAttribute('aria-current', 'step')
      })
    })

    it('while the job runs the ink is written at the pace of work, and not once it failed', async () => {
      const running = server({ jobs: [jobFixture({ stage: 'validating', percent: 55 })] })
      const first = open(running.fake, '/onboarding/building?job=j1')
      await screen.findByRole('heading', { level: 1, name: en.building.title })
      expect(first.container.querySelector('[data-part="motion"]')).toHaveAttribute('data-pace', 'work')
      first.unmount()

      const failed = server({ jobs: [jobFixture({ status: 'failed', error: 'analysis_invalid' })] })
      const second = open(failed.fake, '/onboarding/building?job=j1')
      await screen.findByRole('alert', { name: en.building.failedTitle })
      expect(second.container.querySelector('[data-part="motion"]')).not.toBeNull()
      expect(second.container.querySelector('[data-part="motion"]')).not.toHaveAttribute('data-pace')
    })

    it('ready: eureka, one h1, no steps bar, the blocks and the days to the nearest exam', async () => {
      const { fake } = server({ jobs: [doneJob()] })
      fake.on('GET /exams', [
        examFixture({ id: 'e1', exam_date: dayFromToday(40) }),
        examFixture({ id: 'e2', name: 'פיזיקה', exam_date: dayFromToday(22), color_index: 1 }),
        examFixture({ id: 'e3', name: 'עבר', exam_date: dayFromToday(-3), color_index: 2 }),
      ])
      open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByRole('heading', { level: 1, name: en.building.doneTitle })).toBeInTheDocument()
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      expect(screen.getByAltText(en.archie.alt.eureka)).toBeInTheDocument()
      expect(screen.queryByRole('navigation', { name: en.onboarding.stepsLabel })).not.toBeInTheDocument()
      expect(screen.queryByText(/Step \d of/)).not.toBeInTheDocument()
      expect(screen.getByText(en.onboardingFlow.ready.summary(46, 22))).toBeInTheDocument()
    })

    it('says "tomorrow", "today" and a single block correctly, and drops the exam half with no exam ahead', () => {
      const t = en.onboardingFlow.ready
      expect(t.summary(1, 1)).toBe('I placed 1 study block on your calendar. Your first exam is tomorrow.')
      expect(t.summary(46, 0)).toContain('Your first exam is today.')
      expect(t.summary(46, null)).toBe('I placed 46 study blocks on your calendar.')
    })

    it('first_plan_xp 50: the gold chip with its accessible text comes first, then the green one', async () => {
      const { fake } = server({ jobs: [doneJob({ first_plan_xp: 50 })] })
      open(fake, '/onboarding/building?job=j1')

      const gold = await screen.findByText(en.onboardingFlow.ready.xpChip(50), undefined, POLL)
      expect(gold).toHaveAttribute('aria-hidden', 'true')
      const label = screen.getByText(en.onboardingFlow.ready.xpChipLabel(50))
      expect(label).toHaveClass('sr-only')
      const seed = screen.getByText(en.onboardingFlow.ready.seedChip)
      const chips = gold.closest('span.rounded-full')
      expect(chips).toHaveClass('bg-gold-soft', 'text-gold-ink')
      expect(chips?.parentElement).toBe(seed.closest('span.rounded-full')?.parentElement)
      expect(chips?.compareDocumentPosition(seed) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    })

    it('the number on the chip is the number from the job, not a constant', async () => {
      const { fake } = server({ jobs: [doneJob({ first_plan_xp: 75 })] })
      open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByText(en.onboardingFlow.ready.xpChip(75), undefined, POLL)).toBeInTheDocument()
      expect(screen.getByText(en.onboardingFlow.ready.xpChipLabel(75))).toBeInTheDocument()
    })

    it.each([
      ['first_plan_xp 0', { first_plan_xp: 0 }],
      ['no first_plan_xp (a job from before the XP)', {}],
    ])('%s: no gold chip and no "XP" anywhere, the green one stays', async (_name, extra) => {
      const { fake } = server({ jobs: [doneJob(extra)] })
      open(fake, '/onboarding/building?job=j1')

      expect(await screen.findByText(en.onboardingFlow.ready.seedChip, undefined, POLL)).toBeInTheDocument()
      expect(screen.queryByText(/XP/)).not.toBeInTheDocument()
      expect(document.querySelector('.bg-gold-soft')).toBeNull()
    })

    // W04 Task 16: the web no longer reads GET /progress, so a job that gave XP refreshes nothing more than one that did not.
    it('refreshes me and never the progress, with or without the XP', async () => {
      const spy = async (extra: Partial<GenerateResult>) => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
        const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
        const { fake } = server({ jobs: [doneJob(extra)] })
        const view = renderRoute('/onboarding/building?job=j1', { auth: createFakeAuth(fakeSession()), api: fake.api, queryClient })
        await screen.findByText(en.onboardingFlow.ready.seedChip, undefined, POLL)
        await waitFor(() => {
          expect(invalidate.mock.calls.some(([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(['me', 'user-a']))).toBe(true)
        })
        const refreshed = invalidate.mock.calls.some(([filters]) => JSON.stringify(filters?.queryKey) === JSON.stringify(['board', 'user-a', 'progress']))
        view.unmount()
        return refreshed
      }
      expect(await spy({ first_plan_xp: 50 })).toBe(false)
      expect(await spy({ first_plan_xp: 0 })).toBe(false)
      expect(await spy({})).toBe(false)
    })

    it('a plan that is built forgets the hours still marked in step 4; a failed one keeps them', async () => {
      setMarkedCells(new Set(['0-10']))
      const failed = open(server({ jobs: [jobFixture({ status: 'failed', error: 'analysis_invalid' })] }).fake, '/onboarding/building?job=j1')
      expect(await screen.findByText(codeText('analysis_invalid'))).toBeInTheDocument()
      expect(markedCells().size).toBe(1)
      failed.unmount()

      open(server({ jobs: [doneJob()] }).fake, '/onboarding/building?job=j1')
      await screen.findByRole('heading', { level: 1, name: en.building.doneTitle }, POLL)
      await waitFor(() => {
        expect(markedCells().size).toBe(0)
      })
    })

    // The chip reads the job's answer at run time: anything but a positive whole number shows nothing.
    it.each([
      ['absent', {}, false],
      ['null', { first_plan_xp: null }, false],
      ['0', { first_plan_xp: 0 }, false],
      ['the string "50"', { first_plan_xp: '50' }, false],
      ['50', { first_plan_xp: 50 }, true],
    ])('first_plan_xp %s: gold chip %s', async (_name, extra, shown) => {
      const { fake } = server({ jobs: [doneJob(extra as Partial<GenerateResult>)] })
      open(fake, '/onboarding/building?job=j1')
      expect(await screen.findByText(en.onboardingFlow.ready.seedChip, undefined, POLL)).toBeInTheDocument()
      expect(document.querySelector('.bg-gold-soft') !== null).toBe(shown)
      expect(screen.queryAllByText(/XP/).length > 0).toBe(shown)
    })

    it('counts the days to the exam from today in the profile’s zone, not the device’s', async () => {
      // At 21:30 UTC on 30 November it is already 1 December in Tokyo and still 30 November in
      // Honolulu. The profile takes the zone whose day is not the device's, so the device's day would
      // give the wrong count: 10 days from 1 December, 11 from 30 November.
      const now = new Date('2026-11-30T21:30:00Z')
      const deviceDay = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone, now)
      const [zone, days] = deviceDay === '2026-12-01' ? ['Pacific/Honolulu', 11] : ['Asia/Tokyo', 10]
      vi.useFakeTimers({ now, toFake: ['Date'] })
      try {
        const { fake } = server({ jobs: [doneJob()] })
        fake.on('GET /me', meFixture({ timezone: zone, onboarding_completed_at: COMPLETED_AT }))
        fake.on('GET /exams', [examFixture({ id: 'e1', exam_date: '2026-12-11' }), examFixture({ id: 'e2', name: 'פיזיקה', exam_date: '2027-01-20' })])
        open(fake, '/onboarding/building?job=j1')
        expect(await screen.findByText(en.onboardingFlow.ready.summary(46, days), undefined, POLL)).toBeInTheDocument()
      } finally {
        vi.useRealTimers()
      }
    })

    it('the ready card enters with a small hop, and with reduced motion Archi is simply there', async () => {
      mockReducedMotion(false)
      const { fake } = server({ jobs: [doneJob()] })
      const first = open(fake, '/onboarding/building?job=j1')
      await screen.findByRole('heading', { level: 1, name: en.building.doneTitle })
      const hop = first.container.querySelector('[data-part="hop"]')
      expect(hop).toHaveAttribute('data-entering')
      expect(hop?.className).toContain('motion-safe:starting:')
      first.unmount()

      mockReducedMotion(true)
      const second = open(fake, '/onboarding/building?job=j1')
      await screen.findByRole('heading', { level: 1, name: en.building.doneTitle })
      const still = second.container.querySelector('[data-part="hop"]')
      expect(still).not.toHaveAttribute('data-entering')
      expect(still?.className ?? '').not.toMatch(/starting|transition|animate/)
    })
  })
})
