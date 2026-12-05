import { screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { examColor } from '../ui/examColor'
import { COMPLETED_AT, examFixture, meFixture } from '../test/onboardingFixtures'
import { addDays, dayMonth, longDate, weekdayShort } from './dates'
import { problem } from '../test/fakeApi'
import { EXAM, TODAY, blockFixture, examServer, openRoute, planFixture, taskFixture } from '../test/examFixtures'
import { expectNoAxeViolations } from '../test/axe'

const t = en.exam
const f = en.onboardingExams

function dayName(day: string) {
  return t.timeline.day(weekdayShort(day), dayMonth(day))
}

afterEach(() => {
  vi.useRealTimers()
})

// The study day (S09): before the wake time it is still the day before, and GET /plan filters by it.
describe('ExamPage study day', () => {
  function atJerusalem(utc: string) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(utc))
    const fake = examServer({ exams: [examFixture({ exam_date: '2026-11-26' })] }).on(
      'GET /me',
      meFixture({ onboarding_completed_at: COMPLETED_AT, timezone: 'Asia/Jerusalem', wake_time: '08:00' }),
    )
    openRoute(fake, '/exams/e1')
    return fake
  }

  it('at 01:00 with wake 08:00 the timeline asks GET /plan from yesterday', async () => {
    // 23:00Z on 20.11 is 01:00 on 21.11 in Jerusalem.
    const fake = atJerusalem('2026-11-20T23:00:00Z')
    await waitFor(() => {
      expect(fake.calls('GET', '/plan?from=2026-11-20&to=2026-11-25')).toHaveLength(1)
    })
    const list = await screen.findByRole('list', { name: t.timeline.listLabel })
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)
    await expectNoAxeViolations()
  })

  it('at 09:00 the timeline asks GET /plan from today', async () => {
    const fake = atJerusalem('2026-11-21T07:00:00Z')
    await waitFor(() => {
      expect(fake.calls('GET', '/plan?from=2026-11-21&to=2026-11-25')).toHaveLength(1)
    })
    expect(fake.calls('GET').some((c) => c.path.startsWith('/plan?from=2026-11-20'))).toBe(false)
  })

  it('at 01:00 the days left and the edit form still count calendar days (the API checks exam_date > calendar today)', async () => {
    atJerusalem('2026-11-20T23:00:00Z')
    // 21.11 to 26.11: 5 calendar days, not 6.
    // The h1 is on screen from the first render (the generic title while loading), so wait for the header itself.
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect((await screen.findAllByText(t.inDays(5))).length).toBeGreaterThan(0)
  })
})

// S48 Task 10: GET /plan says how much of an exam's planned work is past the student's measured pace
// (over_pace, by exam). The plan itself is unchanged, and the note says so.
describe('ExamPage over the usual pace', () => {
  function withOverPace(over_pace: { exam_id: string; minutes: number }[] | undefined) {
    const fake = examServer({ blocks: [blockFixture()] })
    if (over_pace !== undefined) fake.on({ method: 'GET', path: /^\/plan\?/ }, planFixture([blockFixture()], { over_pace }))
    openRoute(fake, '/exams/e1')
  }

  it('180 minutes over the pace: the card "Until the exam" says about 3 hours may not get done', async () => {
    withOverPace([{ exam_id: 'e1', minutes: 180 }])
    const note = await screen.findByText(t.overPace(180))
    expect(note).toHaveTextContent('3 hours')
    expect(screen.getByRole('region', { name: t.timeline.title })).toContainElement(note)
    // On the screen from the start: ordinary content, not an announcement.
    expect(note.closest('[role="status"], [role="alert"]')).toBeNull()
    await expectNoAxeViolations()
  })

  it('nothing over the pace, or only for another exam: no note', async () => {
    withOverPace([{ exam_id: 'e2', minutes: 180 }])
    await screen.findByRole('list', { name: t.timeline.listLabel })
    await waitFor(() => {
      expect(screen.getByRole('list', { name: t.timeline.listLabel }).querySelector('[data-mark="planned"]')).not.toBeNull()
    })
    expect(screen.queryByText(/usual pace/)).not.toBeInTheDocument()
  })

  it('an answer without over_pace (an older API, or 0 minutes) shows no note', async () => {
    withOverPace(undefined)
    await waitFor(() => {
      expect(screen.getByRole('list', { name: t.timeline.listLabel }).querySelector('[data-mark="planned"]')).not.toBeNull()
    })
    expect(screen.queryByText(/usual pace/)).not.toBeInTheDocument()
  })
})

describe('ExamPage', () => {
  it('an unknown exam shows a not-found message with a link back to the list', async () => {
    openRoute(examServer(), '/exams/nope')
    expect(await screen.findByText(t.notFound)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.backToList })).toHaveAttribute('href', '/exams')
    // LTR: "back" points left.
    expect(screen.getByRole('link', { name: t.backToList }).querySelector('svg')).toHaveClass('lucide-chevron-left')
  })

  it('the h1 is there at once: the generic title while the exams load, then the name of the exam', async () => {
    let answer: (value: unknown) => void = () => undefined
    const fake = examServer().on(
      'GET /exams',
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    openRoute(fake, '/exams/e1')
    expect(await screen.findByRole('heading', { level: 1, name: t.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: t.backToList })).toHaveAttribute('href', '/exams')
    // One status, a card over the list (S29 Task 3): "Loading…" is heard once, not twice.
    const statuses = screen.getAllByRole('status').filter((el) => el.textContent === en.common.loading)
    expect(statuses).toHaveLength(1)
    expect(statuses[0]?.querySelector('[data-skeleton-card]')).not.toBeNull()
    expect(statuses[0]?.querySelector('[data-skeleton-row]')).not.toBeNull()
    answer([EXAM])
    const heading = await screen.findByRole('heading', { level: 1, name: EXAM.name })
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    // The exam name is user content: a Hebrew name in the h1 takes its own direction.
    expect(within(heading).getByText(EXAM.name).closest('[dir="auto"]')).not.toBeNull()
  })

  it('a failed load keeps the h1 and offers to try again', async () => {
    const user = userEvent.setup()
    const fake = examServer().on('GET /exams', problem(500, 'internal_error'))
    openRoute(fake, '/exams/e1')
    const alert = await screen.findByRole('alert')
    // The error replaces the whole screen (S58 Task 16, E2): centred, with no character since W04 Task 16.
    expect(alert).toHaveClass('items-center', 'text-center')
    expect(alert.querySelector('[data-mood]')).toBeNull()
    expect(alert).toHaveTextContent('Something went wrong on my side. Please try again in a moment.')
    expect(screen.getByRole('heading', { level: 1, name: t.title })).toBeInTheDocument()
    const before = fake.calls('GET', '/exams').length
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    await waitFor(() => {
      expect(fake.calls('GET', '/exams').length).toBeGreaterThan(before)
    })
  })

  it('the header is one quiet line (date, days left, difficulty), and the edit button shows the edit label', async () => {
    openRoute(examServer(), '/exams/e1')
    const heading = await screen.findByRole('heading', { level: 1, name: EXAM.name })
    const line = heading.nextElementSibling
    expect(line).toHaveTextContent(
      `${longDate(EXAM.exam_date)}, ${t.inDays(5)}. ${f.difficultyOf(f.difficultyLevels[EXAM.difficulty - 1] ?? '')}`,
    )
    // An icon button named for what it opens, as in the prototype.
    expect(screen.getByRole('button', { name: t.header.editLabel })).toHaveTextContent('')
  })

  // S29 Task 7: at 200% text the name was squeezed between the initial and the pencil and broke inside its words.
  // jsdom has no layout, so this checks what gives it room: the row wraps, the name asks for 10rem before it shares
  // a line, and the pencil keeps to the end side when it drops under the name.
  it('the header row wraps: the name takes a line of its own before it is squeezed', async () => {
    openRoute(examServer(), '/exams/e1')
    const heading = await screen.findByRole('heading', { level: 1, name: EXAM.name })
    const box = heading.closest('.flex-1')
    expect(box).toHaveClass('min-w-0', 'flex-1', 'basis-40')
    expect(box?.parentElement).toHaveClass('flex', 'flex-wrap', 'items-center', 'gap-3')
    expect(screen.getByRole('button', { name: t.header.editLabel })).toHaveClass('ms-auto')
  })

  it('the initial beside the name is in the colour of the exam, and the name is the only h1', async () => {
    const { container } = openRoute(examServer(), '/exams/e1')
    const heading = await screen.findByRole('heading', { level: 1, name: EXAM.name })
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const colour = examColor(EXAM.color_index)
    const initial = container.querySelector(`span[aria-hidden="true"].${colour.soft}.${colour.text}`)
    expect(initial).toHaveTextContent('ח')
    expect(initial).toHaveClass('size-[44px]')
    expect(heading).not.toContainElement(initial as HTMLElement)
  })

  it('the plan card says how much is done, from the minutes of the tasks', async () => {
    openRoute(
      examServer({
        tasks: [
          taskFixture({ id: 't1', estimated_minutes: 60, status: 'done' }),
          taskFixture({ id: 't2', estimated_minutes: 60 }),
          taskFixture({ id: 't3', estimated_minutes: 600, status: 'skipped' }),
        ],
      }),
      '/exams/e1',
    )
    expect(await screen.findByText(en.exams.exam.timeline.progress(50))).toBeInTheDocument()
  })

  // S58 Task 16 (X3): a disabled button with "Coming soon" is gone until S30 builds the practice exam.
  it('has no practice exam button and no "Coming soon"', async () => {
    openRoute(examServer(), '/exams/e1')
    await screen.findByRole('heading', { level: 1, name: EXAM.name })
    expect(screen.queryByRole('button', { name: /practice exam/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/coming soon/i)).not.toBeInTheDocument()
  })

  it('while editing the h1 stays, the edit button goes, and the form opens under the title', async () => {
    const user = userEvent.setup()
    openRoute(examServer(), '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    expect(screen.getByRole('heading', { level: 1, name: EXAM.name })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t.header.editLabel })).not.toBeInTheDocument()
    expect(screen.getByRole('form', { name: t.header.editLabel })).toBeInTheDocument()
  })

  it('shows the exam name, date and days left', async () => {
    openRoute(examServer(), '/exams/e1')
    expect(await screen.findByRole('heading', { level: 1, name: EXAM.name })).toBeInTheDocument()
    expect(screen.getByText(longDate(EXAM.exam_date), { exact: false })).toBeInTheDocument()
    expect(screen.getAllByText(t.inDays(5)).length).toBeGreaterThan(0)
  })

  it('edits the header in place: PATCH with the changed fields, and plan_affected offers a replan', async () => {
    const user = userEvent.setup()
    const fake = examServer().on('PATCH /exams/e1', {
      exam: { ...EXAM, difficulty: 5 },
      plan_affected: true,
    })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    expect(screen.getByRole('textbox', { name: f.name })).toHaveValue(EXAM.name)
    await user.click(screen.getByRole('radio', { name: f.difficultyLevels[4] }))
    await user.click(screen.getByRole('button', { name: en.common.save }))

    await waitFor(() => {
      expect(fake.calls('PATCH', '/exams/e1').map((c) => c.body)).toEqual([{ difficulty: 5 }])
    })
    expect(await screen.findByRole('dialog')).toHaveTextContent(t.header.replanReason)
    await waitFor(() => {
      expect(fake.calls('POST', '/plan/replan')).toHaveLength(1)
    })
  })

  it('a header save without changes sends nothing and closes the form', async () => {
    const user = userEvent.setup()
    const fake = examServer()
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await user.click(screen.getByRole('button', { name: en.common.save }))
    expect(await screen.findByRole('button', { name: t.header.editLabel })).toBeInTheDocument()
    expect(fake.calls('PATCH')).toHaveLength(0)
  })

  it('cancel leaves the header as it was', async () => {
    const user = userEvent.setup()
    const fake = examServer()
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await user.clear(screen.getByRole('textbox', { name: f.name }))
    await user.click(screen.getByRole('button', { name: en.common.cancel }))
    expect(screen.getByRole('heading', { level: 1, name: EXAM.name })).toBeInTheDocument()
    expect(fake.calls('PATCH')).toHaveLength(0)
  })

  it('the timeline asks the plan from today to the day before the exam, and shows each day', async () => {
    const fake = examServer({
      blocks: [
        blockFixture(),
        // Another exam's block on the same day does not count.
        blockFixture({ id: 'b2', exam_id: 'e2', task_id: 't9' }),
        blockFixture({
          id: 'b3',
          study_date: TODAY,
          starts_at: `${TODAY}T08:00:00Z`,
          ends_at: `${TODAY}T08:45:00Z`,
          status: 'done',
        }),
      ],
    })
    openRoute(fake, '/exams/e1')
    const list = await screen.findByRole('list', { name: t.timeline.listLabel })
    await waitFor(() => {
      expect(fake.calls('GET', `/plan?from=${TODAY}&to=${addDays(TODAY, 4)}`)).toHaveLength(1)
    })

    // Today to the exam day: 6 days.
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)
    const tomorrow = await within(list).findByRole('listitem', {
      name: new RegExp(`^${dayName(addDays(TODAY, 1))}: ${t.timeline.planned(90)}`),
    })
    expect(tomorrow).toBeInTheDocument()
    expect(
      within(list).getByRole('listitem', {
        name: `${dayName(TODAY)}: ${t.timeline.planned(45)}, ${t.timeline.done(45)}, ${t.timeline.today}`,
      }),
    ).toBeInTheDocument()
    // rest_days_before_exam is 1 in the fixture: the day before the exam is a rest day.
    expect(
      within(list).getByRole('listitem', { name: new RegExp(`^${dayName(addDays(TODAY, 4))}: .*${t.timeline.restDay}`) }),
    ).toBeInTheDocument()
    expect(
      within(list).getByRole('listitem', { name: new RegExp(`^${dayName(EXAM.exam_date)}: .*${t.timeline.examDay}`) }),
    ).toBeInTheDocument()
    expect(screen.queryByText(t.timeline.farNote)).not.toBeInTheDocument()
  })

  it('an exam more than 62 days away shows 62 days and a note', async () => {
    const far = examFixture({ exam_date: addDays(TODAY, 90) })
    const fake = examServer({ exams: [far] })
    openRoute(fake, '/exams/e1')
    const list = await screen.findByRole('list', { name: t.timeline.listLabel })
    expect(within(list).getAllByRole('listitem')).toHaveLength(62)
    expect(screen.getByText(t.timeline.farNote)).toBeInTheDocument()
    await waitFor(() => {
      expect(fake.calls('GET', `/plan?from=${TODAY}&to=${addDays(TODAY, 61)}`)).toHaveLength(1)
    })
  })
})

// S48 Task 15: the hour an exam starts. Optional; the server takes "HH:MM", and null removes it.
describe('ExamPage: the start time of the exam', () => {
  const TIMED = examFixture({ exam_date: addDays(TODAY, 5), start_time: '09:00' })

  function headerLine(name: string) {
    return screen.getByRole('heading', { level: 1, name }).nextElementSibling
  }

  async function typeTime(user: ReturnType<typeof userEvent.setup>, digits: string) {
    const [hour] = within(screen.getByRole('group', { name: f.time })).getAllByRole('spinbutton')
    if (hour === undefined) throw new Error('no time segments')
    await user.click(hour)
    await user.keyboard(digits)
  }

  it('the header says the time after the date: "16 December 2026, 09:00, in 5 days."', async () => {
    openRoute(examServer({ exams: [TIMED] }), '/exams/e1')
    await screen.findByRole('heading', { level: 1, name: TIMED.name })
    expect(headerLine(TIMED.name)).toHaveTextContent(
      `${longDate(TIMED.exam_date)}, 09:00, ${t.inDays(5)}. ${f.difficultyOf(f.difficultyLevels[TIMED.difficulty - 1] ?? '')}`,
    )
    await expectNoAxeViolations()
  })

  it.each([
    ['null', examFixture({ exam_date: addDays(TODAY, 5), start_time: null })],
    ['absent (an older API)', EXAM],
  ])('an exam whose time is %s shows the date alone', async (_case, exam) => {
    openRoute(examServer({ exams: [exam] }), '/exams/e1')
    await screen.findByRole('heading', { level: 1, name: exam.name })
    expect(headerLine(exam.name)).toHaveTextContent(`${longDate(exam.exam_date)}, ${t.inDays(5)}. `)
    expect(headerLine(exam.name)).not.toHaveTextContent(/\d{2}:\d{2}/)
  })

  it('the edit form shows the saved time, and saving it unchanged sends nothing', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    const time = screen.getByRole('group', { name: f.time })
    expect(time).toHaveTextContent('09:00')
    // React Aria adds the chosen time ("Selected Time: 09:00") before the hint.
    expect(time).toHaveAccessibleDescription(expect.stringContaining(f.timeHint))
    await expectNoAxeViolations()
    await user.click(screen.getByRole('button', { name: en.common.save }))
    expect(await screen.findByRole('button', { name: t.header.editLabel })).toBeInTheDocument()
    expect(fake.calls('PATCH')).toHaveLength(0)
  })

  it('a changed time is the only field sent, and plan_affected offers the replan, as a changed date does', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] }).on('PATCH /exams/e1', { exam: { ...TIMED, start_time: '14:30' }, plan_affected: true })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await typeTime(user, '1430')
    await user.click(screen.getByRole('button', { name: en.common.save }))

    await waitFor(() => {
      expect(fake.calls('PATCH', '/exams/e1').map((c) => c.body)).toEqual([{ start_time: '14:30' }])
    })
    expect(await screen.findByRole('dialog')).toHaveTextContent(t.header.replanReason)
    await waitFor(() => {
      expect(fake.calls('POST', '/plan/replan')).toHaveLength(1)
    })
  })

  it('the same time again: the server says plan_affected false, and the toast says saved, with no replan', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] }).on('PATCH /exams/e1', { exam: { ...TIMED, name: 'x' }, plan_affected: false })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await user.type(screen.getByRole('textbox', { name: f.name }), '2')
    await user.click(screen.getByRole('button', { name: en.common.save }))
    expect(await screen.findByText(t.header.saved)).toBeInTheDocument()
    expect(fake.calls('PATCH', '/exams/e1').map((c) => c.body)).toEqual([{ name: `${TIMED.name}2` }])
    expect(fake.calls('POST', '/plan/replan')).toHaveLength(0)
  })

  it('removing the time sends start_time null', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] }).on('PATCH /exams/e1', { exam: { ...TIMED, start_time: null }, plan_affected: true })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await user.click(screen.getByRole('button', { name: f.clearTime }))
    await user.click(screen.getByRole('button', { name: en.common.save }))
    await waitFor(() => {
      expect(fake.calls('PATCH', '/exams/e1').map((c) => c.body)).toEqual([{ start_time: null }])
    })
  })

  it('a name error and a half-typed time: the focus does not jump to the time field', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] }).on('PATCH /exams/e1', { exam: TIMED, plan_affected: false })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await user.clear(screen.getByRole('textbox', { name: f.name }))
    const [, minute] = within(screen.getByRole('group', { name: f.time })).getAllByRole('spinbutton')
    if (minute === undefined) throw new Error('no minute segment')
    await user.click(minute)
    await user.keyboard('{Backspace}{Backspace}')
    await user.click(screen.getByRole('button', { name: en.common.save }))

    expect(await screen.findByText(f.timeIncomplete)).toBeInTheDocument()
    for (const segment of within(screen.getByRole('group', { name: f.time })).getAllByRole('spinbutton')) {
      expect(segment).not.toHaveFocus()
    }
    expect(fake.calls('PATCH')).toHaveLength(0)
  })

  it('a half-typed time does not remove the saved one: Save is stopped with the error on the field, and nothing is sent', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] }).on('PATCH /exams/e1', { exam: { ...TIMED, start_time: '09:45' }, plan_affected: true })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    const [, minute] = within(screen.getByRole('group', { name: f.time })).getAllByRole('spinbutton')
    if (minute === undefined) throw new Error('no minute segment')
    await user.click(minute)
    await user.keyboard('{Backspace}{Backspace}')
    await user.click(screen.getByRole('button', { name: en.common.save }))

    expect(await screen.findByText(f.timeIncomplete)).toBeInTheDocument()
    const [hour, min] = within(screen.getByRole('group', { name: f.time })).getAllByRole('spinbutton')
    expect(hour).toHaveAttribute('aria-invalid', 'true')
    expect(min).toHaveFocus()
    expect(fake.calls('PATCH')).toHaveLength(0)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await expectNoAxeViolations()

    // Finished: the error goes, and the new time is saved.
    await user.keyboard('45')
    expect(screen.queryByText(f.timeIncomplete)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.common.save }))
    await waitFor(() => {
      expect(fake.calls('PATCH', '/exams/e1').map((c) => c.body)).toEqual([{ start_time: '09:45' }])
    })
  })

  it('a half-typed time that is then removed with the X is saved as no time', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] }).on('PATCH /exams/e1', { exam: { ...TIMED, start_time: null }, plan_affected: true })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    const [, minute] = within(screen.getByRole('group', { name: f.time })).getAllByRole('spinbutton')
    if (minute === undefined) throw new Error('no minute segment')
    await user.click(minute)
    await user.keyboard('{Backspace}{Backspace}')
    await user.click(screen.getByRole('button', { name: en.common.save }))
    expect(await screen.findByText(f.timeIncomplete)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: f.clearTime }))
    expect(screen.queryByText(f.timeIncomplete)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.common.save }))
    await waitFor(() => {
      expect(fake.calls('PATCH', '/exams/e1').map((c) => c.body)).toEqual([{ start_time: null }])
    })
  })

  it('an exam without a time saved with the field untouched sends no start_time', async () => {
    const user = userEvent.setup()
    const fake = examServer().on('PATCH /exams/e1', { exam: { ...EXAM, difficulty: 5 }, plan_affected: true })
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await user.click(screen.getByRole('radio', { name: f.difficultyLevels[4] }))
    await user.click(screen.getByRole('button', { name: en.common.save }))
    await waitFor(() => {
      expect(fake.calls('PATCH', '/exams/e1')).toHaveLength(1)
    })
    expect(fake.calls('PATCH', '/exams/e1').at(0)?.body).not.toHaveProperty('start_time')
  })

  it('a 422 of the server about the time is shown as the form’s alert, and the form stays', async () => {
    const user = userEvent.setup()
    const fake = examServer({ exams: [TIMED] }).on('PATCH /exams/e1', problem(422, 'validation_error'))
    openRoute(fake, '/exams/e1')
    await user.click(await screen.findByRole('button', { name: t.header.editLabel }))
    await typeTime(user, '1430')
    await user.click(screen.getByRole('button', { name: en.common.save }))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.codes.validation_error)
    expect(screen.getByRole('group', { name: f.time })).toHaveTextContent('14:30')
  })

  it('a retake opens without a time (the server clears it): the header has none, and the form takes a new one', async () => {
    const user = userEvent.setup()
    const retake = examFixture({
      exam_date: addDays(TODAY, 5),
      sitting: 2,
      first_exam_date: addDays(TODAY, -20),
      first_grade: 55,
      start_time: null,
    })
    const fake = examServer({ exams: [retake] }).on('PATCH /exams/e1', { exam: { ...retake, start_time: '16:00' }, plan_affected: true })
    openRoute(fake, '/exams/e1')
    await screen.findByRole('heading', { level: 1, name: retake.name })
    expect(headerLine(retake.name)).not.toHaveTextContent(/\d{2}:\d{2}/)
    await user.click(screen.getByRole('button', { name: t.header.editLabel }))
    expect(screen.queryByRole('button', { name: f.clearTime })).not.toBeInTheDocument()
    await typeTime(user, '1600')
    await user.click(screen.getByRole('button', { name: en.common.save }))
    await waitFor(() => {
      expect(fake.calls('PATCH', '/exams/e1').map((c) => c.body)).toEqual([{ start_time: '16:00' }])
    })
  })

  it('a closed exam keeps its time in the header and offers no edit', async () => {
    const done = examFixture({ exam_date: addDays(TODAY, -3), state: 'done', closed_at: `${addDays(TODAY, -3)}T17:00:00Z`, start_time: '09:00' })
    openRoute(examServer({ exams: [done] }), '/exams/e1')
    await screen.findByRole('heading', { level: 1, name: done.name })
    expect(headerLine(done.name)).toHaveTextContent(`${longDate(done.exam_date)}, 09:00, `)
    expect(screen.queryByRole('button', { name: t.header.editLabel })).not.toBeInTheDocument()
  })
})
