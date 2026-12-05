import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Block } from '../board/types'
import { en } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import { makeBlock, makeMe, makePlan, USER_ID } from '../test/boardFixtures'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { calendarPath } from './paths'
import type { Next } from './types'

// The week list (W04 Task 13) through the real routes: ?view=list of the calendar, against a fake server. The clock
// stands at Monday 16 November 2026, 15:20 in Jerusalem: the list is that day and the six after it.

const NOW = '2026-11-16T13:20:00Z'
const TODAY = '2026-11-16'
const LIST = calendarPath({ view: 'list' })
const at = (hours: number, minutes = 0, date = TODAY) => new Date(Date.parse(`${date}T00:00:00Z`) + ((hours - 2) * 60 + minutes) * 60_000).toISOString()
const LONG = 'תרגול: תכנון דינמי, בעיית התרמיל ותת-מחרוזת משותפת ארוכה ביותר'

const NEXT = makeBlock({ id: 'b-next', task_title: 'לתרגל מסלולים קצרים', exam_name: 'אלגוריתמים', starts_at: at(16), ends_at: at(16, 45) })
// Listed after the next one although it is placed first in the array: the order is the hours.
const EARLIER = makeBlock({ id: 'b-earlier', task_title: 'לעבור על תרגול 7', exam_name: 'הסתברות', starts_at: at(10), ends_at: at(10, 30), state: 'overdue' })
const LATER = makeBlock({ id: 'b-later', task_title: LONG, exam_name: 'הסתברות', starts_at: at(17, 15), ends_at: at(17, 40) })
const DONE = makeBlock({ id: 'b-done', task_title: 'בלוק שבוצע', starts_at: at(9), ends_at: at(9, 45), status: 'done', state: 'done' })
const GONE = makeBlock({ id: 'b-gone', task_title: 'בלוק שהוחלף', starts_at: at(19), ends_at: at(19, 30), status: 'missed', state: 'missed' })
const WED = makeBlock({ id: 'b-wed', task_title: 'חזרה: עצי חיפוש', exam_name: 'מבני נתונים', starts_at: at(11, 0, '2026-11-18'), ends_at: at(13, 0, '2026-11-18'), study_date: '2026-11-18' })
const SUN_AFTER = makeBlock({ id: 'b-sun', task_title: 'סימולציה', starts_at: at(18, 0, '2026-11-22'), ends_at: at(18, 50, '2026-11-22'), study_date: '2026-11-22' })
// Past the sixth day: not on the list.
const TOO_FAR = makeBlock({ id: 'b-far', task_title: 'רחוק מדי', starts_at: at(9, 0, '2026-11-23'), ends_at: at(9, 30, '2026-11-23'), study_date: '2026-11-23' })

const BLOCKS: Block[] = [WED, LATER, DONE, NEXT, GONE, EARLIER, SUN_AFTER, TOO_FAR]

function nextOf(block: Block): Next {
  return {
    state: 'task',
    date: TODAY,
    block: { ...block, minutes: 45, days_to_exam: 51 },
    then: null,
    move_to: null,
    today: { total: 3, done: 1 },
    week: { days: [{ date: TODAY, done: 1 }], done: 1 },
  }
}

function open(setup: (fake: FakeApi) => void = () => undefined) {
  const fake = createFakeApi()
    .on('GET /me', makeMe())
    .on('GET /next', nextOf(NEXT))
    .on({ method: 'GET', path: /^\/plan/ }, makePlan(BLOCKS, { from: TODAY, to: '2026-11-22' }))
  setup(fake)
  const rendered = renderRoute(LIST, { auth: createFakeAuth(fakeSession({ id: USER_ID })), api: fake.api })
  return { fake, ...rendered }
}

const user = userEvent.setup()
const loaded = () => screen.findByText('לתרגל מסלולים קצרים')
const sections = () => screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.closest('section') as HTMLElement)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) })
})

afterEach(() => {
  vi.useRealTimers()
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('WeekList', () => {
  it('asks the plan with no range, and shows the title at 44', async () => {
    const { fake } = open()
    await loaded()
    expect(fake.calls('GET', '/plan')).not.toHaveLength(0)
    const title = screen.getByRole('heading', { level: 1, name: en.week.title })
    expect(title).toHaveClass('font-wn-display', 'text-wn-title-sm', 'font-semibold', 'tracking-wn-title', 'px-1')
  })

  it('shows seven days in order, the first "Today · ..."', async () => {
    open()
    await loaded()
    const heads = screen.getAllByRole('heading', { level: 2 })
    expect(heads.map((h2) => h2.textContent)).toEqual([
      'Today · Mon 16', 'Tue 17', 'Wed 18', 'Thu 19', 'Fri 20', 'Sat 21', 'Sun 22',
    ])
    expect(heads[0]?.firstElementChild).toHaveClass('text-wn-label', 'font-semibold', 'tracking-wn-label', 'uppercase')
    expect(heads[1]?.querySelector('.text-wn-muted')).not.toBeNull()
    expect(heads[0]?.closest('section')?.parentElement).toHaveClass('flex', 'flex-col', 'gap-5.5', 'px-1')
    expect(heads[0]?.closest('section')).toHaveClass('flex', 'flex-col', 'gap-2.5')
  })

  it('lists the planned blocks of a day by their hours, not the done, replaced or distant ones', async () => {
    open()
    await loaded()
    const [today, , wed, , , , sun] = sections() as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement]
    const titles = (section: HTMLElement) => within(section).queryAllByRole('listitem').map((li) => li.querySelector('.text-wn-lead-sm')?.textContent)
    expect(titles(today)).toEqual(['לעבור על תרגול 7', 'לתרגל מסלולים קצרים', LONG])
    expect(titles(wed)).toEqual(['חזרה: עצי חיפוש'])
    expect(titles(sun)).toEqual(['סימולציה'])
    for (const gone of ['בלוק שבוצע', 'בלוק שהוחלף', 'רחוק מדי']) expect(screen.queryByText(gone)).not.toBeInTheDocument()
  })

  it('a line: the mark, the title and the exam, and the length at the far end', async () => {
    open()
    await loaded()
    const row = screen.getByText('חזרה: עצי חיפוש').closest('li') as HTMLElement
    expect(row).toHaveClass('flex', 'items-center', 'gap-3.5', 'min-h-11')
    expect(row.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(row.firstElementChild).toHaveClass('size-3', 'rounded-full', 'shrink-0')
    const column = screen.getByText('חזרה: עצי חיפוש').closest('.min-w-0') as HTMLElement
    expect(column).toHaveClass('min-w-0', 'flex-1')
    expect(screen.getByText('חזרה: עצי חיפוש')).toHaveAttribute('dir', 'auto')
    expect(screen.getByText('חזרה: עצי חיפוש').closest('.text-wn-lead-sm')).toHaveClass('font-semibold')
    const exam = within(row).getByText('מבני נתונים')
    expect(exam).toHaveAttribute('dir', 'auto')
    expect(exam.parentElement).toHaveClass('text-wn-small', 'text-wn-muted')
    const length = within(row).getByText('2 h')
    expect(length).toHaveClass('text-wn-small', 'font-medium', 'text-wn-muted', 'whitespace-nowrap')
  })

  it('a long title breaks onto lines and does not push the length out', async () => {
    open()
    await loaded()
    const title = screen.getByText(LONG)
    expect(title.closest('.min-w-0')).toHaveClass('min-w-0', 'flex-1')
    const classes = `${title.className} ${title.parentElement?.className ?? ''}`
    expect(classes).toMatch(/wrap-anywhere/)
    expect(classes).not.toMatch(/truncate/)
    expect(screen.getByText('25 min')).toHaveClass('whitespace-nowrap')
  })

  it('marks the next block: lime in ink, a word for a screen reader; the others a faint ring', async () => {
    open()
    await loaded()
    const next = screen.getByText('לתרגל מסלולים קצרים').closest('li') as HTMLElement
    expect(next.firstElementChild).toHaveClass('bg-wn-lime', 'text-wn-ink', 'border-2')
    expect(within(next).getByText(en.calendar.state.next)).toHaveClass('sr-only')
    const other = screen.getByText(LONG).closest('li') as HTMLElement
    expect(other.firstElementChild).toHaveClass('text-wn-faint', 'border-2')
    expect(within(other).queryByText(en.calendar.state.next)).not.toBeInTheDocument()
    expect(document.querySelectorAll('.sr-only').length).toBeGreaterThan(0)
    expect(screen.getAllByText(en.calendar.state.next, { selector: '.sr-only' })).toHaveLength(1)
  })

  it('a day with nothing planned is one line of rest, with an ordinary mark', async () => {
    open()
    await loaded()
    const thursday = sections()[3] as HTMLElement
    const rows = within(thursday).getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent(en.week.rest)
    expect(rows[0]?.firstElementChild).toHaveClass('text-wn-faint')
    expect(within(rows[0] as HTMLElement).getByText(en.week.rest)).toHaveClass('text-wn-lead-sm', 'font-semibold')
    expect(screen.getAllByText(en.week.rest)).toHaveLength(4)
  })

  it('each day is a list of its own', async () => {
    open()
    await loaded()
    expect(screen.getAllByRole('list')).toHaveLength(7)
  })

  it('has no axe violation', async () => {
    open()
    await loaded()
    await expectNoAxeViolations()
  })
})

describe('WeekList, in Hebrew', () => {
  it('speaks Hebrew, right to left', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    open((fake) => fake.on('GET /me', { ...makeMe(), locale: 'he' }))
    await loaded()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(screen.getByRole('heading', { level: 1, name: he.week.title })).toBeInTheDocument()
    const heads = screen.getAllByRole('heading', { level: 2 })
    expect(heads[0]?.textContent).toMatch(/^היום · /)
    expect(heads[0]?.textContent).toContain('16')
    expect(heads[1]?.textContent).not.toMatch(/^היום/)
    expect(screen.getAllByText(he.week.rest)).toHaveLength(4)
    expect(screen.getByText(he.calendar.state.next, { selector: '.sr-only' })).toBeInTheDocument()
    expect(screen.getByText(he.common.duration(45))).toBeInTheDocument()
    await expectNoAxeViolations()
  })
})

describe('WeekList, loading, error and no network', () => {
  it('while it loads: the title, and "Loading" for a screen reader', async () => {
    open((fake) => fake.on({ method: 'GET', path: /^\/plan/ }, () => new Promise(() => undefined)))
    expect(await screen.findByRole('heading', { level: 1, name: en.week.title })).toBeInTheDocument()
    expect(screen.getByText(en.common.loading)).toHaveClass('sr-only')
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0)
    await expectNoAxeViolations()
  })

  it('when it fails: says so, and "Try again" asks again', async () => {
    let fail = true
    open((fake) => fake.on({ method: 'GET', path: /^\/plan/ }, () => (fail ? problem(500, 'internal_error') : makePlan(BLOCKS))))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.common.loadError)
    await expectNoAxeViolations()
    fail = false
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    expect(await loaded()).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('with no network: the saved list, and a line that says so', async () => {
    open()
    await loaded()
    act(() => {
      onlineManager.setOnline(false)
    })
    const notice = await waitFor(() => {
      const found = document.querySelector('[data-offline-notice]')
      expect(found).not.toBeNull()
      return found
    })
    expect(notice).toHaveTextContent(en.common.offline)
    expect(screen.getByText('לתרגל מסלולים קצרים')).toBeInTheDocument()
    await expectNoAxeViolations()
  })
})
