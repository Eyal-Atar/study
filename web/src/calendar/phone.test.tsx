import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { meKey } from '../api/me'
import { planKey, reviewKey, todayKey } from '../board/api'
import { addDays, durationText } from '../board/time'
import { clearIntent, sendIntent } from '../companion/intent'
import { en } from '../i18n/en'
import { SNAPSHOT_KEY } from '../offline/snapshot'
import { examsKey } from '../onboarding/api'
import { progressKey } from '../progress/api'
import { makeProgress } from '../progress/testFixtures'
import { makeBlock, makeMe, makePlan, makeToday, renderBoard, USER_ID } from '../test/boardFixtures'
import { createFakeApi } from '../test/fakeApi'
import { weekDays } from './days'
import { DayStrip } from './DayStrip'
import { PhoneHeader } from './PhoneHeader'
import { TasksSheet, type TasksSheetProps } from './TasksSheet'
import { CAL_NOW, CAL_TODAY, CAL_TZ, makeExam, openCalendar, stubMedia } from './testFixtures'

const TODAY = '2026-11-24'
// Sunday to Saturday.
const DAYS = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28']

const block = (id: string, date: string, color: number, over: object = {}) =>
  makeBlock({ id, study_date: date, exam_color_index: color, starts_at: `${date}T0${String(color + 1)}:00:00Z`, ends_at: `${date}T0${String(color + 1)}:30:00Z`, ...over })

describe('PhoneHeader', () => {
  const api = () => createFakeApi().on('GET /me', makeMe()).on('GET /progress', makeProgress()).api

  it('says Today and the short date for today, with the chip linking to /progress', async () => {
    renderBoard(<PhoneHeader date={TODAY} today={TODAY} onWeek={vi.fn()} />, { api: api() })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(en.board.today)
    expect(screen.getByText('Tue, 24 Nov')).toHaveClass('text-ink-muted')
    expect(await screen.findByRole('link', { name: /./ })).toHaveAttribute('href', '/progress')
  })

  it('names another day by its weekday', () => {
    renderBoard(<PhoneHeader date="2026-11-26" today={TODAY} onWeek={vi.fn()} />, { api: api() })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Thursday')
  })

  // S32 final review, I2: a visible way to another week on a phone.
  it('has a previous and a next week button', async () => {
    const onWeek = vi.fn()
    renderBoard(<PhoneHeader date="2026-11-26" today={TODAY} onWeek={onWeek} />, { api: api() })
    await userEvent.click(screen.getByRole('button', { name: en.calendar.page.previousWeek }))
    await userEvent.click(screen.getByRole('button', { name: en.calendar.page.nextWeek }))
    expect(onWeek.mock.calls).toEqual([[-1], [1]])
  })

  // S29 Task 7 (bug 14): at 200% text the two groups at the end, which never shrank, made the page 510px wide on a
  // 390px phone. jsdom has no layout, so this checks what keeps the row inside: it wraps, the chip and the profile
  // drop to a second line at the end side, and the title is cut rather than widening the row.
  it('wraps instead of widening the page: the row wraps, and no group at its end refuses to shrink', async () => {
    renderBoard(<PhoneHeader date="2026-11-26" today={TODAY} onWeek={vi.fn()} />, { api: api() })
    const header = screen.getByRole('banner')
    expect(header).toHaveClass('flex', 'flex-wrap', 'items-center', 'gap-x-3')
    const title = screen.getByRole('heading', { level: 1 })
    expect(title).toHaveClass('truncate')
    expect(title.parentElement).toHaveClass('min-w-0', 'flex-1')
    const nav = screen.getByRole('group', { name: en.calendar.page.dateNav })
    expect(nav).toHaveClass('min-w-0')
    expect(nav).not.toHaveClass('shrink-0')
    const chips = (await screen.findByRole('button', { name: en.shell.profile })).parentElement
    expect(chips).toHaveClass('ms-auto', 'min-w-0')
    expect(chips).not.toHaveClass('shrink-0')
  })
})

describe('DayStrip', () => {
  function setup(over: Partial<React.ComponentProps<typeof DayStrip>> = {}) {
    const onSelect = vi.fn()
    const blocks = [
      block('a', '2026-11-24', 0),
      block('b', '2026-11-24', 1),
      block('c', '2026-11-24', 2),
      block('d', '2026-11-25', 0),
      block('e', '2026-11-25', 1),
      block('f', '2026-11-25', 2),
      block('g', '2026-11-25', 3),
      block('h', '2026-11-25', 4),
      block('i', '2026-11-23', 0),
    ]
    renderBoard(
      <DayStrip days={DAYS} selected="2026-11-24" today={TODAY} blocks={blocks} streakDays={new Set(['2026-11-23'])} onSelect={onSelect} {...over} />,
      { api: createFakeApi().on('GET /me', makeMe()).api },
    )
    return { onSelect }
  }
  const group = () => within(screen.getByRole('group', { name: en.calendar.side.stripLabel }))

  it('has seven buttons, today current and the selected day pressed', () => {
    setup()
    const buttons = group().getAllByRole('button')
    expect(buttons).toHaveLength(7)
    expect(buttons.filter((b) => b.getAttribute('aria-current') === 'date')).toEqual([buttons[2]])
    expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')).toEqual([buttons[2]])
    expect(buttons[2]).toHaveClass('bg-inverse', 'text-on-inverse')
  })

  it('names a day by weekday, date and block count; only the selected one is in the tab order', () => {
    setup()
    const buttons = group().getAllByRole('button')
    // S29 Task 3: the name starts with what the button shows, the short weekday and the date, so a voice command
    // that says what is on the screen finds it (WCAG 2.5.3, axe label-content-name-mismatch).
    expect(buttons[2]).toHaveAccessibleName(en.calendar.side.stripDay('Tue', 24, 3))
    expect(buttons[2]?.textContent.startsWith('Tue 24')).toBe(true)
    expect(buttons.map((b) => b.tabIndex)).toEqual([-1, -1, 0, -1, -1, -1, -1])
  })

  it('shows up to four dots, and a leaf instead on a past day of the streak', () => {
    setup()
    const buttons = group().getAllByRole('button')
    expect(buttons[2]?.querySelectorAll('[data-dot]')).toHaveLength(3)
    expect(buttons[3]?.querySelectorAll('[data-dot]')).toHaveLength(4)
    expect(buttons[1]?.querySelectorAll('[data-dot]')).toHaveLength(0)
    expect(buttons[1]?.querySelector('[data-streak-leaf]')).not.toBeNull()
    expect(buttons[2]?.querySelector('[data-streak-leaf]')).toBeNull()
  })

  it('moves with the arrow keys and stops at the ends', async () => {
    const { onSelect } = setup()
    const buttons = group().getAllByRole('button')
    buttons[2]?.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onSelect).toHaveBeenLastCalledWith('2026-11-25')
    expect(buttons[3]).toHaveFocus()
  })

  it('moves back with the left arrow', async () => {
    const { onSelect } = setup()
    group().getAllByRole('button')[2]?.focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(onSelect).toHaveBeenLastCalledWith('2026-11-23')
  })

  // S32 final review, I2: the arrow keys cross the ends of the week.
  it('past the last day selects the next Sunday', async () => {
    const { onSelect } = setup({ selected: '2026-11-28' })
    group().getAllByRole('button')[6]?.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onSelect).toHaveBeenLastCalledWith('2026-11-29')
  })

  it('before the first day selects the Saturday before', async () => {
    const { onSelect } = setup({ selected: '2026-11-22' })
    group().getAllByRole('button')[0]?.focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(onSelect).toHaveBeenLastCalledWith('2026-11-21')
  })

  it('keeps the focus on the selected day when the week changes under it', async () => {
    function Harness() {
      const [selected, setSelected] = useState('2026-11-28')
      return <DayStrip days={weekDays(selected)} selected={selected} today={TODAY} blocks={[]} streakDays={new Set()} onSelect={setSelected} />
    }
    renderBoard(<Harness />, { api: createFakeApi().on('GET /me', makeMe()).api })
    group().getAllByRole('button')[6]?.focus()
    await userEvent.keyboard('{ArrowRight}')
    const first = group().getAllByRole('button')[0]
    expect(first).toHaveAttribute('aria-pressed', 'true')
    expect(first).toHaveFocus()
  })

  it('selects a day on a press', async () => {
    const { onSelect } = setup()
    await userEvent.click(group().getAllByRole('button')[4] as HTMLElement)
    expect(onSelect).toHaveBeenCalledWith('2026-11-26')
  })
})

// The sheet with its open state held above it, as CalendarPage holds it.
function ControlledTasksSheet(props: Omit<TasksSheetProps, 'open' | 'onOpenChange'>) {
  const [open, setOpen] = useState(false)
  return <TasksSheet {...props} open={open} onOpenChange={setOpen} />
}

describe('TasksSheet', () => {
  // 08:00 done, then three planned: 45 + 60 + 90 minutes = 3 hours 15 min.
  const B = (id: string, h: number, min: number, over: object = {}) =>
    makeBlock({
      id,
      task_title: `Task ${id}`,
      starts_at: `2026-11-24T${String(h).padStart(2, '0')}:00:00Z`,
      ends_at: `2026-11-24T${String(h + Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00Z`,
      study_date: TODAY,
      ...over,
    })
  const blocks = [
    B('done', 5, 60, { status: 'done', state: 'done' }),
    B('p1', 7, 45),
    B('p2', 9, 60),
    B('p3', 11, 90),
    B('gone', 14, 60, { status: 'skipped', state: 'skipped' }),
  ]

  function setup(list = blocks) {
    const handlers = { onFreeTime: vi.fn(), onMarkBusy: vi.fn(), onOpenBlock: vi.fn() }
    const today = makeToday(list, { date: TODAY })
    renderBoard(<ControlledTasksSheet todayData={today} tz="UTC" {...handlers} />, { api: createFakeApi().on('GET /me', makeMe()).api })
    return handlers
  }

  it('shows the title and what is left on the bar', () => {
    setup()
    const bar = screen.getByRole('button', { name: new RegExp(en.today.blocks) })
    expect(bar).toHaveTextContent(en.today.blocks)
    expect(bar).toHaveTextContent(en.calendar.side.peekLeft(3, durationText(195)))
  })

  // S40: Archi's anchor stands at the end of the bar's row (8px margin, 56px of him, 6px gap).
  it('the bar starts at the edge and ends before Archi\'s anchor', () => {
    setup()
    const bar = screen.getByRole('button', { name: new RegExp(en.today.blocks) }).parentElement
    expect(bar).toHaveClass('fixed', 'start-2', 'end-[4.375rem]')
    expect(bar).not.toHaveClass('inset-x-2')
    // On a narrow phone the count drops to its own line instead of being cut.
    const labels = screen.getByText(en.today.blocks).parentElement
    expect(labels).toHaveClass('flex', 'flex-wrap', 'items-baseline', 'justify-between', 'gap-x-3')
    expect(labels).not.toHaveClass('gap-3')
  })

  // S29 Task 7 (bug 18): at 200% text the bar broke into several lines and became a card of a third of the screen.
  // It is one line for the title and at most one for the count, each cut at its end, and never taller than 6rem.
  it('the bar is two lines at most: the title and the count are each cut, and its height is capped', () => {
    setup()
    const bar = screen.getByRole('button', { name: new RegExp(en.today.blocks) })
    expect(bar).toHaveClass('max-h-24', 'overflow-hidden')
    const title = within(bar).getByText(en.today.blocks)
    const count = within(bar).getByText(en.calendar.side.peekLeft(3, durationText(195)))
    for (const line of [title, count]) expect(line).toHaveClass('max-w-full', 'min-w-0', 'truncate')
  })

  it('opens a dialog with the blocks, without skipped ones, and the two buttons', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: new RegExp(en.today.blocks) }))
    const dialog = within(await screen.findByRole('dialog', { name: en.today.blocks }))
    expect(dialog.getByText('Task p1')).toBeInTheDocument()
    expect(dialog.getByText('Task done')).toBeInTheDocument()
    expect(dialog.queryByText('Task gone')).not.toBeInTheDocument()
    expect(dialog.getByRole('button', { name: en.calendar.side.markBusy })).toBeInTheDocument()
  })

  it('free time closes the sheet and calls back', async () => {
    const { onFreeTime } = setup()
    await userEvent.click(screen.getByRole('button', { name: new RegExp(en.today.blocks) }))
    await userEvent.click(await screen.findByRole('button', { name: en.calendar.side.freeTime }))
    expect(onFreeTime).toHaveBeenCalledOnce()
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('opening a block closes the sheet and calls back', async () => {
    const { onOpenBlock } = setup()
    await userEvent.click(screen.getByRole('button', { name: new RegExp(en.today.blocks) }))
    const dialog = within(await screen.findByRole('dialog'))
    await userEvent.click(dialog.getAllByRole('button', { name: /Task p1/ })[0] as HTMLElement)
    expect(onOpenBlock).toHaveBeenCalledOnce()
    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('says all done with nothing planned', () => {
    setup([B('done', 5, 60, { status: 'done', state: 'done' })])
    expect(screen.getByRole('button', { name: new RegExp(en.today.blocks) })).toHaveTextContent(en.calendar.side.peekLeft(0, ''))
  })

  // S32 final review, M10: a day with no block is not "all done".
  it('with no blocks the bar says nothing at its end', () => {
    setup([])
    const bar = screen.getByRole('button', { name: new RegExp(en.today.blocks) })
    expect(bar).toHaveTextContent(new RegExp(`^${en.today.blocks}$`))
  })

  it('with no blocks still shows the bar and, in the sheet, only the two buttons', async () => {
    setup([])
    await userEvent.click(screen.getByRole('button', { name: new RegExp(en.today.blocks) }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.queryByRole('list')).not.toBeInTheDocument()
    expect(dialog.getByRole('button', { name: en.calendar.side.freeTime })).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: en.calendar.side.markBusy })).toBeInTheDocument()
  })
})

// S56 Task 9: on a phone, the morning review opens by itself on the first visit of the study day,
// only when a past block waits for an answer. Through the real routes, in StrictMode (renderRoute).
describe('the morning review opens by itself', () => {
  const KEY = `archi.reviewOpened.${USER_ID}`
  // Today at 14:00–15:00 in Jerusalem: a block on the grid, so the calendar is not empty.
  const LATER = makeBlock({ id: 'b-later', task_id: 't-later', task_title: 'Block later', study_date: CAL_TODAY, starts_at: '2026-11-24T12:00:00Z', ends_at: '2026-11-24T13:00:00Z' })
  // Yesterday's blocks that still wait for an answer.
  const REVIEW = [makeBlock({ id: 'r1', study_date: '2026-11-23' }), makeBlock({ id: 'r2', study_date: '2026-11-23' })]
  const UNPLACED = [{ task_id: 't-x', exam_id: 'exam-1', exam_color_index: 0, title: 'Full simulation', minutes: 90 }]

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(CAL_NOW))
    stubMedia({ desktop: false })
    // jsdom has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>()
  })

  afterEach(() => {
    onlineManager.setOnline(true)
    clearIntent()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    window.localStorage.clear()
  })

  async function gridSettled() {
    await waitFor(() => {
      expect(document.querySelector('[data-first-y] [data-block-id]')).not.toBeNull()
    })
  }

  function toggle(row: 'review' | 'report') {
    const el = document.querySelector<HTMLElement>(`[data-banner-row="${row}"]`)
    const button = el?.querySelector<HTMLElement>('button[aria-expanded]') ?? null
    if (button === null) throw new Error(`no ${row} row`)
    return button
  }

  // A frame, so a request that would have moved the focus, or a second pass, has had its chance.
  async function aFrame() {
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
  }

  async function leaveAndComeBack(router: ReturnType<typeof openCalendar>['router']) {
    await act(async () => {
      await router.navigate('/exams')
    })
    await waitFor(() => {
      expect(document.querySelector('[data-banner-row]')).toBeNull()
    })
    await act(async () => {
      await router.navigate('/calendar')
    })
    await gridSettled()
  }

  it('the first visit with two blocks to review opens the row, without moving the focus, and marks the day', async () => {
    openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    await gridSettled()
    await waitFor(() => {
      expect(toggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    expect(window.localStorage.getItem(KEY)).toBe(CAL_TODAY)
    await aFrame()
    expect(toggle('review')).not.toHaveFocus()
    expect(document.activeElement).toBe(document.body)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a second visit on the same day leaves it closed', async () => {
    const { router } = openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    await gridSettled()
    await waitFor(() => {
      expect(toggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    await leaveAndComeBack(router)
    await screen.findByText(en.review.title)
    await aFrame()
    expect(toggle('review')).toHaveAttribute('aria-expanded', 'false')
  })

  it('a day already checked on this device leaves it closed', async () => {
    window.localStorage.setItem(KEY, CAL_TODAY)
    openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    await gridSettled()
    await screen.findByText(en.review.title)
    await aFrame()
    expect(toggle('review')).toHaveAttribute('aria-expanded', 'false')
  })

  it('a day checked yesterday opens it again', async () => {
    window.localStorage.setItem(KEY, addDays(CAL_TODAY, -1))
    openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    await gridSettled()
    await waitFor(() => {
      expect(toggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    expect(window.localStorage.getItem(KEY)).toBe(CAL_TODAY)
  })

  it('with nothing to review the day is marked, and a block that joins the review later that day leaves it closed', async () => {
    const { router, state } = openCalendar('/calendar', { blocks: [LATER], review: [] })
    await gridSettled()
    await waitFor(() => {
      expect(window.localStorage.getItem(KEY)).toBe(CAL_TODAY)
    })
    expect(document.querySelector('[data-banner-row="review"]')).toBeNull()
    state.review = REVIEW
    await leaveAndComeBack(router)
    await screen.findByText(en.review.title)
    await aFrame()
    expect(toggle('review')).toHaveAttribute('aria-expanded', 'false')
  })

  // S58 Task 13 (C2, a ruling of the manager): a computer follows the same rule as a phone.
  it('on a computer it opens too, without moving the focus, and marks the day', async () => {
    stubMedia({ desktop: true })
    openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    await waitFor(() => {
      expect(document.querySelector('[data-calendar-scroller] [data-block-id]')).not.toBeNull()
    })
    await waitFor(() => {
      expect(toggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    expect(window.localStorage.getItem(KEY)).toBe(CAL_TODAY)
    await aFrame()
    expect(toggle('review')).not.toHaveFocus()
    // The focus stayed where the page left it: nothing took it.
    expect(document.activeElement).toBe(document.body)
  })

  it('without a network it waits, unmarked; when the network comes back in the same visit it opens', async () => {
    onlineManager.setOnline(false)
    // The snapshot's owner, as main.tsx leaves it: the cache is kept for the same user.
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ version: 1, userId: USER_ID, state: { mutations: [], queries: [] } }))
    const { queryClient } = openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    const sunday = '2026-11-22'
    const saturday = '2026-11-28'
    act(() => {
      queryClient.setQueryData(todayKey(USER_ID), makeToday([LATER], { date: CAL_TODAY, day_starts_at: `${CAL_TODAY}T06:00:00Z`, day_ends_at: `${CAL_TODAY}T21:00:00Z` }))
      queryClient.setQueryData(planKey(USER_ID, sunday, saturday), makePlan([LATER], { from: sunday, to: saturday }))
      queryClient.setQueryData(planKey(USER_ID), makePlan([LATER], { from: CAL_TODAY, to: addDays(CAL_TODAY, 6) }))
      queryClient.setQueryData(meKey(USER_ID), makeMe(CAL_TZ))
      queryClient.setQueryData(progressKey(USER_ID), makeProgress())
      queryClient.setQueryData(examsKey(USER_ID), [makeExam()])
      queryClient.setQueryData(reviewKey(USER_ID), { blocks: REVIEW })
    })
    await gridSettled()
    await aFrame()
    expect(document.querySelector('[data-banner-row]')).toBeNull()
    expect(window.localStorage.getItem(KEY)).toBeNull()
    act(() => {
      onlineManager.setOnline(true)
    })
    await waitFor(() => {
      expect(toggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    expect(window.localStorage.getItem(KEY)).toBe(CAL_TODAY)
  })

  // Fix round 1: a calendar that stayed mounted (a PWA back from the background the next morning) holds
  // yesterday's review in its cache. The new day may answer before the review does: the decision
  // waits for a fresh GET /review, not the cached one.
  it('a new day that answers before the review waits for the fresh review, and opens it', async () => {
    const YESTERDAY = addDays(CAL_TODAY, -1)
    const { fake, state, queryClient } = openCalendar('/calendar', { date: YESTERDAY, blocks: [LATER], review: [] })
    await waitFor(() => {
      expect(window.localStorage.getItem(KEY)).toBe(YESTERDAY)
    })
    let answer: (value: { blocks: typeof REVIEW }) => void = () => undefined
    fake.on('GET /review', () => new Promise((resolve) => (answer = resolve)))
    state.date = CAL_TODAY
    act(() => {
      void queryClient.invalidateQueries()
    })
    // The new day is in, with the review still on its way.
    await waitFor(() => {
      expect(queryClient.getQueryData<{ date: string }>(todayKey(USER_ID))?.date).toBe(CAL_TODAY)
    })
    expect(fake.calls('GET', '/review').length).toBeGreaterThan(1)
    await aFrame()
    expect(window.localStorage.getItem(KEY)).toBe(YESTERDAY)
    expect(document.querySelector('[data-banner-row="review"]')).toBeNull()
    act(() => {
      answer({ blocks: REVIEW })
    })
    await waitFor(() => {
      expect(toggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    expect(window.localStorage.getItem(KEY)).toBe(CAL_TODAY)
  })

  // Final fix round (M2): the saved calendar has no age limit, so GET /today in the cache may be
  // yesterday's. A fresh review that answers while today is still on its way must not decide for
  // yesterday: the decision waits for today too.
  it('a cached today of yesterday that is refetching waits, even with a fresh review, until the new day answers', async () => {
    const YESTERDAY = addDays(CAL_TODAY, -1)
    // Yesterday's block, so the grid of the cached day has something on it.
    const EARLIER = makeBlock({ id: 'b-earlier', task_id: 't-earlier', task_title: 'Block earlier', study_date: YESTERDAY, starts_at: '2026-11-23T12:00:00Z', ends_at: '2026-11-23T13:00:00Z' })
    onlineManager.setOnline(false)
    window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ version: 1, userId: USER_ID, state: { mutations: [], queries: [] } }))
    const { fake, queryClient } = openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    const sunday = '2026-11-22'
    const saturday = '2026-11-28'
    act(() => {
      queryClient.setQueryData(todayKey(USER_ID), makeToday([EARLIER], { date: YESTERDAY, day_starts_at: `${YESTERDAY}T06:00:00Z`, day_ends_at: `${YESTERDAY}T21:00:00Z` }))
      queryClient.setQueryData(planKey(USER_ID, sunday, saturday), makePlan([LATER], { from: sunday, to: saturday }))
      queryClient.setQueryData(planKey(USER_ID), makePlan([LATER], { from: CAL_TODAY, to: addDays(CAL_TODAY, 6) }))
      queryClient.setQueryData(meKey(USER_ID), makeMe(CAL_TZ))
      queryClient.setQueryData(progressKey(USER_ID), makeProgress())
      queryClient.setQueryData(examsKey(USER_ID), [makeExam()])
    })
    await gridSettled()
    let answerToday: (value: unknown) => void = () => undefined
    fake.on('GET /today', () => new Promise((resolve) => (answerToday = resolve)))
    act(() => {
      onlineManager.setOnline(true)
      void queryClient.invalidateQueries()
    })
    // The review is fresh, and today is still yesterday's, on its way.
    await waitFor(() => {
      expect(queryClient.getQueryState(reviewKey(USER_ID))?.fetchStatus).toBe('idle')
      expect(queryClient.getQueryData(reviewKey(USER_ID))).toEqual({ blocks: REVIEW })
    })
    expect(queryClient.getQueryState(todayKey(USER_ID))?.fetchStatus).toBe('fetching')
    await aFrame()
    expect(window.localStorage.getItem(KEY)).toBeNull()
    act(() => {
      answerToday(makeToday([LATER], { date: CAL_TODAY, day_starts_at: `${CAL_TODAY}T06:00:00Z`, day_ends_at: `${CAL_TODAY}T21:00:00Z` }))
    })
    await waitFor(() => {
      expect(toggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    expect(window.localStorage.getItem(KEY)).toBe(CAL_TODAY)
  })

  it('an intent of Archi’s that waits goes first: the report opens, and the review stays closed', async () => {
    sendIntent('report')
    openCalendar('/calendar', { blocks: [LATER], review: REVIEW, unplaced: UNPLACED })
    await gridSettled()
    await waitFor(() => {
      expect(toggle('report')).toHaveAttribute('aria-expanded', 'true')
    })
    await waitFor(() => {
      expect(toggle('report')).toHaveFocus()
    })
    await aFrame()
    expect(toggle('report')).toHaveAttribute('aria-expanded', 'true')
    expect(toggle('review')).toHaveAttribute('aria-expanded', 'false')
  })
})

// M16 (S29 Task 6): on a phone the tasks bar comes before the day's grid in the DOM, right after the
// stale note, so a keyboard user reaches the summary of the day before passing over every block of
// it. The bar is fixed above the bottom navigation, so where it sits in the DOM does not move it.
describe('the tab order of the phone calendar', () => {
  const LATER = makeBlock({ id: 'b-later', task_id: 't-later', task_title: 'Block later', study_date: CAL_TODAY, starts_at: '2026-11-24T12:00:00Z', ends_at: '2026-11-24T13:00:00Z' })

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(CAL_NOW))
    stubMedia({ desktop: false })
    Element.prototype.scrollIntoView = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    window.localStorage.clear()
  })

  it('the tasks bar comes before the first block of the day', async () => {
    openCalendar('/calendar', { blocks: [LATER] })
    await waitFor(() => {
      expect(document.querySelector('[data-first-y] [data-block-id]')).not.toBeNull()
    })
    const firstBlock = document.querySelector<HTMLElement>('[data-first-y] [data-block-id]')
    const bar = await screen.findByRole('button', { name: new RegExp(`^${en.today.blocks}`) })
    expect(firstBlock).not.toBeNull()
    if (firstBlock === null) return
    expect(bar.compareDocumentPosition(firstBlock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Still drawn above a leaving block or a front ghost of the grid (z-30), which now come after it.
    expect(bar.parentElement).toHaveClass('fixed', 'z-[31]')
  })
})
