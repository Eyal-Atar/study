import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RouteObject } from 'react-router'
import { RequireAuth } from '../auth/RequireAuth'
import { addPending, readPending } from '../daily/pendingDone'
import type { Next, NextBlock } from '../daily/types'
import { en as dict } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { en } from '../i18n/en'
import { makeBlock, makeMe, makePlan, USER_ID } from '../test/boardFixtures'
import { createFakeApi, type FakeApi } from '../test/fakeApi'
import { examFixture } from '../test/onboardingFixtures'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { AppShell } from './AppShell'
import { DailyLayout } from './DailyLayout'
import { DoneSender } from './DoneSender'
import { OnboardingGate } from './OnboardingGate'
import { EXAMS_PATH, routes, SETTINGS_PATH } from './routes'
import { RouteFocusScope } from './RouteFocusScope'

// W04 Task 15: the new daily screens hold the final addresses, in their own frame; the old screens
// that stay (the exams, the settings, the onboarding) are in the old shell.

const TITLE = 'לתרגל מסלולים קצרים'

function nextBlock(overrides: Partial<NextBlock> = {}): NextBlock {
  return {
    ...makeBlock({ id: 'b-next', task_title: TITLE, task_kind: 'practice', exam_name: 'אלגוריתמים', why: { code: 'phase_practice' } }),
    minutes: 45,
    days_to_exam: 51,
    ...overrides,
  }
}

const NEXT: Next = {
  state: 'task',
  date: '2026-11-16',
  block: nextBlock(),
  then: null,
  move_to: null,
  today: { total: 3, done: 0 },
  week: { days: [{ date: '2026-11-16', done: 0 }], done: 0 },
}

// A user with a plan, and a server that knows the main screen, the calendar and the exams.
function server(me = makeMe()): FakeApi {
  return createFakeApi()
    .on('GET /me', me)
    .on('GET /next', NEXT)
    .on({ method: 'GET', path: /^\/plan/ }, makePlan([]))
    .on('GET /exams', [examFixture()])
}

function open(path: string, fake: FakeApi = server()) {
  return { fake, ...renderRoute(path, { auth: createFakeAuth(fakeSession({ id: USER_ID })), api: fake.api }) }
}

const title = () => screen.findByRole('heading', { level: 1, name: TITLE })

afterEach(() => {
  vi.restoreAllMocks()
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('routes', () => {
  it('the home route sends a signed-out user to login', async () => {
    const { router } = renderRoute('/', { auth: createFakeAuth(null) })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login')
    })
    // The router state changes before React commits the new screen (a transition), so wait for it.
    expect(await screen.findByRole('button', { name: en.login.google })).toBeInTheDocument()
  })

  it('the home route shows loading until the session is known', async () => {
    const { router } = renderRoute('/', { auth: createFakeAuth(null) })
    expect(screen.getByText(en.common.loading)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')

    await waitFor(() => {
      expect(screen.queryByText(en.common.loading)).not.toBeInTheDocument()
    })
  })

  it('the home route of a signed-in user with a plan is the new main screen, in its own frame and not the old shell', async () => {
    const { router } = open('/')

    expect(await title()).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    // The daily frame: one <main>, the screen's, and no bar, banner or navigation of the old shell.
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1, name: TITLE }))
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: en.shell.skipToContent })).not.toBeInTheDocument()
  })

  it('/calendar is the new day calendar, in the daily frame', async () => {
    const { router } = open('/calendar')

    expect(await screen.findByRole('link', { name: dict.calendar.back })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/calendar')
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('/calendar?view=list is the new week list', async () => {
    open('/calendar?view=list')

    expect(await screen.findByRole('radio', { name: dict.calendar.list })).toBeChecked()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })

  it('/focus/:blockId is the new focus screen of that block, in the daily frame', async () => {
    const { router } = open('/focus/b-next')

    expect(await screen.findByRole('button', { name: dict.focus.done })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/focus/b-next')
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })

  // /today is the start_url of the installed app (pwa/manifest.ts) and where a reminder opens
  // (REMINDER_URL on the server); /week and /progress are old bookmarks.
  it.each([
    { from: '/today', to: '/', search: '' },
    { from: '/today?x=1', to: '/', search: '?x=1' },
    { from: '/week', to: '/calendar', search: '?view=list' },
    { from: '/week?from=2026-11-15', to: '/calendar', search: '?view=list' },
    { from: '/progress', to: '/', search: '' },
  ])('$from is replaced by $to with the search "$search"', async ({ from, to, search }) => {
    const { router } = open(from)

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(to)
    })
    expect(router.state.location.search).toBe(search)
    expect(router.state.historyAction).toBe('REPLACE')
    // The redirect is not a navigation the user asked for: the focus stays where it was.
    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveFocus()
    expect(document.body).toHaveFocus()
  })

  it.each([EXAMS_PATH, SETTINGS_PATH])('%s is still inside the old shell, English and left to right', async (path) => {
    open(path, server({ ...makeMe(), locale: 'he' }))

    const nav = within(await screen.findByRole('navigation', { name: en.shell.mainNav }))
    expect(nav.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', EXAMS_PATH])
    expect(screen.getAllByRole('banner')[0]).toHaveTextContent(en.appName.toLowerCase())
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('lang', 'en')
    })
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')
  })

  it('the main navigation of the old shell moves from the exams to the new main screen', async () => {
    const user = userEvent.setup()
    const { router } = open(EXAMS_PATH)

    const nav = within(await screen.findByRole('navigation', { name: en.shell.mainNav }))
    expect(nav.getByRole('link', { name: en.shell.exams })).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('link', { name: en.shell.next })).not.toHaveAttribute('aria-current')

    await user.click(nav.getByRole('link', { name: en.shell.next }))
    expect(router.state.location.pathname).toBe('/')
    expect(await title()).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  // Owner decision: until the add screen (W05) the plus leads to the old exams list, and from there the
  // profile menu reaches the settings.
  it('the plus of the main screen leads to the exams in the old shell, and from there to the settings', async () => {
    const user = userEvent.setup()
    const { router } = open('/')
    // The top row is drawn again once GET /next answers, so the plus is taken from the loaded screen.
    await title()

    await user.click(screen.getByRole('link', { name: dict.common.add }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(EXAMS_PATH)
    })
    expect(await screen.findByRole('heading', { level: 1, name: en.exam.list.title })).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: en.shell.profile }))
    await user.click(screen.getByRole('menuitem', { name: en.shell.settings }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(SETTINGS_PATH)
    })
    expect(await screen.findByRole('heading', { level: 1, name: en.settings.title })).toBeInTheDocument()
  })

  // LocaleSync is passive: the profile's language arrives through the /me the gate reads.
  it('a user whose profile says Hebrew sees the main screen in Hebrew, right to left, with nothing pressed', async () => {
    open('/', server({ ...makeMe(), locale: 'he' }))

    expect(await screen.findByRole('link', { name: he.next.start })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('lang', 'he')
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  })

  it('the calendar route needs a signed-in user', async () => {
    const { router } = renderRoute('/calendar', { auth: createFakeAuth(null) })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login')
    })
  })

  it('the week route needs a signed-in user', async () => {
    const { router } = renderRoute('/week', { auth: createFakeAuth(null) })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login')
    })
  })

  it('an unknown path shows not found', async () => {
    renderRoute('/nope', { auth: createFakeAuth(null) })

    expect(await screen.findByRole('heading', { name: en.notFound.title })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.notFound.backHome })).toHaveAttribute('href', '/')
  })
})

// The shape of the tree: every signed-in route waits behind one sender of the offline Done presses and
// behind the gate (which reads GET /me, what LocaleSync needs), above both frames.
describe('the tree of the signed-in routes', () => {
  function signedIn(): RouteObject {
    const root = routes[0]?.children?.find((route) => route.Component === RequireAuth)
    if (root === undefined) throw new Error('no RequireAuth route')
    return root
  }

  // The routes with a path or an index under `list`, each with the components of the layout routes above it.
  function leaves(list: readonly RouteObject[], above: unknown[] = []): { path: string; above: unknown[] }[] {
    return list.flatMap((route) => {
      const chain = route.Component === undefined || route.Component === null ? above : [...above, route.Component]
      const own = route.path !== undefined || route.index === true ? [{ path: route.path ?? '(index)', above: chain }] : []
      return [...own, ...leaves(route.children ?? [], chain)]
    })
  }

  it('DoneSender is the only child of RequireAuth, and OnboardingGate the only child of DoneSender', () => {
    const auth = signedIn()
    expect(auth.children).toHaveLength(1)
    const sender = auth.children?.[0]
    expect(sender?.Component).toBe(DoneSender)
    expect(sender?.children).toHaveLength(1)
    expect(sender?.children?.[0]?.Component).toBe(OnboardingGate)
  })

  // The memory of the route focus is shared by both frames, so it sits above them, once.
  it('RouteFocusScope is the only child of OnboardingGate', () => {
    const gate = signedIn().children?.[0]?.children?.[0]
    expect(gate?.children).toHaveLength(1)
    expect(gate?.children?.[0]?.Component).toBe(RouteFocusScope)
  })

  it('the daily screens are in the daily frame and the old screens in the old shell, never both', () => {
    const all = leaves(signedIn().children ?? [])
    const frameOf = (path: string) => {
      const leaf = all.find((l) => l.path === path)
      if (leaf === undefined) throw new Error(`no route ${path}`)
      return { daily: leaf.above.includes(DailyLayout), shell: leaf.above.includes(AppShell) }
    }
    for (const path of ['/', '/focus/:blockId', '/calendar']) expect(frameOf(path), path).toEqual({ daily: true, shell: false })
    for (const path of ['/exams', '/exams/:examId', '/settings', '/settings/delete-account']) expect(frameOf(path), path).toEqual({ daily: false, shell: true })
    for (const path of ['/today', '/week', '/progress']) expect(frameOf(path), path).toEqual({ daily: false, shell: false })
  })
})

// W04 Task 7 review: the services of the daily frame are mounted once, and speak the user's language.
describe('the services of the daily frame', () => {
  it.each([
    ['English', makeMe(), dict],
    ['Hebrew', { ...makeMe(), locale: 'he' as const }, he],
  ] as const)('in %s: one announcer, outside main, says the network went in the words of the new dictionary', async (_name, me, words) => {
    open('/', server(me))
    expect(await screen.findByRole('link', { name: words.next.start })).toBeInTheDocument()
    expect(screen.queryByText(words.offline.announce)).not.toBeInTheDocument()

    act(() => {
      onlineManager.setOnline(false)
    })

    const announcer = await screen.findByText(words.offline.announce)
    expect(announcer).toHaveAttribute('role', 'status')
    expect(announcer).toHaveClass('sr-only')
    expect(screen.getByRole('main')).not.toContainElement(announcer)
    expect(screen.getAllByText(words.offline.announce)).toHaveLength(1)
    // In the font of the new kit: a text in the old font would make the browser fetch that font now, offline.
    expect(announcer.closest('.font-wn-sans')).not.toBeNull()
  })

  it('the time zone of the device is sent once, and the toast is in the words of the new dictionary', async () => {
    // The browser reports another zone than the profile's; every other part of resolvedOptions stays real.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const real = Intl.DateTimeFormat.prototype.resolvedOptions
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...real.call(this), timeZone: 'Pacific/Auckland' }
    })
    const fake = server({ ...makeMe(), locale: 'he' }).on('PATCH /me', { ...makeMe('Pacific/Auckland'), locale: 'he', plan_affected: true })
    open('/', fake)

    expect(await screen.findByText(he.timezone.changed)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: he.timezone.showChange })).toBeInTheDocument()
    expect(fake.calls('PATCH', '/me').filter((call) => (call.body as { timezone?: string }).timezone !== undefined)).toHaveLength(1)
  })
})

// W04 Task 9b review: a Done kept offline is sent from a screen of the new frame, and its toast shows once.
describe('the offline Done sender on the real routes', () => {
  it('sends a waiting Done on the main screen, and the sent toast shows exactly once', async () => {
    const fake = server().on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, {})
    open('/', fake)
    expect(await title()).toBeInTheDocument()
    // Done was pressed on this device without a network.
    act(() => {
      onlineManager.setOnline(false)
    })
    addPending(USER_ID, 'b1', 1)
    expect(fake.calls('POST')).toEqual([])

    act(() => {
      onlineManager.setOnline(true)
    })
    expect(await screen.findByText(dict.offline.doneSent(1))).toBeInTheDocument()
    await waitFor(() => {
      expect(fake.calls('POST', '/blocks/b1/complete')).toHaveLength(1)
    })
    expect(readPending(USER_ID)).toEqual([])
    expect(screen.getAllByRole('region', { name: dict.toast.region })).toHaveLength(1)
    expect(screen.getAllByText(dict.offline.doneSent(1))).toHaveLength(1)
  })
})

// W04 Task 15 review (I1): the two frames are siblings, so a move between them mounts a new frame. The
// focus still goes to the title of the new screen, and a first load still moves nothing.
describe('the focus across the two frames', () => {
  it('a first load moves nothing', async () => {
    open('/')

    expect(await title()).not.toHaveFocus()
    expect(document.body).toHaveFocus()
  })

  it('the plus on the main screen moves the focus to the title of the exams', async () => {
    const user = userEvent.setup()
    open('/')
    await title()

    await user.click(screen.getByRole('link', { name: dict.common.add }))
    const heading = await screen.findByRole('heading', { level: 1, name: en.exam.list.title })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
  })

  it('"Next" in the old shell moves the focus to the title of the main screen', async () => {
    const user = userEvent.setup()
    open(EXAMS_PATH)

    const nav = within(await screen.findByRole('navigation', { name: en.shell.mainNav }))
    await user.click(nav.getByRole('link', { name: en.shell.next }))
    const heading = await title()
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
  })
})

// W04 Task 15 review (M5, I2): a Hebrew user on the real routes.
describe('a Hebrew user moving between the two frames', () => {
  const hebrew = () => server({ ...makeMe(), locale: 'he' })

  it('/ → /exams → /: English and left to right on the exams, Hebrew and right to left back home', async () => {
    const user = userEvent.setup()
    open('/', hebrew())
    expect(await screen.findByRole('link', { name: he.next.start })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('lang', 'he')

    await user.click(screen.getByRole('link', { name: he.common.add }))
    const nav = within(await screen.findByRole('navigation', { name: en.shell.mainNav }))
    expect(document.documentElement).toHaveAttribute('lang', 'en')
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')

    await user.click(nav.getByRole('link', { name: en.shell.next }))
    expect(await screen.findByRole('link', { name: he.next.start })).toBeInTheDocument()
    expect(document.documentElement).toHaveAttribute('lang', 'he')
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  })

  it('the toast region of the daily frame is named in Hebrew, and is in the font of the new kit', async () => {
    const fake = hebrew().on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, {})
    open('/', fake)
    expect(await screen.findByRole('link', { name: he.next.start })).toBeInTheDocument()
    act(() => {
      onlineManager.setOnline(false)
    })
    addPending(USER_ID, 'b1', 1)
    act(() => {
      onlineManager.setOnline(true)
    })

    const toast = await screen.findByText(he.offline.doneSent(1))
    const region = screen.getByRole('region', { name: he.toast.region })
    expect(region).toContainElement(toast)
    expect(within(region).getByRole('button', { name: he.toast.close })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: en.common.notifications })).not.toBeInTheDocument()
    expect(region).toHaveClass('font-wn-sans')
    // Under the top row, clear of the main button and the row under it.
    expect(region).toHaveAttribute('data-placement', 'under-top-bar')
  })

  it('the old replan dialog, opened from the Hebrew main screen, turns the page English and left to right while it is open', async () => {
    const user = userEvent.setup()
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const real = Intl.DateTimeFormat.prototype.resolvedOptions
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...real.call(this), timeZone: 'Pacific/Auckland' }
    })
    const fake = hebrew().on('PATCH /me', { ...makeMe('Pacific/Auckland'), locale: 'he', plan_affected: true })
    open('/', fake)

    await user.click(await screen.findByRole('button', { name: he.timezone.showChange }))
    const dialog = await screen.findByRole('dialog', { name: en.replan.title })
    expect(document.documentElement).toHaveAttribute('lang', 'en')
    expect(document.documentElement).toHaveAttribute('dir', 'ltr')

    await user.click(within(dialog).getByRole('button', { name: en.replan.notNow }))
    await waitFor(() => {
      expect(document.documentElement).toHaveAttribute('lang', 'he')
    })
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
  })
})
