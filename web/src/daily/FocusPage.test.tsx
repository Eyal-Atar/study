import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/dict/en'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import { makeBlock, makeMe, makeToday, USER_ID } from '../test/boardFixtures'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { focusSessionKey, newSession } from './focusSession'
import { focusPath, NEXT_PATH } from './paths'
import { readPending } from './pendingDone'
import type { Next, NextBlock } from './types'

// The focus screen (W04 Task 10) through the real routes and providers, against a fake server. The
// clock is the wall clock, frozen at T0 and moved only by a test.

const MIN = 60_000
const T0 = Date.parse('2026-11-16T10:00:00Z')
const TITLE = 'לתרגל מסלולים קצרים'
const TITLE_B = 'חזרה: עצי חיפוש'

function block(overrides: Partial<NextBlock> = {}): NextBlock {
  return {
    ...makeBlock({ id: 'b-a', task_title: TITLE, task_kind: 'practice', exam_name: 'אלגוריתמים' }),
    minutes: 45,
    days_to_exam: 51,
    ...overrides,
  }
}

const THEN = block({ id: 'b-b', task_title: TITLE_B, task_kind: 'review', minutes: 30 })

function next(overrides: Partial<Next> = {}): Next {
  return {
    state: 'task',
    date: '2026-11-16',
    block: block(),
    then: THEN,
    move_to: null,
    today: { total: 3, done: 0 },
    week: { days: [{ date: '2026-11-16', done: 0 }], done: 0 },
    ...overrides,
  }
}

const COMPLETE = { method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ } as const

function open(blockId = 'b-a', setup: (fake: FakeApi) => void = () => undefined) {
  const fake = createFakeApi().on('GET /me', makeMe()).on('GET /next', next()).on(COMPLETE, {})
  setup(fake)
  const rendered = renderRoute(focusPath(blockId), { auth: createFakeAuth(fakeSession({ id: USER_ID })), api: fake.api })
  return { fake, ...rendered }
}

function hebrew(fake: FakeApi) {
  fake.on('GET /me', { ...makeMe(), locale: 'he' })
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

const title = (name = TITLE) => screen.findByRole('heading', { level: 1, name })
const line = (text: string) => screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === text)
const stored = () => window.localStorage.getItem(focusSessionKey(USER_ID))
const completes = (fake: FakeApi) => fake.calls('POST').filter((call) => COMPLETE.path.test(call.path))

// The view after Done, in place of the clock on the same address.
const doneTitle = (name: string = en.done.title) => screen.findByRole('heading', { level: 1, name })
const said = () => screen.getByText((_, el) => el?.tagName === 'P' && el.classList.contains('text-wn-lead')).textContent.replace(/[\u2066-\u2069]/g, '')

async function atNext(router: { state: { location: { pathname: string } } }) {
  await waitFor(() => {
    expect(router.state.location.pathname).toBe(NEXT_PATH)
  })
}

let user: ReturnType<typeof userEvent.setup>

beforeEach(() => {
  window.localStorage.clear()
  vi.useFakeTimers({ shouldAdvanceTime: true, now: T0 })
  user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
})

afterEach(() => {
  vi.useRealTimers()
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('FocusPage, the clock', () => {
  it('shows the time of the block, its title, what it is and the exam; a minute later, a minute less', async () => {
    open()
    expect(await title()).toHaveClass('font-wn-display', 'text-wn-heading', 'font-semibold')
    expect(screen.getByText('45:00')).toBeInTheDocument()
    expect(line('Practice · אלגוריתמים')).toBeInTheDocument()
    expect(screen.getByText(en.focus.now)).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('45 minutes left')
    advance(MIN)
    expect(screen.getByText('44:00')).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('44 minutes left')
  })

  it('draws the clock in lime on the black screen, left to right, with the words for a screen reader beside it', async () => {
    open()
    await title()
    const digits = screen.getByText('45:00')
    expect(digits).toHaveAttribute('dir', 'ltr')
    expect(digits).toHaveAttribute('aria-hidden', 'true')
    expect(digits.parentElement).toHaveClass('text-wn-lime', 'text-wn-timer', 'tabular-nums')
    expect(digits.closest('.bg-wn-ink')).not.toBeNull()
    expect(screen.getByRole('timer')).toHaveClass('sr-only')
  })

  it('the minutes left are rounded up, so the last minute is "1 minute left"', async () => {
    open('b-a', (fake) => fake.on('GET /next', next({ block: block({ minutes: 2 }) })))
    await title()
    advance(MIN + 20_000)
    expect(screen.getByText('00:40')).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveTextContent('1 minute left')
  })

  it('at zero it stays at 00:00 and says the time is up, never "0 minutes left"', async () => {
    open('b-a', (fake) => fake.on('GET /next', next({ block: block({ minutes: 1 }) })))
    await title()
    advance(MIN + 5000)
    expect(screen.getByText('00:00')).toBeInTheDocument()
    // In the place and the style of the minutes left, so a screen reader that gets there has words to read.
    const said = screen.getByRole('timer')
    expect(said).toHaveTextContent(/^Time is up\.$/)
    expect(said).toHaveClass('sr-only')
    expect(screen.queryByText(/minutes? left/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.focus.done })).toBeEnabled()
  })

  it('a block of an hour and a half reads 1:30:00, a size down', async () => {
    open('b-a', (fake) => fake.on('GET /next', next({ block: block({ minutes: 90 }) })))
    await title()
    expect(screen.getByText('1:30:00').parentElement).toHaveClass('text-wn-timer-sm')
  })

  it('Pause stops the clock and the button becomes Continue, which goes on from the same point', async () => {
    open()
    await title()
    advance(MIN)
    await user.click(screen.getByRole('button', { name: en.focus.pause }))
    expect(screen.getByRole('button', { name: en.focus.resume })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.focus.pause })).not.toBeInTheDocument()
    advance(10 * MIN)
    expect(screen.getByText('44:00')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.focus.resume }))
    expect(screen.getByRole('button', { name: en.focus.pause })).toBeInTheDocument()
    advance(MIN)
    expect(screen.getByText('43:00')).toBeInTheDocument()
  })

  it('Pause is 52px high, as on the canvas, so Done sits where the canvas puts it', async () => {
    open()
    await title()
    expect(screen.getByRole('button', { name: en.focus.pause })).toHaveClass('min-h-13')
    expect(screen.getByRole('button', { name: en.focus.stop })).toHaveClass('min-h-11')
  })

  // A refresh runs no cleanup: the page that went away left its session running on the device.
  it('a refresh in the middle goes on: opened again three minutes in, it reads 42:00', async () => {
    window.localStorage.setItem(focusSessionKey(USER_ID), JSON.stringify(newSession(block(), T0)))
    vi.setSystemTime(T0 + 3 * MIN)
    open()
    await title()
    expect(screen.getByText('42:00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.focus.pause })).toBeInTheDocument()
  })

  // Final review I2: a back gesture or any navigation out of the screen, with no Stop.
  it('left without Stop and opened again ten minutes later: paused on the time of leaving, and Done sends only those minutes', async () => {
    const { router, fake } = open()
    await title()
    advance(5 * MIN)
    await act(async () => {
      await router.navigate(NEXT_PATH)
    })
    await screen.findByRole('link', { name: en.next.start })
    vi.setSystemTime(T0 + 15 * MIN)
    await user.click(screen.getByRole('link', { name: en.next.start }))
    await title()
    expect(screen.getByText('40:00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.focus.resume })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(completes(fake)[0]).toMatchObject({ path: '/blocks/b-a/complete', body: { focused_minutes: 5 } })
    expect(stored()).toBeNull()
  })

  it('stands alone: no bar of the old shell, and no top bar of the main screen', async () => {
    open()
    await title()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: en.common.add })).not.toBeInTheDocument()
  })
})

describe('FocusPage, the screen stays on', () => {
  function installWakeLock() {
    const sentinels: { released: boolean; release: () => Promise<void> }[] = []
    const request = vi.fn(() => {
      const sentinel = {
        released: false,
        release: () => {
          sentinel.released = true
          return Promise.resolve()
        },
      }
      sentinels.push(sentinel)
      return Promise.resolve(sentinel)
    })
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
    return { request, held: () => sentinels.filter((sentinel) => !sentinel.released).length }
  }

  afterEach(() => {
    delete (navigator as { wakeLock?: unknown }).wakeLock
  })

  it('while the clock runs, and no longer once it reached 00:00', async () => {
    const lock = installWakeLock()
    open('b-a', (fake) => fake.on('GET /next', next({ block: block({ minutes: 1 }) })))
    await title()
    await waitFor(() => {
      expect(lock.held()).toBe(1)
    })
    advance(30_000)
    expect(lock.held()).toBe(1)
    advance(35_000)
    expect(screen.getByText('00:00')).toBeInTheDocument()
    await waitFor(() => {
      expect(lock.held()).toBe(0)
    })
    // And it is not asked for again while the screen stays open at zero.
    const asked = lock.request.mock.calls.length
    advance(MIN)
    expect(lock.request.mock.calls.length).toBe(asked)
  })

  it('is let go on Pause and taken again on Continue', async () => {
    const lock = installWakeLock()
    open()
    await title()
    await waitFor(() => {
      expect(lock.held()).toBe(1)
    })
    await user.click(screen.getByRole('button', { name: en.focus.pause }))
    await waitFor(() => {
      expect(lock.held()).toBe(0)
    })
    await user.click(screen.getByRole('button', { name: en.focus.resume }))
    await waitFor(() => {
      expect(lock.held()).toBe(1)
    })
  })
})

describe('FocusPage, Stop', () => {
  it('removes the session and goes back to the main screen', async () => {
    const { router, fake } = open()
    await title()
    expect(stored()).not.toBeNull()
    await user.click(screen.getByRole('button', { name: en.focus.stop }))
    await atNext(router)
    expect(stored()).toBeNull()
    expect(completes(fake)).toEqual([])
    // Start on the main screen begins again from the whole block.
    await user.click(await screen.findByRole('link', { name: en.next.start }))
    await title()
    expect(screen.getByText('45:00')).toBeInTheDocument()
  })
})

describe('FocusPage, Done', () => {
  it('with a network: sends the minutes of focus and the time of the press, then shows the done view on the same address', async () => {
    const { router, fake } = open()
    await title()
    advance(10 * MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(router.state.location.pathname).toBe(focusPath('b-a'))
    const calls = completes(fake)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.path).toBe('/blocks/b-a/complete')
    const body = calls[0]?.body as { focused_minutes: number; completed_at: string }
    expect(Object.keys(body).sort()).toEqual(['completed_at', 'focused_minutes'])
    expect(body.focused_minutes).toBe(10)
    expect(Math.abs(Date.parse(body.completed_at) - (T0 + 10 * MIN))).toBeLessThan(5000)
    expect(stored()).toBeNull()
    expect(readPending(USER_ID)).toEqual([])
  })

  it('holds the three controls while the request is out', async () => {
    open('b-a', (fake) => fake.on(COMPLETE, () => new Promise(() => undefined)))
    await title()
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.focus.done })).toBeDisabled()
    })
    expect(screen.getByRole('button', { name: en.focus.stop })).toBeDisabled()
    expect(screen.getByRole('button', { name: en.focus.pause })).toBeDisabled()
  })

  it('a failure of the server keeps the screen, the session and the clock, and says so under the buttons', async () => {
    const { router, fake } = open('b-a', (f) => f.on(COMPLETE, problem(500, 'internal_error')))
    await title()
    advance(MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    const note = (await screen.findByText(en.common.actionError)).closest('p')
    expect(note).toHaveAttribute('role', 'status')
    expect(router.state.location.pathname).toBe(focusPath('b-a'))
    expect(completes(fake)).toHaveLength(1)
    expect(stored()).not.toBeNull()
    expect(readPending(USER_ID)).toEqual([])
    expect(screen.getByRole('button', { name: en.focus.done })).toBeEnabled()
    expect(screen.getByRole('button', { name: en.focus.pause })).toBeEnabled()
    advance(MIN)
    expect(screen.getByText('43:00')).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  // Final review M1: a device clock ahead of the server's by more than its tolerance makes the server
  // refuse completed_at (422); Done is sent once more without it, with its minutes.
  it('a 422 on the time of the press: sent once more without completed_at, and the done view comes', async () => {
    const { fake } = open('b-a', (f) =>
      f.on(COMPLETE, (call: { body: unknown }) =>
        typeof call.body === 'object' && call.body !== null && 'completed_at' in call.body ? problem(422, 'validation_error') : {},
      ),
    )
    await title()
    advance(10 * MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(completes(fake).map((c) => c.body)).toEqual([
      expect.objectContaining({ focused_minutes: 10, completed_at: expect.any(String) as unknown }),
      { focused_minutes: 10 },
    ])
    expect(stored()).toBeNull()
  })

  it('a 422 the second time too: the screen stays and says so, after two tries', async () => {
    const { fake } = open('b-a', (f) => f.on(COMPLETE, problem(422, 'validation_error')))
    await title()
    advance(MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    expect(await screen.findByText(en.common.actionError)).toBeInTheDocument()
    expect(completes(fake)).toHaveLength(2)
    expect(stored()).not.toBeNull()
  })

  it('without a network: the press is kept on the device, nothing is sent, and the done view comes at once', async () => {
    const { router, fake } = open()
    await title()
    advance(5 * MIN)
    act(() => {
      onlineManager.setOnline(false)
    })
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    // The done view comes at once, with no answer from any server.
    await doneTitle()
    expect(said()).toBe(`${TITLE}, done. 2 left today.`)
    const waiting = readPending(USER_ID)
    expect(waiting).toHaveLength(1)
    expect(waiting[0]).toMatchObject({ blockId: 'b-a', focusedMinutes: 5 })
    expect(Math.abs((waiting[0]?.at ?? 0) - (T0 + 5 * MIN))).toBeLessThan(5000)
    expect(completes(fake)).toEqual([])
    expect(stored()).toBeNull()
    // The main screen moved on to the block after it, with no answer from the server.
    await user.click(screen.getByRole('link', { name: en.done.enough }))
    await atNext(router)
    expect(await title(TITLE_B)).toBeInTheDocument()
  })

  it('a network that drops under the request: the press is kept on the device and the done view is shown', async () => {
    open('b-a', (fake) => fake.on(COMPLETE, problem(0, 'network')))
    await title()
    advance(5 * MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(readPending(USER_ID).map((item) => [item.blockId, item.focusedMinutes])).toEqual([['b-a', 5]])
    expect(stored()).toBeNull()
  })

  it('the main screen shows the block after it at once, before the server answers again', async () => {
    let pressed = false
    // The refresh after Done never answers.
    const { router } = open('b-a', (fake) => fake.on('GET /next', () => (pressed ? new Promise(() => undefined) : next())))
    await title()
    pressed = true
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await user.click(await screen.findByRole('link', { name: en.done.enough }))
    await atNext(router)
    expect(await title(TITLE_B)).toBeInTheDocument()
  })
  it('from the missed card ("Do it now"): the missed block of an earlier day is opened and marked done', async () => {
    const missed = block({ id: 'b-m', task_title: 'גרפים', study_date: '2026-11-15', starts_at: '2026-11-15T09:00:00Z', ends_at: '2026-11-15T09:45:00Z', state: 'overdue' })
    expect(missed.status).toBe('planned')
    // Missed yesterday (Sunday), done today with one block planned today: that block is still left.
    const week = { days: [{ date: '2026-11-15', done: 0 }, { date: '2026-11-16', done: 0 }], done: 0 }
    const { router, fake } = open('b-m', (f) => f.on('GET /next', next({ state: 'missed', block: missed, then: block(), move_to: null, today: { total: 1, done: 0 }, week })))
    expect(await title('גרפים')).toBeInTheDocument()
    expect(screen.getByText('45:00')).toBeInTheDocument()
    expect(fake.calls('GET', '/today')).toEqual([])
    advance(7 * MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await waitFor(() => {
      expect(completes(fake)).toHaveLength(1)
    })
    expect(completes(fake)[0]).toMatchObject({ path: '/blocks/b-m/complete', body: { focused_minutes: 7 } })
    // After a missed block the next one is offered: it was "then" of the missed state.
    await doneTitle()
    expect(stored()).toBeNull()
    // GET /next counts it on its own study day: today's one block is still left, and Sunday got it.
    expect(said()).toBe('גרפים, done. One left today.')
    expect(screen.getByRole('img', { name: 'This week: done on Sunday.' })).toBeInTheDocument()
    expect(screen.getByText('1 thing done this week.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.done.keepGoing })).toHaveAttribute('href', focusPath('b-a'))
    await user.click(screen.getByRole('link', { name: en.done.enough }))
    await atNext(router)
  })

  it('with no answer of GET /next at the press: the Done is sent, no done view is drawn, and the main screen comes', async () => {
    const later = makeBlock({ id: 'b-c', task_title: 'גרפים', task_kind: 'learn', starts_at: '2026-11-16T15:00:00Z', ends_at: '2026-11-16T15:50:00Z' })
    const { router, fake } = open('b-c', (f) => f.on('GET /next', problem(500, 'internal_error')).on('GET /today', makeToday([later])))
    expect(await title('גרפים')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await atNext(router)
    expect(completes(fake)).toHaveLength(1)
    expect(completes(fake)[0]?.path).toBe('/blocks/b-c/complete')
    expect(screen.queryByRole('heading', { level: 1, name: en.done.title })).not.toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('Done on the block after the next one moves the cache on: the main screen is left with the next block alone', async () => {
    let pressed = false
    // The refresh after Done never answers, so what the main screen shows is the cache.
    const { router, fake } = open('b-b', (f) => f.on('GET /next', () => (pressed ? new Promise(() => undefined) : next())))
    await title(TITLE_B)
    pressed = true
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await waitFor(() => {
      expect(completes(fake)).toHaveLength(1)
    })
    expect(completes(fake)[0]?.path).toBe('/blocks/b-b/complete')
    await user.click(await screen.findByRole('link', { name: en.done.enough }))
    await atNext(router)
    // The next block is still the next one; the block that was done is no longer "then", and the count moved.
    expect(await title()).toBeInTheDocument()
    expect(screen.queryByText(TITLE_B)).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: en.next.count(2, 3) })).toBeInTheDocument()
  })
})

describe('FocusPage, the done view', () => {
  it('after Done: "Done." with the focus on it, what was done, and the count of after the press', async () => {
    open()
    await title()
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    const h1 = await doneTitle()
    expect(h1).toHaveFocus()
    // today was { total: 3, done: 0 }: one was just done, so two are left (not three, and not one).
    expect(said()).toBe(`${TITLE}, done. 2 left today.`)
    expect(screen.getByRole('img', { name: 'This week: done today.' })).toBeInTheDocument()
    expect(screen.getByText('1 thing done this week.')).toBeInTheDocument()
    // The clock and its buttons are gone.
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.focus.pause })).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(h1.closest('.bg-wn-lilac')).not.toBeNull()
    await expectNoAxeViolations()
  })

  it('offers the block after it, and "Keep going" starts that block with a clock of its own', async () => {
    const { router } = open()
    await title()
    advance(5 * MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(screen.getByText(en.done.then)).toBeInTheDocument()
    expect(screen.getByText(TITLE_B)).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'אלגוריתמים · 30 min')).toBeInTheDocument()
    const go = screen.getByRole('link', { name: en.done.keepGoing })
    expect(go).toHaveAttribute('href', focusPath('b-b'))
    await user.click(go)
    expect(await title(TITLE_B)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(focusPath('b-b'))
    expect(screen.getByText('30:00')).toBeInTheDocument()
    expect(JSON.parse(stored() ?? '{}')).toMatchObject({ blockId: 'b-b' })
  })

  it('holds what it showed at the press: the refresh that lands under it changes nothing', async () => {
    let pressed = false
    // What the server says once the block is done: the next block moved up and nothing is after it.
    const later = next({ block: THEN, then: null, today: { total: 3, done: 1 }, week: { days: [{ date: '2026-11-16', done: 1 }], done: 1 } })
    const { fake } = open('b-a', (f) => f.on('GET /next', () => (pressed ? later : next())))
    await title()
    const before = fake.calls('GET', '/next').length
    pressed = true
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    await waitFor(() => {
      expect(fake.calls('GET', '/next').length).toBeGreaterThan(before)
    })
    advance(2000)
    // From the later answer it would read "One left today." with a week of two, and no card of "Then".
    expect(said()).toBe(`${TITLE}, done. 2 left today.`)
    expect(screen.getByText('1 thing done this week.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.done.keepGoing })).toHaveAttribute('href', focusPath('b-b'))
    // And the refresh of every minute does not change it either.
    advance(MIN + 1000)
    expect(said()).toBe(`${TITLE}, done. 2 left today.`)
  })

  it('does not wait for the server: it is drawn from the answer GET /next gave before the press', async () => {
    let pressed = false
    open('b-a', (fake) => fake.on('GET /next', () => (pressed ? new Promise(() => undefined) : next())))
    await title()
    pressed = true
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(said()).toBe(`${TITLE}, done. 2 left today.`)
  })

  it('the last block of the day: "Nothing left today." and one button, to the main screen', async () => {
    let pressed = false
    const last = next({ then: null, today: { total: 1, done: 0 } })
    // The refresh after Done never answers, so what the main screen shows is the cache.
    const { router } = open('b-a', (fake) => fake.on('GET /next', () => (pressed ? new Promise(() => undefined) : last)))
    await title()
    pressed = true
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(said()).toBe(`${TITLE}, done. Nothing left today.`)
    expect(screen.queryByText(en.done.then)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: en.done.keepGoing })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: en.done.enough })).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: en.done.finish }))
    await atNext(router)
    // The main screen says the day is done, from the cache that moved on.
    expect(await screen.findByRole('heading', { level: 1, name: en.dayDone.title })).toBeInTheDocument()
  })

  it('Done on the block after the next one offers the next block, which is still waiting', async () => {
    open('b-b')
    await title(TITLE_B)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    expect(said()).toBe(`${TITLE_B}, done. 2 left today.`)
    expect(screen.getByRole('link', { name: en.done.keepGoing })).toHaveAttribute('href', focusPath('b-a'))
  })

  it('a refresh on the done view finds a block that is done and goes to the main screen', async () => {
    const first = open()
    await title()
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await doneTitle()
    first.unmount()
    // The page loads again: the server no longer holds the block in GET /next, and today says it is done.
    const { router } = open('b-a', (fake) =>
      fake
        .on('GET /next', next({ block: THEN, then: null, today: { total: 3, done: 1 } }))
        .on('GET /today', makeToday([makeBlock({ id: 'b-a', status: 'done', state: 'done' })])),
    )
    await atNext(router)
    expect(screen.queryByRole('heading', { level: 1, name: en.done.title })).not.toBeInTheDocument()
    expect(stored()).toBeNull()
  })

  it('a failure of the server shows no done view', async () => {
    open('b-a', (f) => f.on(COMPLETE, problem(500, 'internal_error')))
    await title()
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await screen.findByText(en.common.actionError)
    expect(screen.queryByRole('heading', { level: 1, name: en.done.title })).not.toBeInTheDocument()
    expect(await title()).toBeInTheDocument()
  })
})

describe('FocusPage, which block', () => {
  it('the block after the next one can be opened too', async () => {
    open('b-b')
    expect(await title(TITLE_B)).toBeInTheDocument()
    expect(screen.getByText('30:00')).toBeInTheDocument()
    expect(line('Review · אלגוריתמים')).toBeInTheDocument()
  })

  it('a block that GET /next does not hold is found in today, with the minutes of its own times', async () => {
    const later = makeBlock({ id: 'b-c', task_title: 'גרפים', task_kind: 'learn', starts_at: '2026-11-16T15:00:00Z', ends_at: '2026-11-16T15:50:00Z' })
    const { fake } = open('b-c', (f) => f.on('GET /today', makeToday([later])))
    expect(await title('גרפים')).toBeInTheDocument()
    expect(screen.getByText('50:00')).toBeInTheDocument()
    advance(4 * MIN)
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await waitFor(() => {
      expect(completes(fake)).toHaveLength(1)
    })
    expect(completes(fake)[0]).toMatchObject({ path: '/blocks/b-c/complete', body: { focused_minutes: 4 } })
  })

  it('today is not asked for a block that GET /next holds', async () => {
    const { fake } = open()
    await title()
    expect(fake.calls('GET', '/today')).toEqual([])
  })

  it('a block that is already done sends back to the main screen, with no session', async () => {
    const done = makeBlock({ id: 'b-d', status: 'done', state: 'done' })
    const { router } = open('b-d', (fake) => fake.on('GET /today', makeToday([done])))
    await atNext(router)
    expect(stored()).toBeNull()
  })

  it.each(['missed', 'skipped'] as const)('a block of today that is %s was already replaced: back to the main screen, with no clock on it', async (status) => {
    const dead = makeBlock({ id: 'b-x', status, state: status })
    const { router, fake } = open('b-x', (f) => f.on('GET /today', makeToday([dead])))
    await atNext(router)
    expect(stored()).toBeNull()
    expect(completes(fake)).toEqual([])
  })

  it('a block that does not exist sends back to the main screen', async () => {
    const { router } = open('nope', (fake) => fake.on('GET /today', makeToday([])))
    await atNext(router)
    expect(stored()).toBeNull()
  })

  it('when nothing could be loaded it sends back to the main screen, which says so', async () => {
    const { router } = open('b-a', (fake) => fake.on('GET /next', problem(500, 'internal_error')).on('GET /today', problem(500, 'internal_error')))
    await atNext(router)
    expect(await screen.findByRole('alert')).toHaveTextContent(en.common.loadError)
  })

  it('while it loads: the black screen with a heading for screen readers, and no clock', async () => {
    open('b-a', (fake) => fake.on('GET /next', () => new Promise(() => undefined)))
    // The screen's own heading, on black: the gate's screen while GET /me loads has a "Loading" heading too.
    const heading = await waitFor(() => {
      const found = screen.getByRole('heading', { level: 1, name: en.common.loading })
      expect(found.closest('.bg-wn-ink')).not.toBeNull()
      return found
    })
    expect(heading).toHaveClass('sr-only')
    expect(heading).toHaveAttribute('data-route-focus', 'loading')
    expect(screen.queryByRole('button', { name: en.focus.done })).not.toBeInTheDocument()
    expect(stored()).toBeNull()
    await expectNoAxeViolations()
  })

  it('from one block to another: the second gets a clock of its own, and its own minutes are sent', async () => {
    const { router, fake } = open()
    await title()
    advance(5 * MIN)
    await act(async () => {
      await router.navigate(focusPath('b-b'))
    })
    expect(await title(TITLE_B)).toBeInTheDocument()
    expect(screen.getByText('30:00')).toBeInTheDocument()
    expect(JSON.parse(stored() ?? '{}')).toMatchObject({ blockId: 'b-b' })
    advance(2 * MIN)
    expect(screen.getByText('28:00')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en.focus.done }))
    await waitFor(() => {
      expect(completes(fake)).toHaveLength(1)
    })
    expect(completes(fake)[0]).toMatchObject({ path: '/blocks/b-b/complete', body: { focused_minutes: 2 } })
  })

  it('stays with its block when a later answer of GET /next no longer holds it', async () => {
    let moved = false
    const { fake } = open('b-a', (f) => f.on('GET /next', () => (moved ? next({ block: THEN, then: null }) : next())))
    await title()
    const before = fake.calls('GET', '/next').length
    moved = true
    // The refresh of every minute.
    advance(MIN + 1000)
    await waitFor(() => {
      expect(fake.calls('GET', '/next').length).toBeGreaterThan(before)
    })
    advance(MIN)
    expect(await title()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.focus.done })).toBeInTheDocument()
  })
})

describe('FocusPage, in Hebrew', () => {
  beforeEach(() => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
  })

  it('speaks Hebrew, right to left, and the clock stays left to right', async () => {
    open('b-a', hebrew)
    await title()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(screen.getByText('עכשיו')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'לעצור' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'בוצע' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'הפסקה' })).toBeInTheDocument()
    expect(screen.getByText('45:00')).toHaveAttribute('dir', 'ltr')
    expect(screen.getByRole('timer')).toHaveTextContent('נשארו 45 דקות')
    expect(line('תרגול · אלגוריתמים')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'הפסקה' }))
    expect(screen.getByRole('button', { name: 'להמשיך' })).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('the done view speaks Hebrew, with the focus on its title', async () => {
    open('b-a', hebrew)
    await title()
    await user.click(screen.getByRole('button', { name: 'בוצע' }))
    expect(await doneTitle('בוצע.')).toHaveFocus()
    expect(said()).toBe(`${TITLE}: בוצע. נשארו עוד 2 להיום.`)
    expect(screen.getByRole('img', { name: 'השבוע: בוצע היום.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'להמשיך' })).toHaveAttribute('href', focusPath('b-b'))
    expect(screen.getByRole('link', { name: 'מספיק להיום' })).toHaveAttribute('href', NEXT_PATH)
    await expectNoAxeViolations()
  })

  it('a failed Done is said in Hebrew', async () => {
    open('b-a', (fake) => {
      hebrew(fake)
      fake.on(COMPLETE, problem(500, 'internal_error'))
    })
    await title()
    await user.click(screen.getByRole('button', { name: 'בוצע' }))
    expect((await screen.findAllByRole('status')).some((el) => /[֐-׿]/.test(el.textContent))).toBe(true)
    expect(screen.queryByText(en.common.actionError)).not.toBeInTheDocument()
  })
})

describe('FocusPage, accessibility', () => {
  it('has no axe violation, in English', async () => {
    open()
    await title()
    await expectNoAxeViolations()
  })
})
