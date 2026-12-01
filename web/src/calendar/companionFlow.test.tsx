import { act, renderHook, screen, waitFor, within } from '@testing-library/react'
import { onlineManager } from '@tanstack/react-query'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Block } from '../board/types'
import { emitCompleted } from '../board/xpEvents'
import { clearInbox, useInboxSize } from '../celebrate/inbox'
import type { Closures } from '../closure/types'
import { clearIntent, sendIntent, useIntentWaiting } from '../companion/intent'
import { en } from '../i18n/en'
import { makeBlock, USER_ID } from '../test/boardFixtures'
import { makeClosureItem } from '../test/closureFixtures'
import { problem } from '../test/fakeApi'
import { CAL_NOW, CAL_TODAY, openCalendar, stubMedia } from './testFixtures'

// The calendar answers Archi's requests (S40 Task 5): the sheet sends an intent and closes, and the
// calendar takes it once it is ready and opens what was asked for, one sheet at a time. Through the
// real routes and the real shell, in StrictMode (renderRoute). The clock is frozen at CAL_NOW
// (11:25 in Jerusalem, UTC+2).

const c = en.companion
const FREE_TIME_TITLE = en.calendar.sheets.freeTime.title

// Today at 14:00–15:00 in Jerusalem: a block still to come, for the free-time sheet to bring forward.
const LATER = makeBlock({
  id: 'b-later',
  task_id: 't-later',
  task_title: 'Block later',
  study_date: CAL_TODAY,
  starts_at: '2026-11-24T12:00:00Z',
  ends_at: '2026-11-24T13:00:00Z',
})
const done = (id: string, hour: number): Block =>
  makeBlock({
    id,
    task_id: `t-${id}`,
    task_title: `Block ${id}`,
    study_date: CAL_TODAY,
    status: 'done',
    state: 'done',
    starts_at: `2026-11-24T0${String(hour)}:00:00Z`,
    ends_at: `2026-11-24T0${String(hour + 1)}:00:00Z`,
  })
// Yesterday's blocks that still wait for an answer: what the morning review is about.
const REVIEW = [makeBlock({ id: 'r1', study_date: '2026-11-23' }), makeBlock({ id: 'r2', study_date: '2026-11-23' })]
const UNPLACED = [{ task_id: 't-x', exam_id: 'exam-1', exam_color_index: 0, title: 'Full simulation', minutes: 90 }]

const anchor = () => screen.findByRole('button', { name: c.anchor })
const archiSheet = () => screen.findByRole('dialog', { name: c.home.title })

// The calendar has its answers: GET /today and GET /plan are in, and the grid draws a block. (The
// heading above the banner is there on a computer before either answers, so it is no marker.)
async function settled() {
  await waitFor(() => {
    expect(document.querySelector('[data-calendar-scroller] [data-block-id]')).not.toBeNull()
  })
}

// The same, on either layout: the phone has no scrolling box of its own, the grid is in the page.
async function gridSettled() {
  await waitFor(() => {
    expect(document.querySelector('[data-first-y] [data-block-id]')).not.toBeNull()
  })
}

const anchorEl = () => document.querySelector<HTMLElement>('[data-archi-anchor]')

async function pressCard(name: string) {
  await userEvent.click(await anchor())
  const sheet = await screen.findByRole('dialog')
  await userEvent.click(within(sheet).getByRole('button', { name }))
}

function bannerToggle(row: 'review' | 'report') {
  const el = document.querySelector<HTMLElement>(`[data-banner-row="${row}"]`)
  const button = el?.querySelector<HTMLElement>('button[aria-expanded]') ?? null
  if (button === null) throw new Error(`no ${row} row`)
  return button
}

// Whether an intent waits, read the way the calendar reads it.
function intentProbe() {
  return renderHook(() => useIntentWaiting())
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(CAL_NOW))
  stubMedia({ desktop: true })
  // jsdom has no scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>()
})

afterEach(() => {
  onlineManager.setOnline(true)
  clearIntent()
  clearInbox()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  window.localStorage.clear()
})

describe('free time', () => {
  it('on the calendar: the free-time sheet opens in place of Archi’s, with the focus inside it', async () => {
    openCalendar('/calendar', { blocks: [LATER] })
    await settled()
    await pressCard(en.calendar.side.freeTime)
    const sheet = await screen.findByRole('dialog', { name: FREE_TIME_TITLE })
    // Archi's sheet is out of the tree: one dialog, never one over another.
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.queryByRole('dialog', { name: c.home.title })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(sheet.contains(document.activeElement)).toBe(true)
    })
  })

  it('from the exams screen: the calendar opens, and the sheet with it once the calendar has loaded', async () => {
    const { router } = openCalendar('/exams', { blocks: [LATER] })
    await pressCard(en.calendar.side.freeTime)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/calendar')
    })
    expect(await screen.findByRole('dialog', { name: FREE_TIME_TITLE })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  it('in StrictMode, a calendar that mounts with its data cached opens the sheet once', async () => {
    const { router } = openCalendar('/calendar', { blocks: [LATER] })
    await settled()
    await act(async () => {
      await router.navigate('/exams')
    })
    await waitFor(() => {
      expect(document.querySelector('[data-calendar-scroller]')).toBeNull()
    })
    act(() => {
      sendIntent('freeTime')
    })
    await act(async () => {
      await router.navigate('/calendar')
    })
    expect(await screen.findByRole('dialog', { name: FREE_TIME_TITLE })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(intentProbe().result.current).toBe(false)
  })

  it('an intent older than 30 seconds opens nothing', async () => {
    sendIntent('freeTime', Date.now() - 31_000)
    const probe = intentProbe()
    expect(probe.result.current).toBe(true)
    openCalendar('/calendar', { blocks: [LATER] })
    await settled()
    // The calendar took it (and dropped it): the effect had its chance.
    await waitFor(() => {
      expect(probe.result.current).toBe(false)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('read only: an intent that should not have come opens nothing, and is dropped', async () => {
    openCalendar('/calendar', { blocks: [LATER] })
    await settled()
    act(() => {
      onlineManager.setOnline(false)
    })
    await waitFor(() => {
      expect(document.querySelector('[data-offline-notice]')).not.toBeNull()
    })
    const probe = intentProbe()
    act(() => {
      sendIntent('freeTime')
    })
    await waitFor(() => {
      expect(probe.result.current).toBe(false)
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('today’s summary', () => {
  it('opens the day’s celebration with an empty inbox, and stores nothing as celebrated', async () => {
    const key = `archi.celebrated.${USER_ID}`
    const before = window.localStorage.getItem(key)
    openCalendar('/calendar', { blocks: [done('d1', 4), done('d2', 5)] })
    await settled()
    await pressCard(c.lead.day)
    // Archi's sheet says the same sentence: the one left is the celebration, without his cards.
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: c.lead.day })).not.toBeInTheDocument()
    })
    const sheet = await screen.findByRole('dialog', { name: en.garden.celebrate.dayTitle })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(within(sheet).queryByRole('button', { name: c.home.tip })).not.toBeInTheDocument()
    expect(window.localStorage.getItem(key)).toBe(before)
  })
})

describe('the banner’s rows', () => {
  it('"Morning review" opens the review row and moves the focus to its button', async () => {
    openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    await settled()
    await screen.findByText(en.review.title)
    await pressCard(en.review.title)
    await waitFor(() => {
      expect(bannerToggle('review')).toHaveAttribute('aria-expanded', 'true')
    })
    await waitFor(() => {
      expect(bannerToggle('review')).toHaveFocus()
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('a request is taken once: the row closed after it stays closed when the banner comes back with the network', async () => {
    openCalendar('/calendar', { blocks: [LATER], review: REVIEW })
    await settled()
    await screen.findByText(en.review.title)
    await pressCard(en.review.title)
    await waitFor(() => {
      expect(bannerToggle('review')).toHaveFocus()
    })
    await userEvent.click(bannerToggle('review'))
    expect(bannerToggle('review')).toHaveAttribute('aria-expanded', 'false')

    act(() => {
      onlineManager.setOnline(false)
    })
    // Read only, the banner leaves the tree.
    await waitFor(() => {
      expect(document.querySelector('[data-banner-row]')).toBeNull()
    })
    act(() => {
      onlineManager.setOnline(true)
    })
    // The banner is back, a new mount.
    await waitFor(() => {
      expect(document.querySelector('[data-banner-row="review"]')).not.toBeNull()
    })
    // The frame in which a request would move the focus has passed.
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
    expect(bannerToggle('review')).toHaveAttribute('aria-expanded', 'false')
    expect(bannerToggle('review')).not.toHaveFocus()
  })

  it('"What didn’t fit" opens the report row and moves the focus to its button', async () => {
    openCalendar('/calendar', { blocks: [LATER], unplaced: UNPLACED })
    await settled()
    await screen.findByText(en.calendar.side.banner.report(1))
    await pressCard(en.board.report.title)
    await waitFor(() => {
      expect(bannerToggle('report')).toHaveAttribute('aria-expanded', 'true')
    })
    await waitFor(() => {
      expect(bannerToggle('report')).toHaveFocus()
    })
  })

  it('a review intent with nothing to review is taken and opens nothing', async () => {
    openCalendar('/calendar', { blocks: [LATER], unplaced: UNPLACED })
    await settled()
    await screen.findByText(en.calendar.side.banner.report(1))
    const probe = intentProbe()
    act(() => {
      sendIntent('review')
    })
    await waitFor(() => {
      expect(probe.result.current).toBe(false)
    })
    expect(document.querySelector('[data-banner-row="review"]')).toBeNull()
    expect(bannerToggle('report')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('one sheet at a time', () => {
  it('the closure waits while Archi’s sheet is open, and opens after Escape', async () => {
    const item = makeClosureItem()
    const opened = openCalendar('/calendar', { blocks: [LATER], closures: { pending: [item], waiting: [] } })
    // GET /closures is held until Archi's sheet is open; otherwise the closure opens first.
    let answer!: (value: Closures) => void
    const held = new Promise<Closures>((resolve) => {
      answer = resolve
    })
    opened.fake.on('GET /closures', () => held)
    await settled()
    await userEvent.click(await anchor())
    await archiSheet()
    await act(async () => {
      answer({ pending: [item], waiting: [] })
      await held
    })
    // The answer is in: the banner has the closure row behind Archi's sheet.
    await waitFor(() => {
      expect(document.querySelector('[data-banner-row="closure"]')).not.toBeNull()
    })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.queryByRole('dialog', { name: en.closure.sheet.title(item.exam_name) })).not.toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    expect(await screen.findByRole('dialog', { name: en.closure.sheet.title(item.exam_name) })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})

// React Aria gives the focus back to the anchor a frame after Archi's sheet leaves; the sheet the
// calendar opens for him records that anchor as its opener, so closing it brings the focus home.
describe('the focus after a sheet Archi asked for', () => {
  it.each([
    ['a computer', true],
    ['a phone', false],
  ])('on %s, Escape on the free-time sheet gives the focus back to the anchor', async (_, desktop) => {
    stubMedia({ desktop })
    openCalendar('/calendar', { blocks: [LATER] })
    await gridSettled()
    await pressCard(en.calendar.side.freeTime)
    const sheet = await screen.findByRole('dialog', { name: FREE_TIME_TITLE })
    await waitFor(() => {
      expect(sheet.contains(document.activeElement)).toBe(true)
    })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(anchorEl()).toHaveFocus()
    })
  })

  it.each([
    ['a computer', true],
    ['a phone', false],
  ])('on %s, closing today’s summary gives the focus back to the anchor', async (_, desktop) => {
    stubMedia({ desktop })
    openCalendar('/calendar', { blocks: [done('d1', 4), done('d2', 5)] })
    await gridSettled()
    await pressCard(c.lead.day)
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: c.lead.day })).not.toBeInTheDocument()
    })
    const sheet = await screen.findByRole('dialog', { name: en.garden.celebrate.dayTitle })
    await waitFor(() => {
      expect(sheet.contains(document.activeElement)).toBe(true)
    })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(anchorEl()).toHaveFocus()
    })
  })
  // Bug 19 (S29 Task 6): from another screen the calendar opens for the card, and its heading took
  // the focus as the new page's; closing the free-time sheet then left the focus on that heading.
  it.each([
    ['a computer', true],
    ['a phone', false],
  ])('on %s, from the exams screen, Escape on the free-time sheet gives the focus back to the anchor', async (_, desktop) => {
    stubMedia({ desktop })
    const { router } = openCalendar('/exams', { blocks: [LATER] })
    await pressCard(en.calendar.side.freeTime)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/calendar')
    })
    const sheet = await screen.findByRole('dialog', { name: FREE_TIME_TITLE })
    await waitFor(() => {
      expect(sheet.contains(document.activeElement)).toBe(true)
    })
    await userEvent.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(anchorEl())
    })
  })
})

describe('a calendar without its plan', () => {
  it('an intent that waits while GET /plan fails is dropped, and a pending closure opens', async () => {
    const item = makeClosureItem()
    const probe = intentProbe()
    act(() => {
      sendIntent('freeTime')
    })
    openCalendar('/calendar', { plan: problem(500, 'internal'), closures: { pending: [item], waiting: [] } })
    expect(await screen.findByRole('dialog', { name: en.closure.sheet.title(item.exam_name) })).toBeInTheDocument()
    expect(probe.result.current).toBe(false)
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })
})

describe('the celebration and Archi’s sheet', () => {
  it('a Done in the inbox waits while Archi’s sheet is open, and celebrates after Escape', async () => {
    openCalendar('/calendar', { blocks: [LATER] })
    await settled()
    await userEvent.click(await anchor())
    await archiSheet()
    const inbox = renderHook(() => useInboxSize())
    act(() => {
      emitCompleted({ blockId: LATER.id, xp: 20, level: 3, levelUp: true, badgesEarned: [] })
    })
    // The event is in, and the passes it set off have run: it is still there, untaken.
    await waitFor(() => {
      expect(inbox.result.current).toBe(1)
    })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByRole('dialog')).toHaveAccessibleName(c.home.title)

    await userEvent.keyboard('{Escape}')
    expect(await screen.findByRole('dialog', { name: en.garden.celebrate.stageTitle(en.garden.scene.stage.sprout) })).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(inbox.result.current).toBe(0)
  })
})
