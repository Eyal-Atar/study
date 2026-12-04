import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent, type UserEvent } from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Me } from '../api/me'
import { AppProviders } from '../app/AppProviders'
import { commitmentsKey } from '../availability/api'
import type { Commitment } from '../availability/types'
import { addDays, todayIn } from '../exam/dates'
import { en } from '../i18n/en'
import { LOCALE } from '../i18n/locale'
import { createFakeApi, problem, type ApiCall, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { BROWSER_ZONE, meFixture } from '../test/onboardingFixtures'
import { examColor } from '../ui/examColor'
import { ToastRegion } from '../ui/toast'
import { ExamsStep } from './ExamsStep'
import { clearMarkedCells, setMarkedCells } from './markedHours'
import { STEP_PATHS } from './steps'
import type { Exam, ExamCreate } from './types'
import { expectNoAxeViolations } from '../test/axe'

const t = en.onboardingExams
const f = en.onboardingFlow.feasibility

// An API with a list of exams that POST, DELETE and undo change, like the server does, and the
// profile the live estimate reads (4 hours a day, mornings and afternoons, 1 rest day).
function examsApi(initial: Exam[] = [], me: Partial<Me> = {}) {
  let exams = [...initial]
  const fake = createFakeApi()
  fake
    .on('GET /me', meFixture(me))
    .on('GET /exams', () => exams)
    .on('GET /commitments', { commitments: [] })
    .on('POST /exams', (call: ApiCall) => {
      const body = call.body as ExamCreate
      const exam: Exam = { id: `e${String(exams.length + 1)}`, ...body, created_at: '2026-11-16T08:00:00Z', color_index: 0 }
      exams = [...exams, exam]
      return { exam, plan_affected: false }
    })
    .on({ method: 'DELETE', path: /^\/exams\// }, (call: ApiCall) => {
      const id = call.path.split('/')[2]
      exams = exams.filter((e) => e.id !== id)
      return { version_id: `v-${String(id)}`, plan_affected: false }
    })
    .on('POST /plan/undo', () => {
      exams = [...initial]
      return { restored: 1, deleted: 0, replaced: [], unplaced: [] }
    })
  return fake
}

function renderExams(fake: FakeApi) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: STEP_PATHS.exams, element: <ExamsStep /> },
      { path: STEP_PATHS.materials, element: <p>materials</p> },
    ],
    { initialEntries: [STEP_PATHS.exams] },
  )
  render(
    <AppProviders
      auth={createFakeAuth(fakeSession()).client}
      api={fake.api}
      storage={createFakeStorage().client}
      queryClient={queryClient}
    >
      <RouterProvider router={router} />
      <ToastRegion />
    </AppProviders>,
  )
  return Object.assign(router, { queryClient })
}

// A local date `days` from today, as 'YYYY-MM-DD' and as its parts.
function daysFromToday(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    iso: `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    day: pad(d.getDate()),
    month: pad(d.getMonth() + 1),
    year: String(d.getFullYear()),
    date: d,
  }
}

// Types a date into the DatePicker's segments (en-IL: day, month, year).
async function typeDate(user: UserEvent, value: { day: string; month: string; year: string }) {
  const group = screen.getByRole('group', { name: t.date })
  const [first] = within(group).getAllByRole('spinbutton')
  if (first === undefined) throw new Error('no date segments')
  await user.click(first)
  await user.keyboard(value.day + value.month + value.year)
}

async function fillExam(user: UserEvent, name: string, days = 30) {
  await user.type(screen.getByRole('textbox', { name: t.name }), name)
  const date = daysFromToday(days)
  await typeDate(user, date)
  return date
}

// The exams were read: the place of the list is no longer busy. The step has no empty state: with
// no exam there is only Archi's question and the form.
async function loaded() {
  const place = document.querySelector('[data-part="exams"]')
  if (place === null) throw new Error('no place for the exams')
  await waitFor(() => {
    expect(place).toHaveAttribute('aria-busy', 'false')
  })
}

const noExamRows = () => screen.queryByRole('list', { name: t.listTitle })

// Hours marked in step 4 by an earlier test would count in this one's estimate.
beforeEach(() => {
  clearMarkedCells()
})

// An exam in three days with one rest day, in the profile's own zone: tomorrow is the only study
// day, and its study hours are 09:00–17:00 (the morning and the afternoon, an hour after waking).
const zoneToday = todayIn(BROWSER_ZONE)
const soonExam: Exam = { id: 'e1', name: 'שפת C', exam_date: addDays(zoneToday, 3), difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 0 }
const tomorrowWeekday = new Date(`${addDays(zoneToday, 1)}T00:00:00Z`).getUTCDay() as Commitment['weekday']
const busyTomorrow: Commitment = {
  id: 'c1',
  title: 'משמרת עבודה',
  kind: 'work',
  weekday: tomorrowWeekday,
  start_time: '09:00',
  end_time: '17:00',
  valid_from: '2026-11-01',
  valid_until: null,
  source_job_id: null,
  created_at: '2026-11-01T08:00:00Z',
}

describe('ExamsStep', () => {
  it('a saved busy time lowers the hours in the estimate', async () => {
    renderExams(examsApi([soonExam]).on('GET /commitments', { commitments: [busyTomorrow] }))
    expect(await screen.findByText(f.none('שפת C'))).toBeInTheDocument()
    await expectNoAxeViolations(document.body, { fragment: true })
  })

  it('the hours marked in step 4 and not saved yet count in the estimate', async () => {
    const cells = new Set<string>()
    for (let hour = 9; hour < 17; hour += 1) cells.add(`${String(tomorrowWeekday)}-${String(hour)}`)
    setMarkedCells(cells)
    renderExams(examsApi([soonExam]))
    expect(await screen.findByText(f.none('שפת C'))).toBeInTheDocument()
  })

  it('without busy time the same exam has study time', async () => {
    renderExams(examsApi([soonExam]))
    const status = await screen.findByText(/study hours/)
    expect(status).not.toHaveTextContent(f.none('שפת C'))
  })

  // The line that says the busy time is missing belongs to an estimate that counts none: shown when
  // the first GET /commitments failed, not when a refetch failed and the estimate still counts it.
  it('a failed load of the busy time gives an estimate without it, and says so', async () => {
    renderExams(examsApi([soonExam]).on('GET /commitments', problem(503, 'database_unavailable')))
    const status = await screen.findByText(/study hours/)
    expect(status).toHaveTextContent(f.noBusy)
  })

  it('a refetch of the busy time that fails keeps the estimate that counts it, without that line', async () => {
    const fake = examsApi([soonExam]).on('GET /commitments', { commitments: [busyTomorrow] })
    const { queryClient } = renderExams(fake)
    const status = (await screen.findByText(f.none('שפת C'))).closest('[role="status"]')
    fake.on('GET /commitments', problem(503, 'database_unavailable'))
    await queryClient.refetchQueries({ queryKey: commitmentsKey('user-a') })
    expect(queryClient.getQueryState(commitmentsKey('user-a'))?.status).toBe('error')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(status).toHaveTextContent(f.none('שפת C'))
    expect(status).not.toHaveTextContent(f.noBusy)
  })

  it('shows the step and Archi’s question, and with no exam only the form under it', async () => {
    renderExams(examsApi())
    expect(screen.getByRole('heading', { level: 1, name: t.title })).toBeInTheDocument()
    expect(screen.getByText(en.onboarding.stepOf(1, 4))).toBeInTheDocument()
    expect(screen.getByText(t.intro)).toBeInTheDocument()
    await loaded()
    expect(noExamRows()).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: t.name })).toBeInTheDocument()
  })

  it('Archi waves at the first step: "Hi, I’m Archi" comes with the greeting', async () => {
    renderExams(examsApi([]))
    const archi = await screen.findByRole('img', { name: en.archie.alt.joy })
    expect(archi.closest('.archie-frame')).toHaveClass('archie-wave')
  })

  it('Archi leads the real screen: he stands before his question, which is its only h1', async () => {
    const exam: Exam = { id: 'e1', name: 'שפת C', exam_date: daysFromToday(20).iso, difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 0 }
    renderExams(examsApi([exam]))
    await screen.findByRole('list', { name: t.listTitle })

    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    const [heading] = headings
    if (heading === undefined) throw new Error('no heading')
    expect(heading).toHaveTextContent(t.title)
    const archi = screen.getByRole('img', { name: en.archie.alt.joy })
    expect(archi.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Everything that answers him comes after the question, on one card.
    const name = screen.getByRole('textbox', { name: t.name })
    expect(heading.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const card = name.closest('.rounded-card')
    expect(card).not.toBeNull()
    expect(card).toContainElement(screen.getByRole('list', { name: t.listTitle }))
    expect(card).toContainElement(screen.getByText(t.intro))
  })

  it('the first step has no "Back", at the top or at the bottom', async () => {
    renderExams(examsApi())
    await loaded()
    expect(screen.queryByRole('button', { name: en.common.back })).not.toBeInTheDocument()
    const bar = screen.getByRole('button', { name: en.onboarding.continue }).parentElement
    if (bar === null) throw new Error('no actions bar')
    expect(within(bar).getAllByRole('button')).toHaveLength(1)
  })

  it('Archi answers each exam at once: the estimate appears with the first exam, changes with the next, and goes with the last', async () => {
    const user = userEvent.setup()
    // 4 hours a day and 1 rest day: an exam in 60 days leaves 58 study days, 232 hours.
    renderExams(examsApi())
    await loaded()
    const status = screen.getByRole('status')
    expect(status).toBeEmptyDOMElement()

    const far = await fillExam(user, 'אלגוריתמים', 60)
    await user.click(screen.getByRole('button', { name: t.add }))
    await waitFor(() => {
      expect(status).toHaveTextContent(f.roomy(58 * 240, 'אלגוריתמים'))
    })
    expect(far.iso > daysFromToday(1).iso).toBe(true)
    // The estimate is under the list, and before the form that adds the next exam.
    const list = screen.getByRole('list', { name: t.listTitle })
    expect(list.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(status.compareDocumentPosition(screen.getByRole('textbox', { name: t.name })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // An exam the day after tomorrow, with a rest day before it: no study day is left for it.
    await fillExam(user, 'הסתברות', 2)
    await user.click(screen.getByRole('button', { name: t.add }))
    await waitFor(() => {
      expect(status).toHaveTextContent(f.none('הסתברות'))
    })

    await user.click(screen.getByRole('button', { name: t.deleteExam('הסתברות') }))
    await waitFor(() => {
      expect(status).toHaveTextContent(f.roomy(58 * 240, 'אלגוריתמים'))
    })
    await user.click(screen.getByRole('button', { name: t.deleteExam('אלגוריתמים') }))
    await waitFor(() => {
      expect(status).toBeEmptyDOMElement()
    })
  })

  it('the estimate reads the profile: fewer hours a day make the same exam tight', async () => {
    const exam: Exam = { id: 'e1', name: 'שפת C', exam_date: daysFromToday(20).iso, difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 0 }
    // 18 study days of 30 minutes: 9 hours, under the 10 of a tight exam.
    renderExams(examsApi([exam], { daily_study_minutes: 30 }))
    expect(await screen.findByText(f.tight(18 * 30, 'שפת C'))).toBeInTheDocument()
  })

  it('each exam row has its initial in its colour, and a delete button named after it', async () => {
    const exam: Exam = { id: 'e1', name: 'שפת C', exam_date: daysFromToday(20).iso, difficulty: 4, created_at: '2026-11-16T08:00:00Z', color_index: 2 }
    renderExams(examsApi([exam]))
    const item = within(await screen.findByRole('list', { name: t.listTitle })).getByRole('listitem')
    const initial = within(item).getByText('ש')
    expect(initial).toHaveAttribute('aria-hidden', 'true')
    const colour = examColor(2)
    expect(initial).toHaveClass(colour.soft, colour.text)
    expect(t.deleteExam('שפת C')).toMatch(/^Delete: /)
    expect(within(item).getByRole('button', { name: t.deleteExam('שפת C') })).toBeInTheDocument()
  })

  it('adds an exam: POST /exams, clears the form, and lists it with its date and difficulty', async () => {
    const user = userEvent.setup()
    const fake = examsApi()
    renderExams(fake)
    await loaded()

    const date = await fillExam(user, 'אלגוריתמים')
    await user.click(screen.getByRole('radio', { name: t.difficultyLevels[3] }))
    await user.click(screen.getByRole('button', { name: t.add }))

    await waitFor(() => {
      expect(fake.calls('POST', '/exams')).toHaveLength(1)
    })
    expect(fake.calls('POST', '/exams').at(0)?.body).toEqual({ name: 'אלגוריתמים', exam_date: date.iso, difficulty: 4 })
    // S48: with no time the key is left out.
    expect(fake.calls('POST', '/exams').at(0)?.body).not.toHaveProperty('start_time')

    const list = await screen.findByRole('list', { name: t.listTitle })
    const item = within(list).getByRole('listitem')
    expect(item).toHaveTextContent('אלגוריתמים')
    // A name in any language decides its own direction.
    expect(within(item).getByText('אלגוריתמים').closest('[dir="auto"]')).not.toBeNull()
    // The name is one cut line; the list sits between two lines.
    expect(within(item).getByText('אלגוריתמים')).toHaveClass('user-text-truncate')
    expect(list).toHaveClass('border-y', 'border-line')
    // "20 January 2027": day, long month, year (en-IL).
    const longDate = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }).format(date.date)
    expect(longDate).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/)
    // One subtitle, with a comma-and-period separator and not a middle dot.
    // It may wrap (no truncate): the level the student chose must not end up behind an ellipsis.
    expect(within(item).getByText(t.details(longDate, t.difficultyLevels[3]))).not.toHaveClass('truncate')

    expect(screen.getByRole('textbox', { name: t.name })).toHaveValue('')
    expect(screen.getByRole('radio', { name: t.difficultyLevels[2] })).toBeChecked()
  })

  // S48 Task 15: the hour the exam starts, asked after the date; optional.
  describe('the start time', () => {
    async function typeTime(user: UserEvent, digits: string) {
      const [hour] = within(screen.getByRole('group', { name: t.time })).getAllByRole('spinbutton')
      if (hour === undefined) throw new Error('no time segments')
      await user.click(hour)
      await user.keyboard(digits)
    }

    it('asks it after the date and before the difficulty, with the hint, and nothing to remove while empty', async () => {
      renderExams(examsApi())
      await loaded()
      const time = screen.getByRole('group', { name: t.time })
      expect(time).toHaveAccessibleDescription(t.timeHint)
      const date = screen.getByRole('group', { name: t.date })
      const difficulty = screen.getByRole('radiogroup', { name: t.difficulty })
      expect(date.compareDocumentPosition(time) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(time.compareDocumentPosition(difficulty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(screen.queryByRole('button', { name: t.clearTime })).not.toBeInTheDocument()
      await expectNoAxeViolations(document.body, { fragment: true })
    })

    it('a typed time is sent as start_time "HH:MM", and the field is empty again for the next exam', async () => {
      const user = userEvent.setup()
      const fake = examsApi()
      renderExams(fake)
      await loaded()
      const date = await fillExam(user, 'אלגוריתמים')
      await typeTime(user, '0900')
      await expectNoAxeViolations(document.body, { fragment: true })
      await user.click(screen.getByRole('button', { name: t.add }))
      await waitFor(() => {
        expect(fake.calls('POST', '/exams').at(0)?.body).toEqual({ name: 'אלגוריתמים', exam_date: date.iso, difficulty: 3, start_time: '09:00' })
      })
      await screen.findByRole('list', { name: t.listTitle })
      await waitFor(() => {
        const [hour, minute] = within(screen.getByRole('group', { name: t.time })).getAllByRole('spinbutton')
        expect(hour).toHaveAttribute('data-placeholder', 'true')
        expect(minute).toHaveAttribute('data-placeholder', 'true')
      })
      expect(screen.queryByRole('button', { name: t.clearTime })).not.toBeInTheDocument()
    })

    it('a time typed and removed leaves start_time out of the POST', async () => {
      const user = userEvent.setup()
      const fake = examsApi()
      renderExams(fake)
      await loaded()
      const date = await fillExam(user, 'אלגוריתמים')
      await typeTime(user, '0900')
      await user.click(screen.getByRole('button', { name: t.clearTime }))
      await user.click(screen.getByRole('button', { name: t.add }))
      await waitFor(() => {
        expect(fake.calls('POST', '/exams').at(0)?.body).toEqual({ name: 'אלגוריתמים', exam_date: date.iso, difficulty: 3 })
      })
      expect(fake.calls('POST', '/exams').at(0)?.body).not.toHaveProperty('start_time')
    })

    it.each([
      ['Add exam', t.add],
      ['Continue', en.onboarding.continue],
    ])('a half-typed time stops "%s": the error is on the field, which takes the focus, and nothing is sent', async (_case, button) => {
      const user = userEvent.setup()
      const fake = examsApi()
      renderExams(fake)
      await loaded()
      await fillExam(user, 'אלגוריתמים')
      await typeTime(user, '09')
      await user.click(screen.getByRole('button', { name: button }))

      expect(await screen.findByText(t.timeIncomplete)).toBeInTheDocument()
      const [hour, minute] = within(screen.getByRole('group', { name: t.time })).getAllByRole('spinbutton')
      expect(hour).toHaveAttribute('aria-invalid', 'true')
      await waitFor(() => {
        expect(minute).toHaveFocus()
      })
      expect(fake.calls('POST', '/exams')).toHaveLength(0)
      await expectNoAxeViolations(document.body, { fragment: true })

      // Removing the half-typed time takes the error away, and the exam goes without a time.
      await user.click(screen.getByRole('button', { name: t.clearTime }))
      expect(screen.queryByText(t.timeIncomplete)).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: button }))
      await waitFor(() => {
        expect(fake.calls('POST', '/exams')).toHaveLength(1)
      })
      expect(fake.calls('POST', '/exams').at(0)?.body).not.toHaveProperty('start_time')
    })

    it('the row of an exam with a time says it after the date; a row without one is as before', async () => {
      const timed: Exam = { id: 'e1', name: 'אלגוריתמים', exam_date: '2027-01-20', difficulty: 4, created_at: '2026-11-16T08:00:00Z', color_index: 0, start_time: '09:00' }
      const plain: Exam = { id: 'e2', name: 'הסתברות', exam_date: '2027-02-03', difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 1, start_time: null }
      renderExams(examsApi([timed, plain]))
      const [first, second] = within(await screen.findByRole('list', { name: t.listTitle })).getAllByRole('listitem')
      expect(first).toHaveTextContent('20 January 2027, 09:00. Difficulty: hard')
      expect(second).toHaveTextContent('3 February 2027. Difficulty: medium')
      expect(second).not.toHaveTextContent(/\d{2}:\d{2}/)
    })

    it('"Continue" with a full form sends the time too', async () => {
      const user = userEvent.setup()
      const fake = examsApi()
      renderExams(fake)
      await loaded()
      const date = await fillExam(user, 'אלגוריתמים')
      await typeTime(user, '1345')
      await user.click(screen.getByRole('button', { name: en.onboarding.continue }))
      await waitFor(() => {
        expect(fake.calls('POST', '/exams').at(0)?.body).toEqual({ name: 'אלגוריתמים', exam_date: date.iso, difficulty: 3, start_time: '13:45' })
      })
    })

    it('a time alone is not an exam: "Continue" stays disabled without a name and a date', async () => {
      const user = userEvent.setup()
      renderExams(examsApi())
      await loaded()
      await typeTime(user, '0900')
      expect(screen.getByRole('button', { name: en.onboarding.continue })).toBeDisabled()
    })
  })

  it('defaults the difficulty to the middle', () => {
    renderExams(examsApi())
    expect(screen.getByRole('radio', { name: t.difficultyLevels[2] })).toBeChecked()
  })

  it('an empty name and a missing date show errors next to the fields, without calling the API', async () => {
    const user = userEvent.setup()
    const fake = examsApi()
    renderExams(fake)
    await loaded()

    await user.click(screen.getByRole('button', { name: t.add }))

    expect(await screen.findByText(t.nameRequired)).toBeInTheDocument()
    expect(screen.getByText(t.dateRequired)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: t.name })).toHaveAccessibleDescription(t.nameRequired)
    expect(fake.calls('POST')).toHaveLength(0)
  })

  it('a date that is not after today is an error, without calling the API', async () => {
    const user = userEvent.setup()
    const fake = examsApi()
    renderExams(fake)
    await loaded()

    await fillExam(user, 'הסתברות', 0)
    await user.click(screen.getByRole('button', { name: t.add }))

    expect(await screen.findByText(t.dateTooEarly)).toBeInTheDocument()
    expect(fake.calls('POST')).toHaveLength(0)
  })

  it('a 422 exam_in_past is shown in Hebrew as an alert', async () => {
    const user = userEvent.setup()
    const fake = examsApi().on('POST /exams', problem(422, 'exam_in_past'))
    renderExams(fake)
    await loaded()

    await fillExam(user, 'הסתברות')
    await user.click(screen.getByRole('button', { name: t.add }))

    expect(await screen.findByRole('alert')).toHaveTextContent(en.codes.exam_in_past)
    expect(screen.getByRole('textbox', { name: t.name })).toHaveValue('הסתברות')
  })

  it('delete hides the exam, shows a toast with undo, and undo sends the version_id', async () => {
    const user = userEvent.setup()
    const exam: Exam = { id: 'e1', name: 'שפת C', exam_date: daysFromToday(20).iso, difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 0 }
    const fake = examsApi([exam])
    renderExams(fake)

    await user.click(await screen.findByRole('button', { name: t.deleteExam('שפת C') }))

    const region = await screen.findByRole('region', { name: en.common.notifications })
    await within(region).findByText(t.deleted('שפת C'))
    expect(fake.calls('DELETE', '/exams/e1')).toHaveLength(1)
    await waitFor(() => {
      expect(noExamRows()).not.toBeInTheDocument()
    })

    await user.click(within(region).getByRole('button', { name: en.common.undo }))

    await waitFor(() => {
      expect(fake.calls('POST', '/plan/undo')).toHaveLength(1)
    })
    expect(fake.calls('POST', '/plan/undo').at(0)?.body).toEqual({ version_id: 'v-e1' })
    expect(await screen.findByRole('button', { name: t.deleteExam('שפת C') })).toBeInTheDocument()
  })

  it('a double press on "Add exam" sends one POST, and the button keeps its text while it is sent', async () => {
    const user = userEvent.setup()
    const fake = examsApi()
    let answer: () => void = () => undefined
    fake.on(
      'POST /exams',
      (call: ApiCall) =>
        new Promise((resolve) => {
          const body = call.body as ExamCreate
          answer = () => {
            resolve({ exam: { id: 'e1', ...body, created_at: '2026-11-16T08:00:00Z', color_index: 0 }, plan_affected: false })
          }
        }),
    )
    renderExams(fake)
    await loaded()

    await fillExam(user, 'אלגוריתמים')
    const add = screen.getByRole('button', { name: t.add })
    await user.dblClick(add)
    await user.click(add)

    await waitFor(() => {
      expect(fake.calls('POST', '/exams')).toHaveLength(1)
    })
    expect(screen.getByRole('button', { name: new RegExp(t.add) })).toHaveTextContent(t.add)
    answer()
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: t.name })).toHaveValue('')
    })
    expect(fake.calls('POST', '/exams')).toHaveLength(1)
  })

  it('a long exam name without spaces wraps inside its row and does not widen the page', async () => {
    const name = 'א'.repeat(120)
    const exam: Exam = { id: 'e1', name, exam_date: daysFromToday(20).iso, difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 0 }
    renderExams(examsApi([exam]))

    const title = await screen.findByText(name)
    expect(title.closest('.break-words')).not.toBeNull()
    // The column of the name may shrink, and the delete button keeps its 44px beside it.
    expect(title.closest('.min-w-0')).not.toBeNull()
    expect(title.closest('.truncate')).toBeNull()
    const row = title.closest('li')
    if (row === null) throw new Error('no row')
    expect(within(row).getByRole('button', { name: t.deleteExam(name) })).toHaveClass('size-touch', 'shrink-0')
  })

  it('a failed load of the exams shows the error with a retry, under the title', async () => {
    const user = userEvent.setup()
    const fake = createFakeApi().on('GET /me', meFixture()).on('GET /exams', problem(503, 'database_unavailable'))
    renderExams(fake)
    expect(screen.getByRole('heading', { level: 1, name: t.title })).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent(en.codes.database_unavailable)
    fake.on('GET /exams', [])
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    await loaded()
  })

  it('"Continue" is disabled without an exam, and goes to the materials step with one', async () => {
    const user = userEvent.setup()
    renderExams(examsApi())
    await loaded()
    const proceed = () => screen.getByRole('button', { name: en.onboarding.continue })
    expect(proceed()).toBeDisabled()
    // One green button on the screen, and it is "Continue": "Add exam" is the secondary one of the card.
    expect(screen.getByRole('button', { name: t.add })).not.toHaveClass('bg-brand')

    await fillExam(user, 'אלגוריתמים')
    await user.click(screen.getByRole('button', { name: t.add }))
    await screen.findByRole('list', { name: t.listTitle })

    await waitFor(() => {
      expect(proceed()).toBeEnabled()
    })
    expect(proceed()).toHaveClass('bg-brand')
    expect(screen.getByRole('button', { name: t.add })).not.toHaveClass('bg-brand')
    await user.click(proceed())
    expect(await screen.findByText('materials')).toBeInTheDocument()
  })

  describe('"Continue" with the form half or fully filled (S58, O2)', () => {
    const listed: Exam = { id: 'e0', name: 'שפת C', exam_date: daysFromToday(20).iso, difficulty: 3, created_at: '2026-11-16T08:00:00Z', color_index: 0 }
    const proceed = () => screen.getByRole('button', { name: en.onboarding.continue })

    it('a full form with an exam in the list: Continue adds the exam, then goes to the materials step', async () => {
      const user = userEvent.setup()
      const fake = examsApi([listed])
      renderExams(fake)
      await screen.findByRole('list', { name: t.listTitle })
      const date = await fillExam(user, 'אלגוריתמים')
      await user.click(proceed())
      expect(await screen.findByText('materials')).toBeInTheDocument()
      expect(fake.calls('POST', '/exams')).toHaveLength(1)
      expect(fake.calls('POST', '/exams').at(0)?.body).toEqual({ name: 'אלגוריתמים', exam_date: date.iso, difficulty: 3 })
    })

    it('a full form with an empty list: Continue is enabled and takes the same way', async () => {
      const user = userEvent.setup()
      const fake = examsApi()
      renderExams(fake)
      await loaded()
      expect(proceed()).toBeDisabled()
      await fillExam(user, 'אלגוריתמים')
      expect(proceed()).toBeEnabled()
      await user.click(proceed())
      expect(await screen.findByText('materials')).toBeInTheDocument()
      expect(fake.calls('POST', '/exams')).toHaveLength(1)
    })

    it('only a name: Continue shows the missing date, focuses its first segment with the error attached, and stays', async () => {
      const user = userEvent.setup()
      const fake = examsApi([listed])
      renderExams(fake)
      await screen.findByRole('list', { name: t.listTitle })
      await user.type(screen.getByRole('textbox', { name: t.name }), 'אלגוריתמים')
      await user.click(proceed())
      expect(await screen.findByText(t.dateRequired)).toBeInTheDocument()
      const [segment] = within(screen.getByRole('group', { name: t.date })).getAllByRole('spinbutton')
      await waitFor(() => {
        expect(segment).toHaveFocus()
      })
      expect(segment).toHaveAttribute('aria-invalid', 'true')
      expect(segment).toHaveAccessibleDescription(t.dateRequired)
      expect(screen.queryByText('materials')).not.toBeInTheDocument()
      expect(fake.calls('POST')).toHaveLength(0)
    })

    it('only a date: Continue shows the missing name, focuses it with the error attached, and stays', async () => {
      const user = userEvent.setup()
      const fake = examsApi([listed])
      renderExams(fake)
      await screen.findByRole('list', { name: t.listTitle })
      await typeDate(user, daysFromToday(30))
      await user.click(proceed())
      expect(await screen.findByText(t.nameRequired)).toBeInTheDocument()
      const field = screen.getByRole('textbox', { name: t.name })
      await waitFor(() => {
        expect(field).toHaveFocus()
      })
      expect(field).toHaveAttribute('aria-invalid', 'true')
      expect(field).toHaveAccessibleDescription(t.nameRequired)
      expect(screen.queryByText('materials')).not.toBeInTheDocument()
      expect(fake.calls('POST')).toHaveLength(0)
    })

    it('a full form with a date out of range: the error is on the field, which takes focus, nothing is sent', async () => {
      const user = userEvent.setup()
      const fake = examsApi([listed])
      renderExams(fake)
      await screen.findByRole('list', { name: t.listTitle })
      await fillExam(user, 'אלגוריתמים', 0)
      await user.click(proceed())
      expect(await screen.findByText(t.dateTooEarly)).toBeInTheDocument()
      const [segment] = within(screen.getByRole('group', { name: t.date })).getAllByRole('spinbutton')
      await waitFor(() => {
        expect(segment).toHaveFocus()
      })
      expect(segment).toHaveAccessibleDescription(new RegExp(t.dateTooEarly))
      expect(screen.queryByText('materials')).not.toBeInTheDocument()
      expect(fake.calls('POST')).toHaveLength(0)
    })

    it('the server refuses the exam: the step stays and the message is shown', async () => {
      const user = userEvent.setup()
      const fake = examsApi([listed]).on('POST /exams', problem(422, 'exam_in_past'))
      renderExams(fake)
      await screen.findByRole('list', { name: t.listTitle })
      await fillExam(user, 'אלגוריתמים')
      await user.click(proceed())
      expect(await screen.findByRole('alert')).toHaveTextContent(en.codes.exam_in_past)
      expect(screen.queryByText('materials')).not.toBeInTheDocument()
    })
  })

  it('while the exams load, the place of the list is a skeleton and "Continue" waits (S58, O3)', () => {
    const fake = createFakeApi().on('GET /me', meFixture()).on('GET /exams', () => new Promise(() => undefined))
    renderExams(fake)
    const place = document.querySelector('[data-part="exams"]')
    if (!(place instanceof HTMLElement)) throw new Error('no place for the exams')
    expect(place).toHaveAttribute('aria-busy', 'true')
    expect(within(place).getByRole('status')).toHaveTextContent(en.common.loading)
    expect(place.querySelectorAll('[data-skeleton-row]')).toHaveLength(2)
    expect(screen.getByRole('button', { name: en.onboarding.continue })).toBeDisabled()
  })
})
