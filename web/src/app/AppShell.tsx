import { CalendarClock, FileText, type IconType } from '../ui/icons'
import { useRef, type MouseEvent } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { en } from '../i18n/en'
import { LegacyEnglish } from '../i18n/LegacyEnglish'
import { InstallHint } from '../notifications/InstallHint'
import { PushSync } from '../notifications/PushSync'
import { OfflineAnnouncer } from '../offline/OfflineAnnouncer'
import { OfflineNotice } from '../offline/OfflineNotice'
import { ReplanOfferProvider } from '../plan/ReplanOffer'
import { cx, FOCUS_RING_NATIVE, ICON_STROKE } from '../ui/styles'
import { ToastRegion } from '../ui/toast'
import { Logo } from './Logo'
import { ProfileMenu } from './ProfileMenu'
import { TimezoneSync } from './TimezoneSync'
import { useRouteFocus } from './useRouteFocus'

// Two destinations since W04 Task 15: the new main screen, which stands in its own frame outside this
// shell, and the exams. Settings and sign out are not destinations: they live in the profile menu. The
// paths are literals because routes.tsx imports this file. `end` on '/': NavLink matches by prefix, and
// every path starts with '/', so the main screen would be current on every screen of the shell.
const DESTINATIONS: readonly { to: string; label: string; icon: IconType; end?: boolean }[] = [
  { to: '/', label: en.shell.next, icon: CalendarClock, end: true },
  { to: '/exams', label: en.shell.exams, icon: FileText },
]

// One <nav> serves both widths, so a screen reader meets one navigation and the Tab order is the
// same (S31 decision 10). Below lg it is the bar fixed to the bottom of the screen, a little
// translucent, above the home indicator (the prototype's .ph-nav); from lg it sits in the top bar
// as tabs (the prototype's .tabs).
const NAV = cx(
  'fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-surface/97 backdrop-blur-sm px-safe pb-[env(safe-area-inset-bottom)]',
  'lg:static lg:z-auto lg:ms-4.5 lg:gap-1 lg:border-t-0 lg:bg-transparent lg:px-0 lg:pb-0',
)

// A destination. Below lg: a column, the icon over a caption, sharing the width of the bar, as tall
// as the bar. From lg: a tab, the label alone, with a soft fill when current. The current one also
// differs by weight, which is not a colour. The ring is inset (FOCUS_RING_NATIVE draws it 2px
// outside), because the bar touches the edges of the screen and an outer ring would be clipped.
function destinationClass({ isActive }: { isActive: boolean }) {
  return cx(
    'flex min-h-bottombar min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-caption',
    'lg:min-h-touch lg:flex-none lg:rounded-control lg:px-3.5 lg:text-body',
    'outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset',
    isActive ? 'font-semibold text-brand-strong lg:bg-brand-soft' : 'text-ink-muted hover:text-ink lg:font-medium lg:hover:bg-surface-muted',
  )
}

// The frame of every signed-in screen: the skip link, the top bar, the screen itself, and the
// toasts. Screens render inside <main>, which already has the page gutter and width.
// The top bar spans the screen (the prototype's .topbar): the logo, the navigation (from lg) and the
// profile menu. Below lg it is a thin header of the logo and the profile (the prototype's .ph-top),
// and the navigation is the bar at the bottom. W04 Task 16 took out the progress chip, Archi's anchor
// and the frame requests of the old calendar (full bleed, its own phone header, the bare focus screen). The break is lg and not md: the redesign's computer
// layout starts at 1024px (S31 decision 9).
// ReplanOfferProvider: any screen can offer a replan (useReplanOffer); TimezoneSync keeps the
// profile's timezone in step with the browser (spec 7.3); PushSync sends this browser's push
// subscription again (S16), and InstallHint explains, once, how iOS gets reminders.
// Without a network (S38) the shell says so above every ordinary screen (OfflineNotice), and tells a
// screen reader once (OfflineAnnouncer).
export function AppShell() {
  const { pathname } = useLocation()
  const onboarding = pathname.startsWith('/onboarding')
  const main = useRef<HTMLElement>(null)
  useRouteFocus(main)

  // The link is a real anchor to #main, so it reads and behaves as a link. The move itself is done
  // here: following the href would add a history entry for the router to handle, and a browser
  // that scrolls to the target does not always move the focus with it.
  function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    main.current?.focus()
  }

  return (
    // The old screens that stay (the exams, the settings, the onboarding) are English and LTR (W04). The
    // new daily screens are not in this shell (DailyLayout), and follow the user's language.
    <LegacyEnglish>
      <ReplanOfferProvider>
      <TimezoneSync />
      <PushSync />
      <div className="min-h-dvh">
        {/* The first Tab stop of every screen. Out of sight above the screen until it has the focus. */}
        <a
          href="#main"
          onClick={skipToContent}
          className={cx(
            'absolute start-gutter top-2 z-50 inline-flex min-h-touch -translate-y-[200%] items-center rounded-control border border-line bg-surface px-4 py-0 text-small font-semibold text-ink focus:translate-y-0',
            FOCUS_RING_NATIVE,
          )}
        >
          {en.shell.skipToContent}
        </a>
        {/* The onboarding has no top bar (S58 O9, Eyal): there is no board yet, nowhere to go,
            and each step starts with its own row of "Back" and the steps. */}
        {/* pt: the notch of a phone in landscape and of an installed app; the height is below it. */}
        {onboarding ? null : (
          <header className="border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
            {/* A least height and flex-wrap, not a fixed row (S29, bug 14): with large text the logo
                and the group of the profile no longer fit one line, so the group drops under the logo
                and the bar grows, instead of the page growing wider than the window. At the usual
                size everything fits one line of exactly this height. The gap is between columns
                only: the wrapped lines are rows of 44px targets and need no air between them. */}
            <div className="flex min-h-14 flex-wrap items-center gap-x-3 px-page lg:min-h-topbar lg:gap-x-3.5 lg:px-gutter">
              <Logo />
              {/* Before <main> in the DOM at both widths, so the Tab order is the same on a
                  phone and on a computer. */}
              <nav aria-label={en.shell.mainNav} className={NAV}>
                {DESTINATIONS.map(({ to, label, icon: Icon, end }) => (
                  <NavLink key={to} to={to} end={end} className={destinationClass}>
                    {/* In the bar only: the tabs of the top bar are words, as in the prototype. */}
                    <Icon aria-hidden="true" strokeWidth={ICON_STROKE} className="size-[22px] shrink-0 lg:hidden" />
                    <span className="max-w-full truncate">{label}</span>
                  </NavLink>
                ))}
              </nav>
              {/* ms-auto pushes the profile to the end. min-w-0 and not shrink-0: a group that
                  refuses to shrink is what widened the page. */}
              <div className="ms-auto flex min-w-0 items-center gap-2">
                <ProfileMenu />
              </div>
            </div>
          </header>
        )}
        {/* tabIndex -1: the target of the skip link, and of the focus after a navigation to a
            screen without an h1. Not a control, so no ring. Below lg the bottom padding clears
            the fixed bar (and the onboarding's own fixed bar of actions) and the home indicator. */}
        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className={cx(
            // no ring: the screen takes the focus after a navigation (tabIndex -1), it is not a control.
            'mx-auto w-full max-w-3xl px-page py-section outline-none',
            // Below lg the end of the screen clears the bottom bar and a section's space under it, which
            // also clears the action bar of the onboarding (68px and the safe area). Archi's anchor, whose
            // room this was until W04 Task 16, is gone. From lg there is no bar at the bottom.
            'pb-[calc(var(--spacing-bottombar)+var(--spacing-section)+env(safe-area-inset-bottom))] lg:pb-12',
            // The onboarding has no top bar (S58 O9) to keep its first row clear of the notch of
            // an installed app, so its <main> does, above the section's own space.
            onboarding && 'pt-[calc(var(--spacing-section)+env(safe-area-inset-top))]',
          )}
        >
          {onboarding ? null : (
            <div>
              {/* S38: above every screen of the shell. */}
              <OfflineNotice className="mb-4" />
              <InstallHint />
            </div>
          )}
          <Outlet />
        </main>
        <ToastRegion />
        {/* S38: one live region for the life of the shell, on every screen. */}
        <OfflineAnnouncer />
      </div>
      </ReplanOfferProvider>
    </LegacyEnglish>
  )
}
