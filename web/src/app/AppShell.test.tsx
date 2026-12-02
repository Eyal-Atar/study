import type { Session } from '@supabase/auth-js'
import { onlineManager, QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { todayKey } from '../board/api'
import { en } from '../i18n/en'
import { focusPath } from '../session/focusSession'
import { makeToday } from '../test/boardFixtures'
import { COMPLETED_AT, examFixture, meFixture } from '../test/onboardingFixtures'
import { makeProgress } from '../progress/testFixtures'
import { SproutIcon } from '../ui/icons'
import { createFakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import type * as ToastModule from '../ui/toast'
import { useToast, type ToastApi } from '../ui/useToast'

// The shell's own ToastRegion, untouched, with one addition: the test gets the toast API of the
// app, so it can show a toast and look at where the real region stands (S40).
const toasts = vi.hoisted(() => ({ api: undefined as ToastApi | undefined }))
vi.mock('../ui/toast', async (importOriginal) => {
  const actual = await importOriginal<typeof ToastModule>()
  function ToastRegion(props: Parameters<typeof actual.ToastRegion>[0]) {
    const api = useToast()
    useEffect(() => {
      toasts.api = api
    }, [api])
    return <actual.ToastRegion {...props} />
  }
  return { ...actual, ToastRegion }
})

// Emoji are written as code points, so this file holds no emoji character.
const FACE = String.fromCodePoint(0x1f642)
const FAMILY = [0x1f468, 0x1f469, 0x1f467].map((c) => String.fromCodePoint(c)).join(String.fromCodePoint(0x200d))

// A signed-in user with a plan, on `path`, inside the real routes.
function open(path: string, session: Session = fakeSession()) {
  const auth = createFakeAuth(session)
  const api = createFakeApi().on('GET /me', meFixture({ onboarding_completed_at: COMPLETED_AT })).api
  return { auth, ...renderRoute(path, { auth, api }) }
}

// A session as Google gives it: with or without a name, with or without an email.
function sessionOf({ fullName, email }: { fullName?: string; email?: string }): Session {
  const session = fakeSession()
  return {
    ...session,
    user: { ...session.user, email, user_metadata: fullName === undefined ? {} : { full_name: fullName } },
  }
}

async function profileButton() {
  return screen.findByRole('button', { name: en.shell.profile })
}

beforeEach(() => {
  sessionStorage.clear()
  toasts.api = undefined
})

// The shell of this test is on the screen (a loading screen before it has a <main> of its own).
async function shellMounted() {
  await waitFor(() => {
    expect(toasts.api).toBeDefined()
  })
}

describe('AppShell', () => {
  it('the skip link is a 44px target (S58 L2)', async () => {
    open('/calendar')
    await profileButton()

    const skip = screen.getByRole('link', { name: en.shell.skipToContent })
    expect(skip).toHaveClass('min-h-touch', 'inline-flex', 'items-center')
  })

  it('the first Tab stop is "skip to content", and Enter on it moves the focus to main', async () => {
    const user = userEvent.setup()
    const { router } = open('/calendar')
    await profileButton()

    await user.tab()
    const skip = screen.getByRole('link', { name: en.shell.skipToContent })
    expect(skip).toHaveFocus()
    expect(skip).toHaveAttribute('href', '#main')

    await user.keyboard('{Enter}')
    const main = screen.getByRole('main')
    expect(main).toHaveFocus()
    expect(main).toHaveAttribute('id', 'main')
    // The router did not see a navigation.
    expect(router.state.location.pathname).toBe('/calendar')
    expect(router.state.location.hash).toBe('')
  })

  it('has one main navigation with the three destinations in order, and only the current one is marked', async () => {
    open('/exams')

    const navs = await screen.findAllByRole('navigation', { name: en.shell.mainNav })
    expect(navs).toHaveLength(1)
    expect(screen.getAllByRole('navigation')).toHaveLength(1)
    const nav = within(screen.getByRole('navigation', { name: en.shell.mainNav }))
    const links = nav.getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual([en.shell.calendar, en.shell.exams, en.shell.progress])
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/calendar', '/exams', '/progress'])
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page', null])
    expect(nav.queryByRole('link', { name: en.shell.settings })).not.toBeInTheDocument()
    // The icons are decoration: the name of a link is its label alone.
    for (const link of links) expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    // The icons of the mockup's bottom bar: the progress is a sprout (S31 decision 29).
    const sprout = render(<SproutIcon />).container.querySelector('svg')?.innerHTML
    expect(sprout).toBeTruthy()
    expect(links.map((link) => link.querySelector('svg')?.innerHTML === sprout)).toEqual([false, false, true])
    expect(nav.queryByRole('link', { name: en.shell.progress })?.querySelector('.lucide-trending-up')).toBeNull()
  })

  it('on the week of the calendar the calendar is the current destination', async () => {
    open('/calendar?view=week')

    const nav = within(await screen.findByRole('navigation', { name: en.shell.mainNav }))
    expect(nav.getAllByRole('link').map((link) => link.getAttribute('aria-current'))).toEqual(['page', null, null])
  })

  it('one banner holds the logo, the progress chip and the profile button', async () => {
    const auth = createFakeAuth(fakeSession())
    const api = createFakeApi()
      .on('GET /me', meFixture({ onboarding_completed_at: COMPLETED_AT }))
      .on('GET /progress', makeProgress({ streak: { current: 5, longest: 9, studied_today: true, today: '2026-11-16' }, level: 3 })).api
    renderRoute('/exams', { auth, api })

    const banner = within(await screen.findByRole('banner'))
    expect(screen.getAllByRole('banner')).toHaveLength(1)
    expect(banner.getByText(en.appName)).toBeInTheDocument()
    // The logo of the mockup (S31 decision 29): Archie's joy as a 34px avatar, decoration beside
    // the name, and the name in the display font.
    // In the banner: while GET /me loads, the gate's own h1 for screen readers is the name too (S29 Task 3).
    const logo = banner.getByText(en.appName).parentElement
    const archie = logo?.querySelector('[data-size="avatar"]')
    expect(archie).toHaveAttribute('data-mood', 'joy')
    expect(archie).toHaveClass('size-[34px]')
    expect(archie?.querySelector('img')).toHaveAttribute('alt', '')
    expect(banner.getByText(en.appName)).toHaveClass('font-display', 'font-bold')
    expect(await banner.findByRole('button', { name: en.shell.profile })).toBeInTheDocument()
    expect(await banner.findByRole('link', { name: en.shell.progressChip(5, 3) })).toHaveAttribute('href', '/progress')
  })

  // S29 Task 7 (bug 14): at 200% text the bar was one row that could not break, 449px wide on a 390px phone, and the
  // letter on the profile button was cut. jsdom has no layout, so this checks what keeps the bar inside the window:
  // the row wraps and grows (a least height, not a fixed one), and the group of the chip may shrink.
  it('the bar wraps instead of widening the page', async () => {
    open('/exams')
    const profile = await profileButton()
    const group = profile.parentElement
    expect(group).toHaveClass('ms-auto', 'flex', 'min-w-0', 'items-center')
    expect(group).not.toHaveClass('shrink-0')
    const row = group?.parentElement
    expect(row).toHaveClass('flex', 'flex-wrap', 'min-h-14', 'lg:min-h-topbar')
    expect(row).not.toHaveClass('h-14')
    expect(row).not.toHaveClass('lg:h-topbar')
  })

  // The calendar draws its own header below lg, so there the bar still folds to nothing: the least height too.
  it('on the calendar the bar still folds to nothing below lg', async () => {
    open('/calendar')
    const row = within(await screen.findByRole('navigation', { name: en.shell.mainNav })).getAllByRole('link')[0]?.parentElement?.parentElement
    await waitFor(() => {
      expect(row).toHaveClass('max-lg:h-0', 'max-lg:min-h-0')
    })
  })

  it('without an answer from GET /progress the shell has no chip and no error', async () => {
    open('/settings')

    expect(await screen.findByRole('heading', { level: 1, name: en.settings.title })).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    const banner = within(screen.getByRole('banner'))
    expect(banner.queryByRole('link', { name: /streak/ })).not.toBeInTheDocument()
    expect(banner.queryByRole('alert')).not.toBeInTheDocument()
    expect(banner.getByRole('button', { name: en.shell.profile })).toBeInTheDocument()
  })

  it('on the settings screen no destination is marked', async () => {
    open('/settings')

    const nav = within(await screen.findByRole('navigation', { name: en.shell.mainNav }))
    for (const link of nav.getAllByRole('link')) expect(link).not.toHaveAttribute('aria-current')
  })

  it('the profile button opens a menu with settings and sign out', async () => {
    const user = userEvent.setup()
    open('/today')

    const button = await profileButton()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    await user.click(button)
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([en.shell.settings, en.shell.signOut])
  })

  it('"settings" in the profile menu opens the settings screen', async () => {
    const user = userEvent.setup()
    const { router } = open('/today')

    await user.click(await profileButton())
    await user.click(screen.getByRole('menuitem', { name: en.shell.settings }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/settings')
    })
    expect(await screen.findByRole('heading', { level: 1, name: en.settings.title })).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('"sign out" in the profile menu signs out, and the app lands on login', async () => {
    const user = userEvent.setup()
    const { auth, router } = open('/today')

    await user.click(await profileButton())
    await user.click(screen.getByRole('menuitem', { name: en.shell.signOut }))
    // After the push subscription of this device is dropped (S16), so not in the same tick.
    await waitFor(() => {
      expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
    })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login')
    })
  })

  it('the profile menu works from the keyboard: Enter opens, the arrows move, Escape closes and returns the focus', async () => {
    const user = userEvent.setup()
    open('/today')

    const button = await profileButton()
    button.focus()
    await user.keyboard('{Enter}')
    const items = screen.getAllByRole('menuitem')
    expect(items[0]).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(items[1]).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    // React Aria restores the focus on the next frame.
    await waitFor(() => {
      expect(button).toHaveFocus()
    })
  })

  // S58 O9 (Eyal, option א): the onboarding has no top bar; its steps start with "Back" and the bar.
  it('during the onboarding there is no top bar and no logo; the calendar keeps its banner', async () => {
    const auth = createFakeAuth(fakeSession())
    const api = createFakeApi()
      .on('GET /me', meFixture({ onboarding_completed_at: null }))
      .on('GET /exams', [examFixture()])
      .on('GET /exams/e1/materials', [])
      .on('GET /progress', makeProgress()).api
    renderRoute('/onboarding/exams', { auth, api })
    // The step's own h1, not the gate's while GET /me loads (S29 Task 3).
    expect(await screen.findByRole('heading', { level: 1, name: en.onboardingExams.title })).toBeInTheDocument()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    expect(screen.queryByText(en.appName)).not.toBeInTheDocument()
    expect(document.querySelector('header')).toBeNull()
  })

  it('the calendar has the banner with the logo', async () => {
    open('/calendar')
    expect(within(await screen.findByRole('banner')).getByText(en.appName)).toBeInTheDocument()
  })

  it('during the onboarding there is no navigation, no progress chip and no profile menu', async () => {
    const auth = createFakeAuth(fakeSession())
    const api = createFakeApi()
      .on('GET /me', meFixture({ onboarding_completed_at: null }))
      .on('GET /exams', [examFixture()])
      .on('GET /exams/e1/materials', [])
      .on('GET /progress', makeProgress()).api
    const { router } = renderRoute('/onboarding/exams', { auth, api })

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/onboarding/exams')
    // The onboarding has a navigation of its own, the steps: the shell's is the one that is gone.
    expect(screen.queryByRole('navigation', { name: en.shell.mainNav })).not.toBeInTheDocument()
    // No link but the skip link: neither a destination nor the progress chip.
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([en.shell.skipToContent])
    expect(screen.queryByRole('button', { name: en.shell.profile })).not.toBeInTheDocument()
    // The skip link is part of every screen.
    expect(screen.getByRole('link', { name: en.shell.skipToContent })).toBeInTheDocument()
  })
})

describe('Archi’s anchor (S40)', () => {
  const anchorName = { name: en.companion.anchor }

  function onboardingApi() {
    return createFakeApi()
      .on('GET /me', meFixture({ onboarding_completed_at: null }))
      .on('GET /exams', [examFixture()])
      .on('GET /exams/e1/materials', [])
      .on('GET /progress', makeProgress()).api
  }

  // S62 Task 8: one token says how much room a scrolling area keeps under its end, so the last row scrolls clear of him.
  it('the main of a screen keeps the anchor’s room under its end, from the token', async () => {
    open('/settings')
    await screen.findByRole('button', anchorName)

    const main = screen.getByRole('main')
    expect(main).toHaveClass('pb-[calc(var(--spacing-anchor-clear)+env(safe-area-inset-bottom))]', 'lg:pb-anchor-clear-lg')
    expect(main).not.toHaveClass('lg:pb-12')
  })

  it.each(['/exams', '/calendar', '/progress', '/settings'])('%s has the one anchor, in the banner, and it opens a dialog', async (path) => {
    open(path)

    const anchor = await screen.findByRole('button', anchorName)
    expect(screen.getAllByRole('button', anchorName)).toHaveLength(1)
    expect(screen.getByRole('banner')).toContainElement(anchor)
    expect(anchor).toHaveAttribute('aria-haspopup', 'dialog')
    // Not inside the part of the bar that the calendar folds away on a phone.
    expect(anchor.closest('[class*="max-lg:hidden"]')).toBeNull()
    // He adds no heading and no landmark: the screen keeps its one h1.
    expect(await screen.findAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('the onboarding has no anchor', async () => {
    renderRoute('/onboarding/exams', { auth: createFakeAuth(fakeSession()), api: onboardingApi() })

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('button', anchorName)).not.toBeInTheDocument()
    expect(document.querySelector('[data-archi-anchor]')).toBeNull()
  })

  it('the bare focus screen has no anchor', async () => {
    open(focusPath('block-1'))
    await shellMounted()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('button', anchorName)).not.toBeInTheDocument()
    expect(document.querySelector('[data-archi-anchor]')).toBeNull()
  })

  it('Tab goes from the profile button to him and then into main; Enter opens his sheet; Escape closes it and the focus is back on him', async () => {
    const user = userEvent.setup()
    open('/settings')
    await screen.findByRole('heading', { level: 1, name: en.settings.title })

    ;(await profileButton()).focus()
    await user.tab()
    const anchor = screen.getByRole('button', anchorName)
    expect(anchor).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(await screen.findByRole('dialog', { name: en.companion.home.title })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    // React Aria restores the focus on the next frame.
    await waitFor(() => {
      expect(anchor).toHaveFocus()
    })

    await user.tab()
    expect(screen.getByRole('main')).toContainElement(document.activeElement as HTMLElement)
  })

  it('on a screen that has him, the toasts stand above him', async () => {
    open('/exams')
    await screen.findByRole('button', anchorName)
    await shellMounted()
    act(() => {
      toasts.api?.show({ text: 'Saved' })
    })

    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))]', 'lg:bottom-4')
    expect(region).not.toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+6rem)]')
  })

  // S58 Task 13 (C10): an empty state that draws him hides the anchor, so nothing to stand above.
  it('on an empty screen that draws him, with no anchor, the toasts stay where they were', async () => {
    const api = createFakeApi().on('GET /me', meFixture({ onboarding_completed_at: COMPLETED_AT })).on('GET /exams', []).api
    renderRoute('/exams', { auth: createFakeAuth(fakeSession()), api })
    await screen.findByText(en.exam.list.empty)
    await shellMounted()
    expect(screen.queryByRole('button', anchorName)).not.toBeInTheDocument()
    act(() => {
      toasts.api?.show({ text: 'Saved' })
    })

    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+6rem)]', 'lg:bottom-4')
    expect(region).not.toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))]')
  })

  // S29: the screen that deletes the account has no anchor (companion/screenOf.ts), so nothing to stand above.
  it('on the screen that deletes the account, without him, the toasts stay where they were', async () => {
    open('/settings/delete-account')
    await screen.findByRole('heading', { level: 1, name: en.settings.deleteAccount.title })
    await shellMounted()
    expect(screen.queryByRole('button', anchorName)).not.toBeInTheDocument()
    act(() => {
      toasts.api?.show({ text: 'Saved' })
    })

    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+6rem)]', 'lg:bottom-4')
    expect(region).not.toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))]')
  })

  it('in the onboarding, without him, the toasts stay where they were', async () => {
    renderRoute('/onboarding/exams', { auth: createFakeAuth(fakeSession()), api: onboardingApi() })
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    await shellMounted()
    expect(screen.queryByRole('button', anchorName)).not.toBeInTheDocument()
    act(() => {
      toasts.api?.show({ text: 'Saved' })
    })

    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+6rem)]', 'lg:bottom-4')
    expect(region).not.toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))]')
  })

  it('on the bare focus screen, without him, the toasts stay where they were', async () => {
    open(focusPath('block-1'))
    await shellMounted()
    act(() => {
      toasts.api?.show({ text: 'Saved' })
    })

    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveClass('bottom-[calc(env(safe-area-inset-bottom)+6rem)]', 'lg:bottom-4')
  })
})

describe('without a network (S38)', () => {
  afterEach(() => {
    onlineManager.setOnline(true)
  })

  function goOffline() {
    act(() => {
      onlineManager.setOnline(false)
    })
  }

  // The place the shell keeps above every screen, for its own notices (the install hint, and this one).
  function shellNotices() {
    return screen.getByRole('main').firstElementChild
  }

  it('an ordinary screen has the offline notice in main, before the screen itself', async () => {
    const auth = createFakeAuth(fakeSession())
    const api = createFakeApi().on('GET /me', meFixture({ onboarding_completed_at: COMPLETED_AT })).api
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    renderRoute('/exams', { auth, api, queryClient })
    const heading = await screen.findByRole('heading', { level: 1, name: en.exam.list.title })
    expect(document.querySelector('[data-offline-notice]')).toBeNull()
    // The calendar was read a moment ago; the exams screen itself never asks for it.
    queryClient.setQueryData(todayKey('user-a'), makeToday())

    goOffline()

    const notice = document.querySelector('[data-offline-notice]')
    expect(notice).toHaveTextContent(/^You’re offline\. I’m showing your calendar as of \d{2}:\d{2}\. You can act again once the connection is back\.$/)
    expect(shellNotices()).toContainElement(notice as HTMLElement)
    expect(screen.getByRole('main')).toContainElement(notice as HTMLElement)
    expect((notice as HTMLElement).compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // One notice, and the bar and the navigation are still there: reading goes on.
    expect(document.querySelectorAll('[data-offline-notice]')).toHaveLength(1)
    expect(screen.getByRole('navigation', { name: en.shell.mainNav })).toBeInTheDocument()

    act(() => {
      onlineManager.setOnline(true)
    })
    expect(document.querySelector('[data-offline-notice]')).toBeNull()
  })

  it('with nothing of the calendar saved, the notice gives no time', async () => {
    open('/settings')
    await screen.findByRole('heading', { level: 1, name: en.settings.title })

    goOffline()

    expect(shellNotices()?.querySelector('[data-offline-notice]')).toHaveTextContent(en.offline.noticeNoTime)
  })

  it('on the calendar, which fills the frame, the shell shows no notice of its own; on the next ordinary screen it does', async () => {
    const { router } = open('/calendar')
    await screen.findByRole('heading', { level: 1, name: en.board.today })
    // Full bleed: main has no page width.
    expect(screen.getByRole('main')).not.toHaveClass('max-w-3xl')

    goOffline()

    // The calendar places the notice itself, under its own header (Task 5).
    expect(shellNotices()).toBeEmptyDOMElement()

    await act(async () => {
      await router.navigate('/settings')
    })
    await screen.findByRole('heading', { level: 1, name: en.settings.title })
    expect(shellNotices()?.querySelector('[data-offline-notice]')).toBeInTheDocument()
  })

  it('the bare focus screen has no notice', async () => {
    open(focusPath('block-1'))
    await waitFor(() => {
      expect(screen.getByRole('main')).toBeInTheDocument()
    })
    // Bare: no bar and no navigation.
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()

    goOffline()

    expect(document.querySelector('[data-offline-notice]')).toBeNull()
  })

  it.each([
    ['an ordinary screen', '/exams'],
    ['the calendar', '/calendar'],
    ['the bare focus screen', focusPath('block-1')],
  ])('%s has the one announcer, which says it when the network goes', async (_, path) => {
    open(path)
    await waitFor(() => {
      expect(screen.getByRole('main')).toBeInTheDocument()
    })
    expect(screen.queryByText(en.offline.announce)).not.toBeInTheDocument()

    goOffline()

    const announcer = await screen.findByText(en.offline.announce)
    expect(announcer).toHaveAttribute('role', 'status')
    expect(announcer).toHaveClass('sr-only')
    // Outside main: it belongs to the frame, and a change of screen does not replace it.
    expect(screen.getByRole('main')).not.toContainElement(announcer)
  })
})

describe('focus after a navigation', () => {
  it('a navigation link moves the focus to the h1 of the new screen', async () => {
    const user = userEvent.setup()
    open('/calendar')

    const nav = within(await screen.findByRole('navigation', { name: en.shell.mainNav }))
    await user.click(nav.getByRole('link', { name: en.shell.exams }))
    const heading = await screen.findByRole('heading', { level: 1, name: en.exam.list.title })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    // Focusable from code, not a Tab stop.
    expect(heading).toHaveAttribute('tabindex', '-1')
  })

  it('"settings" in the profile menu leaves the focus on the h1 of settings, not on the profile button', async () => {
    const user = userEvent.setup()
    open('/today')

    await user.click(await profileButton())
    await user.click(screen.getByRole('menuitem', { name: en.shell.settings }))
    const heading = await screen.findByRole('heading', { level: 1, name: en.settings.title })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
    // Still there after the frame in which React Aria would give the focus back to the trigger.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(heading).toHaveFocus()
  })

  it('the first screen and the redirect from / do not take the focus', async () => {
    const { router } = open('/')

    // Below lg (jsdom has no matchMedia) the h1 is the calendar's phone header: the day's name.
    const heading = await screen.findByRole('heading', { level: 1, name: en.board.today })
    expect(router.state.location.pathname).toBe('/calendar')
    expect(heading).not.toHaveFocus()
    expect(screen.getByRole('main')).not.toHaveFocus()
    expect(document.body).toHaveFocus()
  })

  it('a plain replace does not take the focus; a replace that asks for the title does', async () => {
    const { router } = open('/calendar')
    await screen.findByRole('heading', { level: 1, name: en.board.today })
    await router.navigate('/settings', { replace: true })
    const settings = await screen.findByRole('heading', { level: 1, name: en.settings.title })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(settings).not.toHaveFocus()
    // Leaving a screen that is gone (S45b: a deleted exam), where the pressed button left with it.
    await router.navigate('/exams', { replace: true, state: { focusTitle: true } })
    const heading = await screen.findByRole('heading', { level: 1, name: en.exam.list.title })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
  })

  // Bug 19 (S29): Archi opens the calendar for a card, and the sheet it asked for opens there and
  // takes the focus; the focus waits on his anchor meanwhile, so closing that sheet brings it home.
  it('a navigation that asks to keep the focus leaves it where it is', async () => {
    const { router } = open('/settings')
    await screen.findByRole('heading', { level: 1, name: en.settings.title })
    // A control of the shell, there on both screens (the empty exams screen draws Archi in its
    // content, with no anchor).
    const button = await profileButton()
    act(() => {
      button.focus()
    })
    await router.navigate('/exams', { state: { keepFocus: true } })
    const heading = await screen.findByRole('heading', { level: 1, name: en.exam.list.title })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(heading).not.toHaveFocus()
    expect(button).toHaveFocus()
  })

  // The history entry keeps its state: Back to a screen Archi once opened is the user's own move,
  // and no sheet waits there to take the focus.
  it('Back to an entry that once asked to keep the focus still moves it to the title', async () => {
    const { router } = open('/settings')
    await screen.findByRole('heading', { level: 1, name: en.settings.title })
    await router.navigate('/exams', { state: { keepFocus: true } })
    await screen.findByRole('heading', { level: 1, name: en.exam.list.title })
    await router.navigate('/settings')
    await screen.findByRole('heading', { level: 1, name: en.settings.title })
    await router.navigate(-1)
    const heading = await screen.findByRole('heading', { level: 1, name: en.exam.list.title })
    expect(router.state.location.state).toEqual({ keepFocus: true })
    await waitFor(() => {
      expect(heading).toHaveFocus()
    })
  })

  it('a change of the search params alone does not move the focus', async () => {
    const { router } = open('/calendar?view=week')

    const heading = await screen.findByRole('heading', { level: 1, name: en.board.today })
    await router.navigate('/calendar?view=week&from=2026-11-22')
    await waitFor(() => {
      expect(router.state.location.search).toBe('?view=week&from=2026-11-22')
    })
    expect(heading).not.toHaveFocus()
    expect(document.body).toHaveFocus()
  })
})

describe('the letter on the profile button', () => {
  it('is the first letter of the Google name', async () => {
    open('/today', sessionOf({ fullName: 'אייל עטאר', email: 'eyal@example.com' }))

    const button = await profileButton()
    expect(button).toHaveTextContent(/^א$/)
    expect(button.querySelector('svg')).not.toBeInTheDocument()
    expect(button).toHaveAccessibleName(en.shell.profile)
  })

  it('without a name it is the first letter of the email, in upper case', async () => {
    open('/today', sessionOf({ email: 'dana@example.com' }))

    expect(await profileButton()).toHaveTextContent(/^D$/)
  })

  it('a name that starts with an emoji and no email: an icon, no letter', async () => {
    open('/today', sessionOf({ fullName: `${FACE} x` }))

    const button = await profileButton()
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('no name and no email: an icon, no letter', async () => {
    open('/today', sessionOf({}))

    const button = await profileButton()
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).toBeInTheDocument()
  })

  // The name first; a name without a first letter falls back to the email; user_metadata is
  // whatever the provider sent.
  it.each([
    { fullName: '  dana', email: undefined, letter: 'D' },
    { fullName: '', email: 'dana@example.com', letter: 'D' },
    { fullName: `${FACE} x`, email: 'dana@example.com', letter: 'D' },
    { fullName: 'אייל', email: 'x@example.com', letter: 'א' },
  ])('name "$fullName" and email "$email" give the letter $letter', async ({ fullName, email, letter }) => {
    open('/today', sessionOf({ fullName, email }))

    expect(await profileButton()).toHaveTextContent(new RegExp(`^${letter}$`))
  })

  it.each([
    { fullName: '   ', email: undefined },
    { fullName: `${FAMILY} family`, email: '' },
    { fullName: undefined, email: '7up@example.com' },
    { fullName: 42, email: undefined },
    { fullName: null, email: undefined },
  ])('name "$fullName" and email "$email" give an icon and do not throw', async ({ fullName, email }) => {
    const session = sessionOf({ email })
    session.user.user_metadata = { full_name: fullName }
    open('/today', session)

    const button = await profileButton()
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).toBeInTheDocument()
  })
})
