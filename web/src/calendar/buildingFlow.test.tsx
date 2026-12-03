import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whyText } from '../i18n/codes'
import { en } from '../i18n/en'
import { jobKey } from '../onboarding/api'
import type { GenerateResult, Job, JobPreview, JobPreviewBlock } from '../onboarding/types'
import { expectNoAxeViolations } from '../test/axe'
import { makeBlock, makeMe, USER_ID } from '../test/boardFixtures'
import { examResult, jobFixture, resultFixture } from '../test/onboardingFixtures'
import { shortDate } from './days'
import { CAL_NOW, CAL_TODAY, CAL_TZ, makeExam, openCalendar, stubMedia } from './testFixtures'

// The calendar while the first plan is still being built (S59 Task 14): the draft blocks, the days that
// are still being written, Archi's row above the calendar, and the hand-over to the final plan.

const b = en.calendar.building
const JOB_KEY = `studyflow:onboarding-job:${USER_ID}`
const MOVED_KEY = `studyflow:onboarding-moved:${USER_ID}`
const EXAM = makeExam()

function draftBlock(overrides: Partial<JobPreviewBlock>): JobPreviewBlock {
  return {
    exam_id: EXAM.id,
    key: 'K1',
    title: 'אינטגרלים (פרק 2)',
    kind: 'learn',
    starts_at: '2026-11-25T07:00:00Z',
    ends_at: '2026-11-25T08:00:00Z',
    part_index: 1,
    part_count: 1,
    why: null,
    ...overrides,
  }
}

// Wednesday 09:00–10:00 with a reason, Wednesday 10:30–11:15 without one, Thursday 09:00–09:20 (a recall).
const FIRST = draftBlock({ why: { code: 'phase_learn' } })
const SECOND = draftBlock({ key: 'K2', title: 'Sorting', kind: 'practice', starts_at: '2026-11-25T08:30:00Z', ends_at: '2026-11-25T09:15:00Z' })
const THIRD = draftBlock({ key: 'K3', title: 'Limits', kind: 'recall', starts_at: '2026-11-26T07:00:00Z', ends_at: '2026-11-26T07:20:00Z', why: { code: 'recall_round', round: 1, days: 1 } })
const DRAFT: JobPreview = { v: 1, written_at: '2026-11-24T09:21:00Z', days: ['2026-11-25', '2026-11-26'], blocks: [FIRST, SECOND, THIRD] }

const RUNNING = jobFixture({ stage: 'analyzing', percent: 60, preview_expected: true, preview: DRAFT })

// The final plan: the first draft block kept, and a block on Friday, a day that was still being written.
const KEPT = makeBlock({ id: 'b-kept', task_title: 'אינטגרלים (פרק 2)', exam_name: EXAM.name, study_date: '2026-11-25', starts_at: FIRST.starts_at, ends_at: FIRST.ends_at })
const FRIDAY = makeBlock({ id: 'b-fri', task_title: 'Graphs', exam_name: EXAM.name, study_date: '2026-11-27', starts_at: '2026-11-27T07:00:00Z', ends_at: '2026-11-27T08:00:00Z' })

function done(plan: Partial<GenerateResult['plan']> = {}, xp?: number): Job<GenerateResult> {
  const result = resultFixture({ blocks: 20, preview: { blocks: 3, kept: 3 }, ...plan }, [examResult({ exam_id: EXAM.id })])
  return jobFixture({ status: 'done', percent: 100, preview: null, preview_expected: true, result: xp === undefined ? result : { ...result, first_plan_xp: xp } })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

// A student who moved to the calendar on job j1. `world.job` is what GET /jobs/j1 answers, and me has a
// plan only once `world.onboarded` is set, like the API after the first plan is written.
function openBuilding(job: Job<GenerateResult> = RUNNING, path = '/calendar') {
  sessionStorage.setItem(JOB_KEY, 'j1')
  sessionStorage.setItem(MOVED_KEY, 'j1')
  const world: { job: Job<GenerateResult>; onboarded: boolean; meGate: Promise<void> | null } = { job, onboarded: false, meGate: null }
  const opened = openCalendar(path, {}, (fake) => {
    fake
      .on('GET /me', async () => {
        const answer = { ...makeMe(CAL_TZ), onboarding_completed_at: world.onboarded ? '2026-11-24T09:24:00Z' : null }
        // A slow answer, when the test holds one back.
        await world.meGate
        return answer
      })
      .on({ method: 'GET', path: /^\/jobs\// }, () => world.job)
      .on('GET /exams', [EXAM])
  })
  // The job ends and the plan is written: said at once, as the next poll would.
  const finish = (job: Job<GenerateResult>, blocks = [KEPT, FRIDAY]) => {
    world.job = job
    world.onboarded = true
    opened.state.blocks = blocks
    act(() => {
      opened.queryClient.setQueryData(jobKey(USER_ID, 'j1'), job)
    })
  }
  return { ...opened, world, finish }
}

function draftName(block: JobPreviewBlock, range: string) {
  return b.draftBlockLabel(block.title, range, EXAM.name, en.board.kinds[block.kind])
}

const column = (date: string) => document.querySelector<HTMLElement>(`[data-date="${date}"]`)
const row = () => document.querySelector<HTMLElement>('[data-banner-row="building"]')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(CAL_NOW))
  sessionStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.localStorage.clear()
  sessionStorage.clear()
})

describe('the calendar while the plan is being built, on a computer', () => {
  beforeEach(() => {
    stubMedia({ desktop: true })
  })

  it('draws the draft blocks as buttons that say they are drafts, with no Done', async () => {
    openBuilding()
    expect(await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: draftName(SECOND, '10:30–11:15') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: draftName(THIRD, '09:00–09:20') })).toBeInTheDocument()
    expect(document.querySelectorAll('[data-draft]')).toHaveLength(3)
    // Each in the column of its day, and never lower than the smallest block.
    expect(column('2026-11-25')?.querySelectorAll('[data-draft]')).toHaveLength(2)
    expect(column('2026-11-26')?.querySelectorAll('[data-draft]')).toHaveLength(1)
    for (const el of document.querySelectorAll<HTMLElement>('[data-draft]')) expect(parseFloat(el.style.height)).toBeGreaterThanOrEqual(24)
    // A draft cannot be marked: no check anywhere on the grid.
    expect(document.querySelector('[data-check]')).toBeNull()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    // The title is user content: isolated in the name, and through UserText on the block.
    expect(column('2026-11-25')?.querySelector('[data-draft] bdi, [data-draft] [dir="auto"]')).not.toBeNull()
  })

  it('a press on a draft opens a short sheet: the block, what I say about it, and why it is on its day', async () => {
    const user = userEvent.setup()
    openBuilding()
    await user.click(await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') }))
    const sheet = within(await screen.findByRole('dialog', { name: b.draftSheetTitle }))
    expect(sheet.getByText(FIRST.title)).toBeInTheDocument()
    expect(sheet.getByText(/09:00–10:00/)).toBeInTheDocument()
    expect(sheet.getByText(b.draftSheet)).toBeInTheDocument()
    expect(sheet.getByText(en.board.why.title)).toBeInTheDocument()
    expect(sheet.getByText(whyText(FIRST.why) ?? 'missing')).toBeInTheDocument()
    // Nothing to do with a draft but read it and close.
    expect(sheet.queryByRole('button', { name: /done|defer|skip|move|lock/i })).not.toBeInTheDocument()
    await user.click(sheet.getByRole('button', { name: en.common.close }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Opened from the keyboard, and with no reason there is no "Why this day".
    screen.getByRole('button', { name: draftName(SECOND, '10:30–11:15') }).focus()
    await user.keyboard('{Enter}')
    const second = within(await screen.findByRole('dialog', { name: b.draftSheetTitle }))
    expect(second.getByText(b.draftSheet)).toBeInTheDocument()
    expect(second.queryByText(en.board.why.title)).not.toBeInTheDocument()
  })

  it('marks the days after the draft as still being written, and not the first days', async () => {
    openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    for (const date of ['2026-11-27', '2026-11-28']) expect(within(column(date) as HTMLElement).getByText(b.pendingDay)).toBeInTheDocument()
    // My row already names the days I started with, so the note in each column is for the eye only.
    for (const note of document.querySelectorAll('[data-pending-day]')) expect(note).toHaveAttribute('aria-hidden', 'true')
    for (const date of ['2026-11-22', '2026-11-23', CAL_TODAY, '2026-11-25', '2026-11-26']) {
      expect(within(column(date) as HTMLElement).queryByText(b.pendingDay)).not.toBeInTheDocument()
    }
    // A day with nothing on it yet is not called a free day while I write.
    expect(screen.queryByText(en.calendar.grid.freeDay)).not.toBeInTheDocument()
  })

  it('the side panel does not call today open or free while I write', async () => {
    openBuilding()
    const side = within(await screen.findByRole('complementary', { name: en.today.title }))
    expect(await side.findByText(en.calendar.archi.building)).toBeInTheDocument()
    for (const line of [...en.calendar.archi.openDay, ...en.calendar.archi.restDay]) expect(side.queryByText(line)).not.toBeInTheDocument()
    expect(side.queryByText(en.today.noBlocksToday)).not.toBeInTheDocument()
  })

  it('my row says what is happening, in the one live region of the build, and has no button yet', async () => {
    openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    const text = b.writing([shortDate('2026-11-25'), shortDate('2026-11-26')])
    expect(within(row() as HTMLElement).getByText(text)).toBeInTheDocument()
    const live = (row() as HTMLElement).querySelectorAll('[aria-live]')
    expect(live).toHaveLength(1)
    expect(live[0]).toHaveAttribute('aria-live', 'polite')
    expect(live[0]).toHaveTextContent(text)
    expect(within(row() as HTMLElement).queryByRole('button')).not.toBeInTheDocument()
    // First among the banner's rows.
    expect(document.querySelector('[data-banner-row]')).toBe(row())
    await expectNoAxeViolations(document.body)
  })

  it('a calendar with no draft yet (a requeue after a refresh) still says I am writing', async () => {
    openBuilding(jobFixture({ status: 'queued', preview: null, preview_expected: null }))
    expect(await screen.findByText(b.writing([]))).toBeInTheDocument()
    expect(document.querySelector('[data-draft]')).toBeNull()
    // Not the empty calendar that sends the student to add exams.
    expect(screen.queryByText(en.today.noTasks)).not.toBeInTheDocument()
    expect(within(column(CAL_TODAY) as HTMLElement).getByText(b.pendingDay)).toBeInTheDocument()
  })

  it('when the plan is done the draft gives way to the real blocks, and my row says it is ready', async () => {
    const { finish } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    finish(done())
    await waitFor(() => {
      expect(document.querySelector('[data-draft]')).toBeNull()
    })
    expect(document.querySelector('[data-block-id="b-kept"]')).not.toBeNull()
    expect(document.querySelector('[data-block-id="b-fri"]')).not.toBeNull()
    expect(screen.queryByText(b.pendingDay)).not.toBeInTheDocument()
    const live = (row() as HTMLElement).querySelector('[aria-live="polite"]')
    expect(live).toHaveTextContent(b.ready)
    // Every draft block was kept: nothing to say about changes.
    expect(row()).not.toHaveTextContent(b.changed(1))
    expect(within(row() as HTMLElement).getByRole('button', { name: b.seeSummary })).toHaveAttribute('aria-haspopup', 'dialog')
  })

  it('says how many draft blocks changed, only when some did', async () => {
    const { finish } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    finish(done({ preview: { blocks: 3, kept: 1 } }))
    await waitFor(() => {
      expect(row()).toHaveTextContent(`${b.ready} ${b.changed(2)}`)
    })
  })

  it('keeps the draft on screen until the final calendar has loaded', async () => {
    const { finish, state } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    const gate = deferred<never>()
    state.plan = gate.promise
    finish(done())
    // The job is done, and the plan is still on its way: nothing flickers.
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(document.querySelectorAll('[data-draft]')).toHaveLength(3)
    expect(row()).toHaveTextContent(b.writing([shortDate('2026-11-25'), shortDate('2026-11-26')]))
    expect(row()).not.toHaveTextContent(b.ready)
  })

  it('the button opens the summary in a sheet, with the XP chip, and closing it ends the build', async () => {
    const user = userEvent.setup()
    const { finish, router } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    finish(done({}, 50))
    await user.click(await screen.findByRole('button', { name: b.seeSummary }))
    const sheet = within(await screen.findByRole('dialog', { name: en.building.doneTitle }))
    expect(sheet.getByRole('list', { name: en.building.examsTitle })).toBeInTheDocument()
    expect(sheet.getByText(EXAM.name)).toBeInTheDocument()
    expect(sheet.getByText(en.onboardingFlow.ready.xpChip(50))).toBeInTheDocument()
    await expectNoAxeViolations(document.body)
    await user.click(sheet.getByRole('button', { name: b.summaryClose }))
    await waitFor(() => {
      expect(row()).toBeNull()
    })
    // me has the plan by now, so the flag of the move can go.
    await waitFor(() => {
      expect(sessionStorage.getItem(MOVED_KEY)).toBeNull()
    })
    expect(router.state.location.pathname).toBe('/calendar')
  })

  it('shows no XP chip when the job gave none', async () => {
    const user = userEvent.setup()
    const { finish } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    finish(done())
    await user.click(await screen.findByRole('button', { name: b.seeSummary }))
    const sheet = within(await screen.findByRole('dialog', { name: en.building.doneTitle }))
    expect(sheet.getByRole('list', { name: en.building.examsTitle })).toBeInTheDocument()
    expect(sheet.queryByText(/XP/)).not.toBeInTheDocument()
  })

  it('does not drop the flag of the move before me says the plan is there', async () => {
    const user = userEvent.setup()
    const { finish, world, router } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    // The answer of me, asked for again when the job ends, is slow.
    const slow = deferred<undefined>()
    world.meGate = slow.promise
    finish(done())
    await user.click(await screen.findByRole('button', { name: b.seeSummary }))
    const sheet = within(await screen.findByRole('dialog', { name: en.building.doneTitle }))
    await user.click(sheet.getByRole('button', { name: b.summaryClose }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(sessionStorage.getItem(MOVED_KEY)).toBe('j1')
    expect(router.state.location.pathname).toBe('/calendar')
    // me arrives with the plan: now the flag goes, and the student stays on the calendar.
    slow.resolve(undefined)
    await waitFor(() => {
      expect(sessionStorage.getItem(MOVED_KEY)).toBeNull()
    })
    expect(router.state.location.pathname).toBe('/calendar')
  })

  it('does not forget the job while the refresh of me fails', async () => {
    const { finish, world } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    const broken = Promise.reject(new Error('offline'))
    broken.catch(() => undefined)
    world.meGate = broken
    finish(done())
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(sessionStorage.getItem(JOB_KEY)).toBe('j1')
    expect(sessionStorage.getItem(MOVED_KEY)).toBe('j1')
  })

  it('two exams with the same key on one day, and two parts of one task, are told apart', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const other = draftBlock({ exam_id: 'exam-2', key: 'K1', title: 'Other', starts_at: '2026-11-25T11:00:00Z', ends_at: '2026-11-25T12:00:00Z' })
    const partOne = draftBlock({ key: 'K2', title: 'Split', starts_at: '2026-11-25T13:00:00Z', ends_at: '2026-11-25T13:30:00Z', part_index: 1, part_count: 2 })
    const partTwo = draftBlock({ key: 'K2', title: 'Split', starts_at: '2026-11-26T07:00:00Z', ends_at: '2026-11-26T07:30:00Z', part_index: 2, part_count: 2 })
    const same = draftBlock({ key: 'K2', title: 'Split', starts_at: '2026-11-25T14:00:00Z', ends_at: '2026-11-25T14:30:00Z', part_index: 2, part_count: 2 })
    openBuilding(jobFixture({ stage: 'analyzing', preview_expected: true, preview: { ...DRAFT, blocks: [FIRST, other, partOne, same, partTwo] } }))
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    const ids = [...document.querySelectorAll('[data-draft]')].map((node) => node.getAttribute('data-draft'))
    expect(ids).toHaveLength(5)
    expect(new Set(ids).size).toBe(5)
    expect(ids).toContain(`exam-2:K1:${other.starts_at}`)
    expect(errors.mock.calls.some((call) => String(call[0]).includes('same key'))).toBe(false)
  })

  it('a day of the draft with no block on it is still being written too', async () => {
    openBuilding(jobFixture({ stage: 'analyzing', preview_expected: true, preview: { ...DRAFT, blocks: [FIRST, SECOND] } }))
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    expect(within(column('2026-11-26') as HTMLElement).getByText(b.pendingDay)).toBeInTheDocument()
    expect(within(column('2026-11-25') as HTMLElement).queryByText(b.pendingDay)).not.toBeInTheDocument()
  })

  it('a poll that fails once does not strand the calendar: the next answer brings the ready plan', async () => {
    const { world, queryClient } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    let failed = false
    const original = world.job
    Object.defineProperty(world, 'job', {
      configurable: true,
      get: () => {
        if (!failed) {
          failed = true
          throw new Error('offline')
        }
        return original
      },
      set: () => undefined,
    })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: jobKey(USER_ID, 'j1') })
    })
    expect(failed).toBe(true)
    // The job ends while the poll is down; the poll that follows (every few seconds) finds it.
    Object.defineProperty(world, 'job', { configurable: true, writable: true, value: done() })
    world.onboarded = true
    await waitFor(
      () => {
        expect(row()).toHaveTextContent(b.ready)
      },
      { timeout: 9000 },
    )
  }, 15000)

  it('a failure that lasts says so, with a Retry that asks again', async () => {
    const { world, queryClient } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    const original = world.job
    let down = true
    Object.defineProperty(world, 'job', {
      configurable: true,
      get: () => {
        if (down) throw new Error('offline')
        return original
      },
      set: () => undefined,
    })
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: jobKey(USER_ID, 'j1') })
    })
    // The query's notification reaches the page a moment later.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(within(row() as HTMLElement).queryByRole('button')).not.toBeInTheDocument()
    vi.setSystemTime(new Date(new Date(CAL_NOW).getTime() + 31_000))
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: jobKey(USER_ID, 'j1') })
    })
    await waitFor(() => {
      expect(row()).toHaveTextContent(b.stalled)
    })
    down = false
    const user = userEvent.setup()
    await user.click(within(row() as HTMLElement).getByRole('button', { name: b.retry }))
    await waitFor(() => {
      expect(row()).not.toHaveTextContent(b.stalled)
    })
  }, 15000)

  it('the days after the draft come in one after the other', async () => {
    const { finish } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    finish(done())
    await waitFor(() => {
      expect(column('2026-11-27')).toHaveAttribute('data-reveal', '0')
    })
    expect(column('2026-11-28')).toHaveAttribute('data-reveal', '1')
    // The first days were already on screen: they do not come in again.
    expect(column('2026-11-25')).not.toHaveAttribute('data-reveal')
    expect(column('2026-11-26')).not.toHaveAttribute('data-reveal')
  })

  it('with reduced motion the final calendar is there at once', async () => {
    stubMedia({ desktop: true, reducedMotion: true })
    const { finish } = openBuilding()
    await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })
    finish(done())
    await waitFor(() => {
      expect(document.querySelector('[data-block-id="b-fri"]')).not.toBeNull()
    })
    expect(document.querySelector('[data-reveal]')).toBeNull()
  })

  it('a calendar that is not being built shows none of it', async () => {
    openCalendar('/calendar', { blocks: [KEPT] })
    await waitFor(() => {
      expect(document.querySelector('[data-block-id="b-kept"]')).not.toBeNull()
    })
    expect(row()).toBeNull()
    expect(document.querySelector('[data-draft]')).toBeNull()
    expect(screen.queryByText(b.pendingDay)).not.toBeInTheDocument()
    expect(document.querySelector('[data-reveal]')).toBeNull()
  })
})

describe('the calendar while the plan is being built, on a phone', () => {
  beforeEach(() => {
    stubMedia()
  })

  it('today shows my row and the grid, not the empty calendar', async () => {
    openBuilding()
    expect(await screen.findByText(b.writing([shortDate('2026-11-25'), shortDate('2026-11-26')]))).toBeInTheDocument()
    expect(screen.queryByText(en.today.noTasks)).not.toBeInTheDocument()
    expect(column(CAL_TODAY)).not.toBeNull()
  })

  it('the sheet of today’s blocks says I am still writing, not that the day is empty', async () => {
    const user = userEvent.setup()
    openBuilding()
    await screen.findByText(b.writing([shortDate('2026-11-25'), shortDate('2026-11-26')]))
    await user.click(screen.getByRole('button', { name: en.today.blocks }))
    const sheet = within(await screen.findByRole('dialog', { name: en.today.blocks }))
    expect(sheet.getByText(en.calendar.archi.building)).toBeInTheDocument()
    expect(sheet.queryByText(en.today.noBlocksToday)).not.toBeInTheDocument()
  })

  it('the strip of days counts the draft blocks and shows their dot, so the first days are found from today', async () => {
    openBuilding()
    const strip = within(await screen.findByRole('group', { name: en.calendar.side.stripLabel }))
    const wednesday = await strip.findByRole('button', { name: en.calendar.side.stripDay('Wed', 25, 2) })
    expect(wednesday.querySelectorAll('[data-dot]')).toHaveLength(1)
    expect(strip.getByRole('button', { name: en.calendar.side.stripDay('Thu', 26, 1) })).toBeInTheDocument()
    expect(strip.getByRole('button', { name: en.calendar.side.stripDay('Fri', 27, 0) }).querySelector('[data-dot]')).toBeNull()
  })

  it('a day of the draft shows its blocks, and a later day says it is still being written', async () => {
    const first = openBuilding(RUNNING, '/calendar?date=2026-11-25')
    expect(await screen.findByRole('button', { name: draftName(FIRST, '09:00–10:00') })).toBeInTheDocument()
    expect(screen.queryByText(b.pendingDay)).not.toBeInTheDocument()
    first.unmount()

    openBuilding(RUNNING, '/calendar?date=2026-11-27')
    expect(await screen.findByText(b.pendingDay)).toBeInTheDocument()
    expect(document.querySelector('[data-draft]')).toBeNull()
  })
})
