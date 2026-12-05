import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Block, Plan } from '../board/types'
import { ltr } from '../i18n/bidi'
import { en } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import { makeBlock, makeMe, makePlan, USER_ID } from '../test/boardFixtures'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { calendarPath, NEXT_PATH } from './paths'
import type { Next, NextBlock } from './types'

// The day calendar (W04 Task 12) through the real routes and providers, against a fake server.
// The clock stands at Monday 16 November 2026, 15:20 in Jerusalem (UTC+2): the week is Sunday 15 to
// Saturday 21. Only Date is faked, so the timers of the tests themselves run.

const NOW = '2026-11-16T13:20:00Z'
const TODAY = '2026-11-16'
const WEEK_PATH = '/plan?from=2026-11-15&to=2026-11-21'

// A wall-clock time in Jerusalem on `date`, as the UTC instant the server sends.
const at = (hours: number, minutes = 0, date = TODAY) => new Date(Date.parse(`${date}T00:00:00Z`) + ((hours - 2) * 60 + minutes) * 60_000).toISOString()
// The isolates a name gets inside a label (i18n/bidi isolate), written as escapes.
const iso = (text: string) => `⁨${text}⁩`

const LONG = 'תרגול: תכנון דינמי, בעיית התרמיל ותת-מחרוזת משותפת ארוכה ביותר'

const DONE = makeBlock({ id: 'b-done', task_title: 'לקרוא הרצאה 8', exam_name: 'הסתברות', starts_at: at(9), ends_at: at(9, 45), status: 'done', state: 'done' })
const MISSED = makeBlock({ id: 'b-missed', task_title: 'לעבור על תרגול 7', exam_name: 'הסתברות', starts_at: at(10), ends_at: at(10, 45), state: 'overdue' })
const NEXT = makeBlock({ id: 'b-next', task_title: 'לתרגל מסלולים קצרים', starts_at: at(16), ends_at: at(16, 45) })
const PLANNED = makeBlock({ id: 'b-planned', task_title: LONG, exam_name: 'הסתברות', starts_at: at(17, 15), ends_at: at(17, 45) })
const GONE = makeBlock({ id: 'b-gone', task_title: 'בלוק שהוחלף', starts_at: at(19), ends_at: at(19, 30), status: 'missed', state: 'missed' })
const SKIPPED = makeBlock({ id: 'b-skipped', task_title: 'בלוק שדולג', starts_at: at(19, 30), ends_at: at(20), status: 'skipped', state: 'skipped' })
// Wednesday: one block, done. Thursday: nothing at all.
const WEDNESDAY = makeBlock({ id: 'b-wed', task_title: 'חזרה: עצי חיפוש', starts_at: at(11, 0, '2026-11-18'), ends_at: at(12, 0, '2026-11-18'), study_date: '2026-11-18', status: 'done', state: 'done' })

const BUSY: Plan['busy'] = [
  { source: 'event', id: 'ev-1', title: null, kind: null, starts_at: at(12), ends_at: at(14) },
  { source: 'commitment', id: 'c-1', title: 'עבודה', kind: 'work', starts_at: at(20), ends_at: at(22) },
]

const BLOCKS = [DONE, MISSED, NEXT, PLANNED, GONE, SKIPPED, WEDNESDAY]

function nextOf(block: Block | null): Next {
  const nextBlock: NextBlock | null = block === null ? null : { ...block, minutes: 45, days_to_exam: 51 }
  return {
    state: block === null ? 'day_done' : 'task',
    date: TODAY,
    block: nextBlock,
    then: null,
    move_to: null,
    today: { total: 4, done: 1 },
    week: { days: [{ date: TODAY, done: 1 }], done: 1 },
  }
}

function open(path = calendarPath(), setup: (fake: FakeApi) => void = () => undefined) {
  const fake = createFakeApi()
    .on('GET /me', makeMe())
    .on('GET /next', nextOf(NEXT))
    .on({ method: 'GET', path: /^\/plan/ }, makePlan(BLOCKS, { from: '2026-11-15', to: '2026-11-21', busy: BUSY }))
  setup(fake)
  const rendered = renderRoute(path, { auth: createFakeAuth(fakeSession({ id: USER_ID })), api: fake.api })
  return { fake, ...rendered }
}

function hebrew(fake: FakeApi) {
  fake.on('GET /me', { ...makeMe(), locale: 'he' })
}

const user = userEvent.setup()
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
// A block is one image with a name; the day is on screen once the next block is.
const block = (start: string) => screen.getByRole('img', { name: (name) => name.startsWith(start) })
const loaded = () => screen.findByRole('img', { name: (name) => name.startsWith(`${en.calendar.state.next}, `) })
const days = () => screen.queryAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) })
})

afterEach(() => {
  vi.useRealTimers()
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('CalendarPage, the day', () => {
  it('opens on today: the full date as the title, and the week asked from the server, Sunday to Saturday', async () => {
    const { fake } = open()
    const title = await heading('Monday, 16 November')
    expect(title).toHaveClass('font-wn-display', 'text-wn-title-xs', 'font-semibold', 'tracking-wn-title', 'px-1')
    // With the text at 200% "Wednesday" alone is wider than a phone: it breaks instead of widening the page.
    expect(title).toHaveClass('wrap-anywhere')
    await loaded()
    expect(fake.calls('GET', WEEK_PATH)).not.toHaveLength(0)
    expect(fake.calls('GET', /^\/plan/).every((call) => call.path === WEEK_PATH)).toBe(true)
  })

  it('stands alone, with the way back to the main screen and the switch of views', async () => {
    open()
    await loaded()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.calendar.back })).toHaveAttribute('href', NEXT_PATH)
    const views = screen.getByRole('radiogroup', { name: en.calendar.view })
    expect(within(views).getByRole('radio', { name: en.calendar.day })).toBeChecked()
    expect(within(views).getByRole('radio', { name: en.calendar.list })).not.toBeChecked()
  })

  it('has a button for each of the seven days, today pressed', async () => {
    open()
    await loaded()
    const strip = days()
    expect(strip).toHaveLength(7)
    // Named by their own words, with no aria-label (the letter on screen is not in the name).
    expect(strip.map((day) => day.querySelector('.sr-only')?.textContent)).toEqual(['15', 'Today, 16', '17', '18, all done', '19', '20', '21'])
    expect(strip.every((day) => !day.hasAttribute('aria-label'))).toBe(true)
    expect(strip.map((day) => day.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false', 'false', 'false', 'false'])
    expect(strip.map((day) => day.querySelector('.text-wn-caption')?.textContent)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    expect(strip[0]?.parentElement).toHaveClass('grid', 'grid-cols-7', 'gap-1')
  })

  it('dots: lime for today while it is not done, ink for a day whose blocks are all done, none otherwise', async () => {
    open()
    await loaded()
    const dot = (index: number) => days()[index]?.querySelector('.size-1\\.5')
    expect(dot(1)).toHaveClass('bg-wn-lime')
    expect(dot(3)).toHaveClass('bg-wn-ink')
    expect(dot(0)?.className).not.toMatch(/bg-wn-/)
    expect(dot(4)?.className).not.toMatch(/bg-wn-/)
  })

  it('today keeps a mark that can be seen when another day is chosen: a ring in ink, not lime on the page', async () => {
    open()
    await loaded()
    await user.click(screen.getByRole('button', { name: '17' }))
    await heading('Tuesday, 17 November')
    const today = screen.getByRole('button', { name: 'Today, 16' })
    expect(today).toHaveAttribute('aria-pressed', 'false')
    const mark = today.querySelector('.size-1\\.5')
    expect(mark).toHaveClass('border-[1.5px]', 'border-current', 'text-wn-ink')
    expect(mark?.className).not.toMatch(/bg-wn-/)
    // The full dot of a day that is all done is another thing.
    expect(screen.getByRole('button', { name: '18, all done' }).querySelector('.size-1\\.5')?.className).not.toMatch(/border/)
    await expectNoAxeViolations()
  })

  it('today with every block done is "all done", with the white dot of the chosen day', async () => {
    open(calendarPath(), (fake) => {
      fake.on({ method: 'GET', path: /^\/plan/ }, makePlan([DONE, GONE])).on('GET /next', nextOf(null))
    })
    await screen.findByRole('img', { name: (name) => name.startsWith(`${en.calendar.state.done}, `) })
    const today = screen.getByRole('button', { name: 'Today, 16, all done' })
    expect(today.querySelector('.size-1\\.5')).toHaveClass('bg-wn-white')
  })

  it('pressing a day changes the title and the address, in place', async () => {
    const { router } = open()
    await loaded()
    await user.click(screen.getByRole('button', { name: '18, all done' }))
    expect(await heading('Wednesday, 18 November')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?date=2026-11-18')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(screen.getByRole('button', { name: '18, all done' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Today, 16' })).toHaveAttribute('aria-pressed', 'false')
    expect(block(`${en.calendar.state.done}, ${iso('חזרה: עצי חיפוש')}`)).toBeInTheDocument()
    // Back on today the address is the plain one again.
    await user.click(screen.getByRole('button', { name: 'Today, 16' }))
    expect(await heading('Monday, 16 November')).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
  })

  it('opens on the day of the address when it is in this week, and on today when it is not', async () => {
    const inWeek = open(calendarPath({ date: '2026-11-18' }))
    expect(await heading('Wednesday, 18 November')).toBeInTheDocument()
    inWeek.unmount()
    for (const date of ['2026-11-22', '2026-11-14', 'nonsense']) {
      const other = open(calendarPath({ date }))
      expect(await heading('Monday, 16 November'), date).toBeInTheDocument()
      other.unmount()
    }
  })
})

describe('CalendarPage, the blocks of a day', () => {
  it('the next block is lime and named "Next", with its exam, its length and its hours', async () => {
    open()
    const next = await loaded()
    expect(next).toHaveAttribute('aria-label', `Next, ${iso('לתרגל מסלולים קצרים')}, ${iso('אלגוריתמים')}, 45 min, ${ltr('16:00–16:45')}`)
    expect(next).toHaveClass('absolute', 'start-13', 'end-0')
    expect(next.firstElementChild).toHaveClass('bg-wn-lime', 'text-wn-ink', 'h-full', 'justify-center', 'gap-0.5', 'overflow-hidden', 'rounded-xl', 'px-3')
    // The day starts at 08:00: eight hours down, and 1px under the line; 45 minutes are 38px.
    expect(next).toHaveStyle({ top: '433px', height: '38px' })
    expect(within(next).getByText('לתרגל מסלולים קצרים')).toHaveAttribute('dir', 'auto')
    expect(within(next).getByText('לתרגל מסלולים קצרים')).toHaveClass('text-wn-small', 'font-semibold')
    // The second line: the exam and the length.
    expect(within(next).getByText('אלגוריתמים')).toHaveAttribute('dir', 'auto')
    expect(within(next).getByText('אלגוריתמים').parentElement).toHaveClass('text-wn-label')
    expect(within(next).getByText('אלגוריתמים').parentElement).toHaveTextContent('אלגוריתמים · 45 min')
    expect(next.querySelector('svg')).toBeNull()
  })

  it('a planned block is lilac, with no word for its state; half an hour has no second line', async () => {
    open()
    await loaded()
    const planned = block(iso(LONG))
    expect(planned).toHaveAttribute('aria-label', `${iso(LONG)}, ${iso('הסתברות')}, 30 min, ${ltr('17:15–17:45')}`)
    expect(planned.firstElementChild).toHaveClass('bg-wn-lilac', 'text-wn-ink')
    expect(planned).toHaveStyle({ top: '501px', height: '24px' })
    expect(within(planned).queryByText('הסתברות')).not.toBeInTheDocument()
    // A long name is cut at its own end.
    expect(within(planned).getByText(LONG)).toHaveClass('user-text-truncate')
  })

  it('a block that ended with no mark is coral, with the return mark and "Missed"', async () => {
    open()
    await loaded()
    const missed = block(`${en.calendar.state.missed}, `)
    expect(missed).toHaveAttribute('aria-label', `Missed, ${iso('לעבור על תרגול 7')}, ${iso('הסתברות')}, 45 min, ${ltr('10:00–10:45')}`)
    expect(missed.firstElementChild).toHaveClass('bg-wn-coral', 'text-wn-ink')
    expect(missed.querySelector('svg')).toHaveAttribute('width', '14')
    expect(missed.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('a block that was done is grey, with the check and "Done"', async () => {
    open()
    await loaded()
    const done = block(`${en.calendar.state.done}, `)
    expect(done).toHaveAttribute('aria-label', `Done, ${iso('לקרוא הרצאה 8')}, ${iso('הסתברות')}, 45 min, ${ltr('09:00–09:45')}`)
    expect(done.firstElementChild).toHaveClass('bg-wn-surface', 'text-wn-ink')
    expect(done.querySelector('svg')).toHaveAttribute('width', '14')
  })

  it('the block the main screen shows as missed is coral, not lime', async () => {
    open(calendarPath(), (fake) => fake.on('GET /next', { ...nextOf(MISSED), state: 'missed' }))
    const missed = await screen.findByRole('img', { name: (name) => name.startsWith(`${en.calendar.state.missed}, `) })
    expect(missed.firstElementChild).toHaveClass('bg-wn-coral')
    expect(screen.queryByRole('img', { name: (name) => name.startsWith(`${en.calendar.state.next}, `) })).not.toBeInTheDocument()
  })

  it('a block that was replaced or skipped is not drawn', async () => {
    open()
    await loaded()
    expect(screen.queryByText('בלוק שהוחלף')).not.toBeInTheDocument()
    expect(screen.queryByText('בלוק שדולג')).not.toBeInTheDocument()
  })

  it('no block can be pressed', async () => {
    open()
    const next = await loaded()
    expect(next.closest('a, button')).toBeNull()
    expect(next.querySelector('a, button')).toBeNull()
    expect(next).not.toHaveAttribute('tabindex')
  })

  it('busy time is grey with grey words: "Busy" when it has no name, its name when it has one', async () => {
    open()
    await loaded()
    const unnamed = block(`${en.calendar.busy}, ${ltr('12:00–14:00')}`)
    expect(unnamed.firstElementChild).toHaveClass('bg-wn-surface')
    expect(unnamed).toHaveStyle({ top: '217px', height: '105px' })
    expect(within(unnamed).getByText(en.calendar.busy)).toHaveClass('text-wn-muted')
    const named = block(`${en.calendar.busy}, ${iso('עבודה')}, ${ltr('20:00–22:00')}`)
    expect(within(named).getByText('עבודה')).toHaveAttribute('dir', 'auto')
    expect(within(named).getByText('עבודה').closest('.text-wn-muted')).not.toBeNull()
  })

  it('draws a line for every hour, from 08:00 to the end of the last item, left to right', async () => {
    open()
    await loaded()
    for (const hour of ['8:00', '12:00', '21:00']) {
      const label = screen.getByText(hour)
      expect(label).toHaveClass('text-wn-muted')
      expect(label.parentElement).toHaveAttribute('dir', 'ltr')
      expect(label.parentElement?.parentElement).toHaveClass('w-11', '-translate-y-1.75', 'text-wn-caption', 'tabular-nums')
      expect(label.closest('[aria-hidden="true"]')).not.toBeNull()
    }
    expect(screen.queryByText('7:00')).not.toBeInTheDocument()
    expect(screen.queryByText('22:00')).not.toBeInTheDocument()
    // 08:00 to 22:00 is fourteen rows of 54px.
    expect(screen.getByText('8:00').closest('[data-day-view]')).toHaveStyle({ height: '756px' })
    expect(document.querySelectorAll('[data-day-view] .bg-wn-line')).toHaveLength(14)
  })

  it('marks now on today alone', async () => {
    open()
    await loaded()
    const now = screen.getByRole('img', { name: en.calendar.now(ltr('15:20')) })
    // 15:20 from 08:00 is 396px; the 12px dot has its middle on it.
    expect(now).toHaveStyle({ top: '390px' })
    expect(now).toHaveClass('absolute', 'start-9.5', 'end-0')
    await user.click(screen.getByRole('button', { name: '18, all done' }))
    await heading('Wednesday, 18 November')
    expect(screen.queryByRole('img', { name: en.calendar.now(ltr('15:20')) })).not.toBeInTheDocument()
  })

  it('marks now after the last item too: the hours go on to the hour of now', async () => {
    // 21:30, and the last thing of the day ended at 17:45.
    vi.setSystemTime(new Date('2026-11-16T19:30:00Z'))
    open(calendarPath(), (fake) => fake.on({ method: 'GET', path: /^\/plan/ }, makePlan(BLOCKS, { from: '2026-11-15', to: '2026-11-21' })))
    await loaded()
    expect(screen.getByText('21:00')).toBeInTheDocument()
    expect(screen.queryByText('22:00')).not.toBeInTheDocument()
    // 21:30 from 08:00 is 729px; the 12px dot has its middle on it.
    expect(screen.getByRole('img', { name: en.calendar.now(ltr('21:30')) })).toHaveStyle({ top: '723px' })
  })

  it('marks now before the first item too: the hours start at the hour of now', async () => {
    // 06:30, and the first thing of the day is at 09:00.
    vi.setSystemTime(new Date('2026-11-16T04:30:00Z'))
    open()
    await loaded()
    expect(screen.getByText('6:00')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: en.calendar.now(ltr('06:30')) })).toHaveStyle({ top: '21px' })
  })

  it('is a list in the order of the hours, with now in its place between the items', async () => {
    open()
    await loaded()
    const list = screen.getByRole('list')
    const names = within(list)
      .getAllByRole('listitem')
      .map((item) => within(item).getByRole('img').getAttribute('aria-label') ?? '')
    expect(names.map((name) => name.split(',')[0])).toEqual([
      en.calendar.state.done,
      en.calendar.state.missed,
      en.calendar.busy,
      'Now',
      en.calendar.state.next,
      // The planned block has no word for its state: its name starts with its title (cut here at its own comma).
      iso(LONG).split(',')[0],
      en.calendar.busy,
    ])
    expect(names[3]).toBe(en.calendar.now(ltr('15:20')))
    // Every item of the list is a direct child of it.
    for (const item of within(list).getAllByRole('listitem')) expect(item.parentElement).toBe(list)
  })

  it('a day with nothing on it says so, in place of the hours', async () => {
    open()
    await loaded()
    await user.click(screen.getByRole('button', { name: '19' }))
    await heading('Thursday, 19 November')
    const empty = screen.getByText(en.calendar.empty)
    expect(empty).toHaveClass('text-wn-muted')
    expect(empty.closest('p')).toHaveClass('text-wn-lead')
    expect(document.querySelector('[data-day-view]')).toBeNull()
    expect(screen.queryByText('8:00')).not.toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('has no axe violation, in English', async () => {
    open()
    await loaded()
    await expectNoAxeViolations()
  })
})

// Where the page stands when a day opens. jsdom lays nothing out, so every box is given the place its
// own `top` says, under a top part of 275px (the top row, the date and the days of a phone).
describe('CalendarPage, where a day opens', () => {
  const TOP_PART = 275
  const scrollTo = vi.fn<(options: ScrollToOptions) => void>()

  beforeEach(() => {
    scrollTo.mockClear()
    vi.spyOn(window, 'scrollTo').mockImplementation(scrollTo as unknown as typeof window.scrollTo)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const top = TOP_PART + (Number.parseFloat(this.style.top) || 0)
      return { top, bottom: top, left: 0, right: 0, x: 0, y: top, width: 0, height: 0, toJSON: () => ({}) }
    })
    window.innerHeight = 844
  })

  afterEach(() => {
    vi.restoreAllMocks()
    window.innerHeight = 768
  })

  it('stays at the top while now is in the first window: the date and the days stay in sight', async () => {
    open()
    await loaded()
    // 15:20: the mark is 275 + 390 down the page, with three hours of the window under it.
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
  })

  it('in the afternoon, with less than three hours under now, it moves so that what comes next is in the window', async () => {
    vi.setSystemTime(new Date('2026-11-16T15:20:00Z'))
    open()
    await loaded()
    // 17:20: the mark is 275 + 498 down the page; the page moves to an hour above it.
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith({ top: 719, behavior: 'instant' })
  })

  it('goes back to the top when a day stays in the first window', async () => {
    window.innerHeight = 400
    open()
    await loaded()
    scrollTo.mockClear()
    window.innerHeight = 2000
    await user.click(screen.getByRole('button', { name: '18, all done' }))
    await heading('Wednesday, 18 November')
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' })
  })

  it('draws the blocks above the line of now, so the line stops at the edge of a running block', async () => {
    open()
    await loaded()
    const next = screen.getByRole('img', { name: (name) => name.startsWith(`${en.calendar.state.next}, `) })
    expect(next).toHaveClass('z-1')
  })

  it('in the evening it opens on now, an hour under the top of the window, with no animation', async () => {
    vi.setSystemTime(new Date('2026-11-16T19:30:00Z'))
    open()
    await loaded()
    // 21:30: the mark is 275 + 723 down the page; the page moves to an hour above it.
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith({ top: 944, behavior: 'instant' })
  })

  it('does not move again when the minute changes', async () => {
    vi.setSystemTime(new Date('2026-11-16T19:30:00Z'))
    open()
    await loaded()
    expect(scrollTo).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date('2026-11-16T19:31:00Z'))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await screen.findByRole('img', { name: en.calendar.now(ltr('21:31')) })).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledTimes(1)
  })

  it('another day opens on its first item, and a day with nothing on it moves nothing', async () => {
    // A low window: the block of Wednesday at 11:00 (275 + 163 down the page) is under its first window.
    window.innerHeight = 400
    open()
    await loaded()
    scrollTo.mockClear()
    await user.click(screen.getByRole('button', { name: '18, all done' }))
    await heading('Wednesday, 18 November')
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith({ top: 384, behavior: 'instant' })
    scrollTo.mockClear()
    await user.click(screen.getByRole('button', { name: '19' }))
    await heading('Thursday, 19 November')
    expect(scrollTo).not.toHaveBeenCalled()
    // Back on today: on now again.
    await user.click(screen.getByRole('button', { name: 'Today, 16' }))
    await heading('Monday, 16 November')
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith({ top: 611, behavior: 'instant' })
  })

  it('a day that opens from the address opens on its first item', async () => {
    window.innerHeight = 400
    open(calendarPath({ date: '2026-11-18' }))
    await heading('Wednesday, 18 November')
    await screen.findByRole('img', { name: (name) => name.startsWith(`${en.calendar.state.done}, `) })
    expect(scrollTo).toHaveBeenCalledWith({ top: 384, behavior: 'instant' })
  })
})

describe('CalendarPage, in Hebrew', () => {
  it('speaks Hebrew, right to left: the title, the letters of the days, the words; the hours stay left to right', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    open(calendarPath(), hebrew)
    expect(await heading('יום שני, 16 בנובמבר')).toBeInTheDocument()
    const next = await screen.findByRole('img', { name: (name) => name.startsWith(`${he.calendar.state.next}, `) })
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(next).toHaveAttribute('aria-label', `הבא, ${iso('לתרגל מסלולים קצרים')}, ${iso('אלגוריתמים')}, ${he.common.duration(45)}, ${ltr('16:00–16:45')}`)
    expect(days().map((day) => day.querySelector('.text-wn-caption')?.textContent)).toEqual(['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'])
    expect(screen.getByRole('button', { name: 'היום, 16' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '18, הכול בוצע' })).toBeInTheDocument()
    expect(screen.getByText('16:00').parentElement).toHaveAttribute('dir', 'ltr')
    expect(screen.getByRole('img', { name: he.calendar.now(ltr('15:20')) })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: he.calendar.back })).toHaveAttribute('href', NEXT_PATH)
    expect(screen.getByRole('radio', { name: he.calendar.day })).toBeChecked()
    expect(block(`${he.calendar.busy}, ${ltr('12:00–14:00')}`)).toBeInTheDocument()
    await expectNoAxeViolations()
  })
})

describe('CalendarPage, the switch of views', () => {
  it('"List" changes the address to ?view=list in place, and shows the title of the week alone', async () => {
    const { router } = open()
    await loaded()
    await user.click(screen.getByRole('radio', { name: en.calendar.list }))
    expect(await heading(en.week.title)).toBeInTheDocument()
    expect(router.state.location.search).toBe('?view=list')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(screen.getByRole('radio', { name: en.calendar.list })).toBeChecked()
    expect(screen.getByRole('link', { name: en.calendar.back })).toBeInTheDocument()
    // With the text at 200% the way back and the switch are wider than a phone together: the switch goes under it.
    expect(screen.getByRole('link', { name: en.calendar.back }).parentElement).toHaveClass('flex', 'flex-wrap', 'gap-2')
    expect(days()).toHaveLength(0)
    expect(document.querySelector('[data-day-view]')).toBeNull()
  })

  it('"Day" goes back from the list to the day, in place, and keeps the chosen day', async () => {
    const { router } = open(calendarPath({ view: 'list', date: '2026-11-18' }))
    await heading(en.week.title)
    await user.click(screen.getByRole('radio', { name: en.calendar.day }))
    expect(await heading('Wednesday, 18 November')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?date=2026-11-18')
    expect(router.state.historyAction).toBe('REPLACE')
    expect(screen.getByRole('radio', { name: en.calendar.day })).toBeChecked()
    expect(days()).toHaveLength(7)
  })

  it('keeps the chosen day in the address when the view changes', async () => {
    const { router } = open(calendarPath({ date: '2026-11-18' }))
    await heading('Wednesday, 18 November')
    await user.click(screen.getByRole('radio', { name: en.calendar.list }))
    await heading(en.week.title)
    expect(router.state.location.search).toBe('?view=list&date=2026-11-18')
  })

  it('opens on the list from its address', async () => {
    open(calendarPath({ view: 'list' }))
    expect(await heading(en.week.title)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: en.calendar.list })).toBeChecked()
    await expectNoAxeViolations()
  })
})

describe('CalendarPage, loading, error and no network', () => {
  it('while the week loads: the title and the days, and "Loading" for a screen reader', async () => {
    open(calendarPath(), (fake) => fake.on({ method: 'GET', path: /^\/plan/ }, () => new Promise(() => undefined)))
    expect(await heading('Monday, 16 November')).toBeInTheDocument()
    expect(days()).toHaveLength(7)
    expect(screen.getByText(en.common.loading)).toHaveClass('sr-only')
    expect(document.querySelector('[data-day-view]')).toBeNull()
    expect(screen.queryByText(en.calendar.empty)).not.toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('when the week fails: says so, and "Try again" asks again', async () => {
    let fail = true
    open(calendarPath(), (fake) =>
      fake.on({ method: 'GET', path: /^\/plan/ }, () => (fail ? problem(500, 'internal_error') : makePlan(BLOCKS, { busy: BUSY }))),
    )
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(en.common.loadError)
    expect(screen.getByRole('heading', { level: 1, name: 'Monday, 16 November' })).toBeInTheDocument()
    expect(days()).toHaveLength(7)
    await expectNoAxeViolations()
    fail = false
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    expect(await loaded()).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('with no network: the saved week, and a line that says so', async () => {
    open()
    await loaded()
    expect(document.querySelector('[data-offline-notice]')).toBeNull()
    act(() => {
      onlineManager.setOnline(false)
    })
    const notice = await waitFor(() => {
      const found = document.querySelector('[data-offline-notice]')
      expect(found).not.toBeNull()
      return found
    })
    expect(notice).toHaveTextContent(en.common.offline)
    expect(notice).toHaveAttribute('role', 'status')
    expect(block(`${en.calendar.state.next}, `)).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('with no network and no saved week: one line that says so, and nothing that looks like loading', async () => {
    // The week never arrives, as on a phone that opens the calendar for the first time this week with no reception.
    open(calendarPath(), (fake) => fake.on({ method: 'GET', path: /^\/plan/ }, () => new Promise(() => undefined)))
    await heading('Monday, 16 November')
    act(() => {
      onlineManager.setOnline(false)
    })
    const notice = await waitFor(() => {
      const found = document.querySelector('[data-offline-notice]')
      expect(found).not.toBeNull()
      return found
    })
    expect(notice).toHaveTextContent(en.calendar.offlineUnsaved)
    expect(notice).toHaveAttribute('role', 'status')
    expect(en.calendar.offlineUnsaved).toBe('No connection, and I have no saved plan for this week.')
    expect(he.calendar.offlineUnsaved).toBe('אין חיבור, ואין לי תוכנית שמורה לשבוע הזה.')
    expect(screen.queryByText(en.common.offline)).not.toBeInTheDocument()
    expect(screen.queryByText(en.common.loading)).not.toBeInTheDocument()
    expect(days()).toHaveLength(7)
    await expectNoAxeViolations()
  })
})
