import { onlineManager, QueryClient } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetGreeting } from '../archie/greeting'
import { reviewKey } from '../board/api'
import { en } from '../i18n/en'
import { examsKey, type Exam } from '../onboarding/api'
import { makeBlock } from '../test/boardFixtures'
import { createFakeApi, problem } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { COMPLETED_AT, examFixture, meFixture } from '../test/onboardingFixtures'
import { renderRoute } from '../test/renderRoute'
import { FOCUS_RING } from '../ui/styles'
import { clearIntent, sendIntent, takeIntent } from './intent'
import { DEV_TIER_KEY } from './tier'

// sendIntent as it is, counted: StrictMode runs every effect twice, and the intent goes out once.
vi.mock('./intent', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./intent')>()
  return { ...actual, sendIntent: vi.fn(actual.sendIntent) }
})

// Archi's anchor and what it opens (S40, Task 4), inside the real routes and the real shell. The
// cache is the test's own QueryClient: the anchor reads it and never asks the server.

const c = en.companion
const USER = 'user-a'

// The exact look of the anchor (the plan's Global Constraints), plus the shared focus ring. On a
// phone he stands on the navigation's top edge (56px and its 1px border); keyboard-focused he rises
// above it, so the whole ring shows; on a computer he is 4px up from the window's edge, the ring's
// 2px gap and 2px line.
const ANCHOR = [
  'fixed',
  'z-30',
  'data-[focus-visible]:z-50',
  'end-[max(0.5rem,env(safe-area-inset-right))]',
  'bottom-[calc(var(--spacing-bottombar)+1px+env(safe-area-inset-bottom))]',
  'size-14',
  'cursor-pointer',
  'rounded-full',
  'lg:end-6',
  'lg:bottom-1',
  'lg:size-[72px]',
]

// A signed-in student with a plan, on `path`. Without `exams` GET /exams never answers, so the cache
// never learns whether there are any (a failed list is an error with Archi in it, and then the anchor
// stays away: S58 Task 16).
function open(path: string, { exams }: { exams?: Exam[] } = {}) {
  const auth = createFakeAuth(fakeSession())
  // The calendar's own answers never come: it stays loading. A failed calendar is an error with Archi
  // in it, and then the anchor stays away (S58, one Archi on the screen).
  const never = () => new Promise<never>(() => undefined)
  const fake = createFakeApi()
    .on('GET /me', meFixture({ onboarding_completed_at: COMPLETED_AT }))
    .on('GET /today', never)
    .on({ method: 'GET', path: /^\/plan/ }, never)
  fake.on('GET /exams', exams ?? never)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return { fake, queryClient, user: userEvent.setup(), ...renderRoute(path, { auth, api: fake.api, queryClient }) }
}

const anchor = () => screen.findByRole('button', { name: c.anchor })
const sheet = () => screen.getByRole('dialog')
const card = (name: string) => within(sheet()).queryByRole('button', { name })
// Every button of the sheet after the X of its heading.
const cards = () => within(sheet()).getAllByRole('button').slice(1)

async function press(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await anchor())
  return screen.findByRole('dialog')
}

// Yesterday's blocks that still wait for an answer: what the morning review is about.
const twoPlanned = () => ({ blocks: [makeBlock({ id: 'r1' }), makeBlock({ id: 'r2' })] })

async function examsCached(queryClient: QueryClient, count: number) {
  await waitFor(() => {
    expect(queryClient.getQueryData<Exam[]>(examsKey(USER))).toHaveLength(count)
  })
}

// A frame passes: the one in which a chosen card's intent goes out.
async function nextFrame() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve))
  })
}

// 11:25 on the device's clock, which is the profile's here (meFixture): before noon, so the review
// has its morning name, and late enough that 20 minutes ago is the same day.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 11, 25))
  resetGreeting()
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(sendIntent).mockClear()
  onlineManager.setOnline(true)
  localStorage.removeItem(DEV_TIER_KEY)
  clearIntent()
})

describe('the anchor', () => {
  // S58 Task 16: a failed exams list is an error with Archi in it, so the anchor stays away.
  it('is not shown while a failed exams list has Archi in its error', async () => {
    const view = open('/exams', { exams: [] })
    view.fake.on('GET /exams', () => Promise.reject(problem(500, 'internal_error')))
    await view.queryClient.invalidateQueries({ queryKey: examsKey(USER) })
    const alert = await screen.findByRole('alert')
    expect(alert.querySelector('[data-mood]')).not.toBeNull()
    expect(screen.queryByRole('button', { name: c.anchor })).not.toBeInTheDocument()
  })

  it('is Archi alone: the exact place and size, no frame, no badge, and no motion class on the button', async () => {
    open('/exams')
    const button = await anchor()
    expect(button.className.split(/\s+/).sort()).toEqual([...ANCHOR, ...FOCUS_RING.split(' ')].sort())
    expect(button).toHaveAttribute('data-archi-anchor', '')
    expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    // His name is the label; inside there is only the picture.
    expect(button).toHaveTextContent('')
    expect(button.children).toHaveLength(1)
    const avatar = button.querySelector('[data-size="avatar"][data-mood="joy"]')
    expect(avatar).toHaveClass('size-14', 'lg:size-[72px]')
    const image = avatar?.querySelector('img')
    expect(image).toHaveAttribute('alt', '')
    // On every screen from the first paint: not a lazy image.
    expect(image).toHaveAttribute('loading', 'eager')
    expect(button.querySelector('.archie-fx')).toBeNull()
    expect(button.querySelector('.archie-breathe')).toBeNull()
    expect(button.querySelector('.archie-hop')).toBeNull()
  })

  it('breathes while he waits, and greets with one tilt of the head on the first load of the app (renderRoute is StrictMode)', async () => {
    open('/exams')
    const button = await anchor()
    expect(button.querySelector('[data-size="avatar"][data-breathes]')).not.toBeNull()
    // The positive marker: the tilt is on him.
    await waitFor(() => {
      expect(button.querySelector('[data-entrance="wave"]')).not.toBeNull()
    })
  })

  // The anchor is the one Archi on every screen: whoever asked the system for less motion sees him
  // still, the picture alone, on the first load of the app as on any other.
  it('under reduced motion he has no gesture, no breath and no entrance, and the picture is there', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('prefers-reduced-motion: reduce'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    )
    try {
      open('/exams')
      const button = await anchor()
      const avatar = button.querySelector('[data-size="avatar"][data-mood="joy"]')
      expect(avatar).not.toBeNull()
      const image = avatar?.querySelector('img')
      expect(image).toHaveAttribute('alt', '')
      expect(avatar?.querySelector('[class*="archie-wave"], [class*="archie-breathe"]')).toBeNull()
      expect(button.querySelector('[class*="archie-wave"], [class*="archie-breathe"], .archie-hop')).toBeNull()
      expect(button.querySelector('[data-entrance]')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('greets once for each load of the app: a second mount after the first stands without the tilt', async () => {
    const first = open('/exams')
    const firstButton = await anchor()
    expect(firstButton.querySelector('[data-entrance="wave"]')).not.toBeNull()
    first.unmount()

    open('/exams')
    const secondButton = await anchor()
    // He is there and breathing (the positive marker) and has no gesture.
    expect(secondButton.querySelector('[data-size="avatar"][data-breathes]')).not.toBeNull()
    expect(secondButton.querySelector('[data-entrance]')).toBeNull()
  })

  it('is not mounted as a closed dialog: the sheet is in the tree only while it is open', async () => {
    const { user } = open('/exams')
    await anchor()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.querySelector('.archie-frame')).toBeNull()

    await press(user)
    expect(sheet()).toHaveAccessibleName(c.home.title)
    await user.click(within(sheet()).getByRole('button', { name: en.common.close }))
    // No exit animation to wait for (decision 9): gone at once, and the focus is back on him.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(async () => {
      expect(await anchor()).toHaveFocus()
    })
  })

  it('opens with Space too', async () => {
    const { user } = open('/exams')
    ;(await anchor()).focus()
    await user.keyboard(' ')
    expect(await screen.findByRole('dialog', { name: c.home.title })).toBeInTheDocument()
  })
})

describe('what he says about the screen', () => {
  it('on the exams screen, "What’s on this screen" explains the exams', async () => {
    const { user } = open('/exams')
    await press(user)
    const about = card(c.home.screen)
    expect(about).toBeInTheDocument()
    await user.click(about as HTMLElement)
    expect(sheet()).toHaveAccessibleName(c.screens.exams.title)
    expect(sheet()).toHaveTextContent(c.screens.exams.points[0])
  })

  it('on the phone’s calendar he explains the phone’s calendar', async () => {
    // jsdom has no matchMedia, so the width is a phone's.
    const { user } = open('/calendar')
    await press(user)
    await user.click(card(c.home.screen) as HTMLElement)
    expect(sheet()).toHaveAccessibleName(c.screens.calendarPhone.title)
    expect(sheet()).toHaveTextContent(c.screens.calendarPhone.points[1])
  })

  // S29: a smiling figure beside the form that deletes the account is joy in the wrong place
  // (the voice, principle 4), so this screen joins the ones without an anchor.
  it('the screen that deletes the account has no anchor', async () => {
    open('/settings/delete-account')
    expect(await screen.findByRole('heading', { level: 1, name: en.settings.deleteAccount.title })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: c.anchor })).not.toBeInTheDocument()
    expect(document.querySelector('[data-archi-anchor]')).toBeNull()
  })

  it('the settings screen beside it keeps its anchor', async () => {
    open('/settings')
    expect(await anchor()).toBeInTheDocument()
  })

  // A decision of the manager: an empty screen has none of the things the points describe.
  // The exams screen with no exam draws Archi in its empty state, so it has no anchor at all (S58,
  // below); the calendar here is still loading, so its anchor is there.
  it('with no exam in the cache, /calendar has no such card', async () => {
    const { user, queryClient } = open('/calendar', { exams: [] })
    await examsCached(queryClient, 0)
    await press(user)
    expect(card(c.home.screen)).not.toBeInTheDocument()
    // The rest of the sheet is as always.
    expect(card(c.home.tip)).toBeInTheDocument()
    expect(card(en.calendar.side.freeTime)).toBeInTheDocument()
  })

  it.each(['/calendar', '/exams'])('with an exam in the cache, %s has the card', async (path) => {
    const { user, queryClient } = open(path, { exams: [examFixture()] })
    await examsCached(queryClient, 1)
    await press(user)
    expect(card(c.home.screen)).toBeInTheDocument()
  })

  it('no exam says nothing about the settings: the card stays there', async () => {
    const { user, queryClient } = open('/settings')
    queryClient.setQueryData(examsKey(USER), [])
    await press(user)
    await user.click(card(c.home.screen) as HTMLElement)
    expect(sheet()).toHaveAccessibleName(c.screens.settings.title)
  })

  it('an active exam’s screen has the card', async () => {
    const { user, queryClient } = open('/exams/e1', { exams: [examFixture()] })
    await examsCached(queryClient, 1)
    await press(user)
    await user.click(card(c.home.screen) as HTMLElement)
    expect(sheet()).toHaveAccessibleName(c.screens.exam.title)
  })

  it.each(['pending', 'waiting_moed_b', 'done'] as const)('a %s exam’s screen has no such card', async (state) => {
    const { user, queryClient } = open('/exams/e1', { exams: [examFixture({ state })] })
    await examsCached(queryClient, 1)
    await press(user)
    expect(card(c.home.screen)).not.toBeInTheDocument()
  })

  it('an exam that is not in the list has no such card', async () => {
    const { user, queryClient } = open('/exams/gone', { exams: [examFixture()] })
    await examsCached(queryClient, 1)
    await press(user)
    expect(card(c.home.screen)).not.toBeInTheDocument()
  })

  it('while the cache does not know the exam, the card stays', async () => {
    const { user, queryClient } = open('/exams/e1')
    await anchor()
    expect(queryClient.getQueryData(examsKey(USER))).toBeUndefined()
    await press(user)
    expect(card(c.home.screen)).toBeInTheDocument()
  })
})

// S58 Task 13 (C10, Eyal): a screen that shows its empty state with Archi has him once, there.
describe('one Archi on the screen', () => {
  it('the empty exams list hides the anchor, and the first exam brings it back, with no request of his own', async () => {
    const { queryClient, fake } = open('/exams', { exams: [] })
    await examsCached(queryClient, 0)
    await screen.findByText(en.exam.list.empty)
    expect(screen.queryByRole('button', { name: c.anchor })).not.toBeInTheDocument()
    const before = fake.calls().length
    act(() => {
      queryClient.setQueryData(examsKey(USER), [examFixture()])
    })
    expect(await anchor()).toBeInTheDocument()
    // What went out after is the exams screen's own (an exam's tasks), never one of his.
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(fake.calls().slice(before).filter((call) => !call.path.startsWith('/exams'))).toEqual([])
  })

  it('a sheet that is open when the empty state arrives closes with the anchor', async () => {
    const { user, queryClient } = open('/exams', { exams: [examFixture()] })
    await examsCached(queryClient, 1)
    await press(user)
    act(() => {
      queryClient.setQueryData(examsKey(USER), [])
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: c.anchor })).not.toBeInTheDocument()
  })
})

describe('what he brings up first', () => {
  it('a fresh review in the cache is his sentence, and its card comes first', async () => {
    const { user, queryClient } = open('/exams')
    await anchor()
    queryClient.setQueryData(reviewKey(USER), twoPlanned())
    await press(user)
    expect(sheet()).toHaveAccessibleName(en.review.lead(2))
    expect(cards()[0]).toHaveAccessibleName(en.review.title)
  })

  // S29 decision 11: a review that waits is still his first word later the same day.
  it('the same answer from 20 minutes ago, the same day, is still his sentence', async () => {
    const { user, queryClient } = open('/exams')
    await anchor()
    queryClient.setQueryData(reviewKey(USER), twoPlanned(), { updatedAt: Date.now() - 20 * 60_000 })
    await press(user)
    expect(sheet()).toHaveAccessibleName(en.review.lead(2))
    expect(cards()[0]).toHaveAccessibleName(en.review.title)
  })

  // The calendar is the only screen that asks for the review. TanStack drops an answer no screen
  // watches after gcTime (5 minutes by default), so without a long gcTime on that query the
  // same-day rule would find nothing to trust once the student had left the calendar.
  it('long after the calendar left the tree, the review it read is still his first word', async () => {
    const { fake, queryClient, router } = open('/calendar')
    fake.on('GET /review', twoPlanned())
    await queryClient.invalidateQueries({ queryKey: reviewKey(USER) })
    await waitFor(() => {
      expect(queryClient.getQueryData(reviewKey(USER))).toEqual(twoPlanned())
    })

    // The timers are faked only from here to the end of the wait: the query arms its removal with
    // setTimeout as its last observer leaves, and the library's own waits need the real one.
    const at = new Date(2026, 10, 24, 11, 25)
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(at)
    await act(async () => {
      await router.navigate('/exams')
    })
    expect(queryClient.getQueryCache().find({ queryKey: reviewKey(USER) })?.getObserversCount()).toBe(0)
    // Twenty minutes with no screen watching the review: four times the default gcTime.
    act(() => {
      vi.advanceTimersByTime(20 * 60_000)
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(at.getTime() + 20 * 60_000))

    const user = userEvent.setup()
    await press(user)
    expect(sheet()).toHaveAccessibleName(en.review.lead(2))
    expect(cards()[0]).toHaveAccessibleName(en.review.title)
  })

  it('the same answer from yesterday is not trusted: he asks how to help', async () => {
    const { user, queryClient } = open('/exams')
    await anchor()
    queryClient.setQueryData(reviewKey(USER), twoPlanned(), { updatedAt: Date.now() - 24 * 60 * 60_000 })
    await press(user)
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(card(en.review.title)).not.toBeInTheDocument()
    expect(card(en.review.titleLater)).not.toBeInTheDocument()
  })

  it('in the evening the card of the review is named Earlier blocks', async () => {
    vi.setSystemTime(new Date(2026, 10, 24, 19, 0))
    const { user, queryClient } = open('/exams')
    await anchor()
    queryClient.setQueryData(reviewKey(USER), twoPlanned())
    await press(user)
    expect(sheet()).toHaveAccessibleName(en.review.lead(2))
    expect(cards()[0]).toHaveAccessibleName(en.review.titleLater)
  })

  it('is read on the press, and does not change while the sheet is open', async () => {
    const { user, queryClient } = open('/exams')
    await press(user)
    expect(sheet()).toHaveAccessibleName(c.home.title)
    act(() => {
      queryClient.setQueryData(reviewKey(USER), twoPlanned())
    })
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(card(en.review.title)).not.toBeInTheDocument()

    // The next press reads again.
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await press(user)
    expect(sheet()).toHaveAccessibleName(en.review.lead(2))
  })

  it('opening the sheet asks the server nothing', async () => {
    const { user, fake, queryClient } = open('/exams', { exams: [examFixture()] })
    await examsCached(queryClient, 1)
    // The screen's own requests have gone out and come back.
    await new Promise((resolve) => setTimeout(resolve, 100))
    const before = fake.calls().length
    expect(before).toBeGreaterThan(0)

    await press(user)
    await user.click(card(c.home.screen) as HTMLElement)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(fake.calls()).toHaveLength(before)
  })
})

describe('free time', () => {
  it('from another screen: the calendar opens, the sheet is gone, and the intent waits for the calendar', async () => {
    const { user, router } = open('/exams')
    await press(user)
    await user.click(card(en.calendar.side.freeTime) as HTMLElement)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/calendar')
    })
    expect(screen.queryByRole('dialog', { name: c.home.title })).not.toBeInTheDocument()
    expect(takeIntent(Date.now())).toBe('freeTime')
  })

  it('on the calendar itself there is no navigation: the sheet closes and the intent waits', async () => {
    const { user, router } = open('/calendar?view=week')
    await press(user)
    await user.click(card(en.calendar.side.freeTime) as HTMLElement)

    expect(screen.queryByRole('dialog', { name: c.home.title })).not.toBeInTheDocument()
    // The intent goes out a frame after the sheet has gone (React Aria's focus comes back first).
    await nextFrame()
    expect(router.state.location.pathname).toBe('/calendar')
    expect(router.state.location.search).toBe('?view=week')
    expect(takeIntent(Date.now())).toBe('freeTime')
  })
})

describe('the intent goes out once, and only for a card', () => {
  it('in StrictMode a chosen card sends its intent once', async () => {
    const { user } = open('/calendar?view=week')
    await press(user)
    await user.click(card(en.calendar.side.freeTime) as HTMLElement)
    await nextFrame()
    await nextFrame()
    expect(sendIntent).toHaveBeenCalledTimes(1)
    expect(sendIntent).toHaveBeenCalledWith('freeTime')
  })

  it.each([
    ['Escape', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    ['the X', async (user: ReturnType<typeof userEvent.setup>) => user.click(within(sheet()).getAllByRole('button', { name: en.common.close })[0] as HTMLElement)],
  ])('%s sends nothing, and the path stays', async (_, close) => {
    const { user, router } = open('/exams')
    await press(user)
    await close(user)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    // The focus is back on the anchor: the frame in which an intent would go out has passed.
    await waitFor(async () => {
      expect(await anchor()).toHaveFocus()
    })
    await nextFrame()
    expect(sendIntent).not.toHaveBeenCalled()
    expect(takeIntent(Date.now())).toBeNull()
    expect(router.state.location.pathname).toBe('/exams')
  })
})

describe('a move to another screen', () => {
  it('closes the sheet: what he decided on the press was about the screen that was left', async () => {
    const { user, router } = open('/exams')
    await press(user)
    await act(async () => {
      await router.navigate('/settings')
    })
    expect(router.state.location.pathname).toBe('/settings')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('without a network (S38)', () => {
  it('free time is disabled and says why, and a fresh review is not offered', async () => {
    const { user, queryClient } = open('/exams')
    await anchor()
    queryClient.setQueryData(reviewKey(USER), twoPlanned())
    act(() => {
      onlineManager.setOnline(false)
    })

    await press(user)
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(card(en.review.title)).not.toBeInTheDocument()
    const freeTime = card(en.calendar.side.freeTime)
    expect(freeTime).toBeDisabled()
    expect(freeTime).toHaveAccessibleDescription(c.home.freeTimeOffline)
    expect(takeIntent(Date.now())).toBeNull()
  })
})

describe('the Pro tier, as a developer tries it', () => {
  it('opens on the conversation', async () => {
    localStorage.setItem(DEV_TIER_KEY, 'pro')
    const { user } = open('/exams')
    await press(user)
    expect(sheet()).toHaveAccessibleName(c.coach.title)
  })
})
