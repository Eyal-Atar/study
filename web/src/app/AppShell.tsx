import { CalendarDays, FileText, SproutIcon, type IconType } from '../ui/icons'
import { useRef, useState, type MouseEvent } from 'react'
import { NavLink, Outlet, useLocation, useMatch } from 'react-router'
import { useCelebrationInbox } from '../celebrate/inbox'
import { ArchiCompanion } from '../companion/ArchiCompanion'
import { NEXT_PATH } from '../daily/paths'
import { hasAnchor } from '../companion/screenOf'
import { useArchiShownInContent } from '../companion/contentArchi'
import { useBloomListener } from '../garden/bloomPlay'
import { en } from '../i18n/en'
import { LegacyEnglish } from '../i18n/LegacyEnglish'
import { InstallHint } from '../notifications/InstallHint'
import { PushSync } from '../notifications/PushSync'
import { OfflineAnnouncer } from '../offline/OfflineAnnouncer'
import { OfflineNotice } from '../offline/OfflineNotice'
import { ReplanOfferProvider } from '../plan/ReplanOffer'
import { FOCUS_PATH } from '../session/focusSession'
import { cx, FOCUS_RING_NATIVE, ICON_STROKE } from '../ui/styles'
import { ToastRegion } from '../ui/toast'
import { Logo } from './Logo'
import { ProfileMenu } from './ProfileMenu'
import { ProgressChip } from './ProgressChip'
import { PLAIN_FRAME, ShellFrameRequest, type ShellFrame } from './shellFrame'
import { ShellToolbarSlot } from './ShellToolbar'
import { TimezoneSync } from './TimezoneSync'
import { useRouteFocus } from './useRouteFocus'

// The three destinations of the redesign (S31): the calendar, the exams and the progress. Settings
// and sign out are not destinations: they live in the profile menu. The paths are literals because
// routes.tsx imports this file. The calendar is current also on ?view=day and ?date=: NavLink
// compares the pathname only. The progress is Archi's sprout, the leaf of the mockup's bottom bar
// (decision 29).
const DESTINATIONS: readonly { to: string; label: string; icon: IconType }[] = [
  { to: '/calendar', label: en.shell.calendar, icon: CalendarDays },
  { to: '/exams', label: en.shell.exams, icon: FileText },
  { to: '/progress', label: en.shell.progress, icon: SproutIcon },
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
// The top bar spans the screen (the prototype's .topbar): the logo, the navigation (from lg), the
// place of ShellToolbar (from lg, empty until S32 fills it), the progress chip and the profile menu.
// Below lg it is a thin header of the logo, the chip and the profile (the prototype's .ph-top), and
// the navigation is the bar at the bottom. The break is lg and not md: the redesign's computer
// layout starts at 1024px (S31 decision 9).
// ReplanOfferProvider: any screen can offer a replan (useReplanOffer); TimezoneSync keeps the
// profile's timezone in step with the browser (spec 7.3); PushSync sends this browser's push
// subscription again (S16), and InstallHint explains, once, how iOS gets reminders.
// Without a network (S38) the shell says so above every ordinary screen (OfflineNotice), and tells a
// screen reader once (OfflineAnnouncer).
// Archi stands in the corner of every screen that has the bar (S40, ArchiCompanion): one press opens
// his sheet.
export function AppShell() {
  const { pathname } = useLocation()
  const onboarding = pathname.startsWith('/onboarding')
  const main = useRef<HTMLElement>(null)
  // The place for ShellToolbar: a state and not a ref, so the screens render again once it exists.
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null)
  // What the screen asked of the frame (useShellFrame): only the calendar asks (S32).
  const [frame, setFrame] = useState<ShellFrame>(PLAIN_FRAME)
  // The focus route is bare from its first render, before the screen's effect asks: otherwise a direct
  // load draws the bar for a moment, and mounts InstallHint, which marks itself seen on mount and
  // would never show again.
  const focusRoute = useMatch(`${FOCUS_PATH}/:blockId`) !== null
  // W04, until Task 15 takes the new daily screens out of this shell: they bring their own frame
  // (daily/DailyFrame), so under their temporary address the shell is bare from the first render too.
  const dailyRoute = pathname === NEXT_PATH || pathname.startsWith(`${NEXT_PATH}/`)
  const bare = frame.bare || focusRoute || dailyRoute
  const archiInContent = useArchiShownInContent()
  useRouteFocus(main)
  // Every Done of the session waits here for the calendar's celebration (S33), on every screen.
  useCelebrationInbox()
  // The bloom of a closed exam plays once, where it happened (S33, Task 10).
  useBloomListener()

  // The link is a real anchor to #main, so it reads and behaves as a link. The move itself is done
  // here: following the href would add a history entry for the router to handle, and a browser
  // that scrolls to the target does not always move the focus with it.
  function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    main.current?.focus()
  }

  return (
    // The old screens that stay are English and LTR (W04); the new daily screens, which this shell
    // also holds until Task 15, follow the user's language.
    <LegacyEnglish active={!dailyRoute}>
      <ReplanOfferProvider>
      <TimezoneSync />
      <PushSync />
      <ShellFrameRequest value={setFrame}>
        <ShellToolbarSlot element={toolbar}>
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
            {/* A bare screen (S42, the focus screen) stands alone: no bar and no navigation. Nor
                has the onboarding a top bar (S58 O9, Eyal): there is no board yet, nowhere to go,
                and each step starts with its own row of "Back" and the steps. */}
            {/* pt: the notch of a phone in landscape and of an installed app; the height is below it. */}
            {/* The calendar draws its own header below lg (S32 decision 2), so the phone shows one:
                there the bar folds to nothing, and only the navigation, fixed at the bottom, stays. */}
            {bare || onboarding ? null : (
              <header
                className={cx(
                  'border-b border-line bg-surface pt-[env(safe-area-inset-top)]',
                  frame.ownPhoneHeader && 'max-lg:border-b-0 max-lg:pt-0',
                )}
              >
                {/* A least height and flex-wrap, not a fixed row (S29, bug 14): with large text the logo
                    and the group of the chip no longer fit one line, so the group drops under the logo
                    and the bar grows, instead of the page growing wider than the window. At the usual
                    size everything fits one line of exactly this height. The gap is between columns
                    only: the wrapped lines are rows of 44px targets and need no air between them. */}
                <div
                  className={cx(
                    'flex min-h-14 flex-wrap items-center gap-x-3 px-page lg:min-h-topbar lg:gap-x-3.5 lg:px-gutter',
                    frame.ownPhoneHeader && 'max-lg:h-0 max-lg:min-h-0',
                  )}
                >
                  <div className={cx('contents', frame.ownPhoneHeader && 'max-lg:hidden')}>
                    <Logo />
                  </div>
                  {/* Before <main> in the DOM at both widths, so the Tab order is the same on a
                      phone and on a computer. */}
                  <nav aria-label={en.shell.mainNav} className={NAV}>
                    {DESTINATIONS.map(({ to, label, icon: Icon }) => (
                      <NavLink key={to} to={to} className={destinationClass}>
                        {/* In the bar only: the tabs of the top bar are words, as in the prototype. */}
                        <Icon aria-hidden="true" strokeWidth={ICON_STROKE} className="size-[22px] shrink-0 lg:hidden" />
                        <span className="max-w-full truncate">{label}</span>
                      </NavLink>
                    ))}
                  </nav>
                  {/* The place of ShellToolbar. flex-1 pushes the chip and the profile to the end;
                      min-w-0 lets a long control shrink instead of pushing them off the bar. */}
                  <div ref={setToolbar} className="hidden min-w-0 flex-1 items-center justify-end gap-2 lg:flex" />
                  {/* min-w-0 and not shrink-0: a group that refuses to shrink is what widened the page. */}
                  <div className={cx('ms-auto flex min-w-0 items-center gap-2', frame.ownPhoneHeader && 'max-lg:hidden')}>
                    <ProgressChip />
                    <ProfileMenu />
                  </div>
                  {/* Archi's anchor (S40): fixed to the corner of the screen, but here in the DOM,
                      so it belongs to the banner and the Tab order is the profile, then him, then
                      <main>. Outside the div above: the calendar folds that one away on a phone,
                      and he stays. No anchor in the onboarding or on a bare screen. */}
                  <ArchiCompanion />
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
                'w-full outline-none',
                // A bare screen brings its own padding, and has no bar at the bottom to clear. Everywhere else the
                // end of the screen keeps the room of Archi's anchor (S62 Task 8, --spacing-anchor-clear and its lg
                // twin in index.css), so the last row scrolls clear of him; that also clears the action bar of
                // the onboarding (68px and the safe area).
                !bare && 'pb-[calc(var(--spacing-anchor-clear)+env(safe-area-inset-bottom))]',
                // The calendar uses the whole width, and from lg the whole height under the top bar.
                !bare && (frame.fullBleed ? 'lg:pb-0' : 'mx-auto max-w-3xl px-page py-section lg:pb-anchor-clear-lg'),
                // The onboarding has no top bar (S58 O9) to keep its first row clear of the notch of
                // an installed app, so its <main> does, above the section's own space.
                onboarding && 'pt-[calc(var(--spacing-section)+env(safe-area-inset-top))]',
              )}
            >
              {onboarding || bare ? null : (
                // A full-bleed screen has no gutter of <main>: the hint brings its own (and the
                // wrapper takes no room when the hint is not shown). One place in the tree for both,
                // so the hint does not mount again (and count as seen) when the frame changes.
                <div className={frame.fullBleed ? 'px-page pt-3 empty:hidden' : undefined}>
                  {/* S38: above an ordinary screen. A full-bleed screen (the calendar) places the
                      notice itself, under its own header. The slot is kept either way, so the hint
                      after it stays the same child. */}
                  {frame.fullBleed ? null : <OfflineNotice className="mb-4" />}
                  <InstallHint />
                </div>
              )}
              <Outlet />
            </main>
            {/* Lifted above Archi's anchor on the screens that have it (S40), and not while a screen
                draws him in its content and the anchor stays away (S58), nor on a screen of the shell
                that has no anchor (S29: deleting the account, hasAnchor). */}
            <ToastRegion lifted={!onboarding && !bare && !archiInContent && hasAnchor(pathname)} />
            {/* S38: one live region for the life of the shell, on every screen, the bare one too. */}
            <OfflineAnnouncer />
          </div>
        </ShellToolbarSlot>
      </ShellFrameRequest>
      </ReplanOfferProvider>
    </LegacyEnglish>
  )
}
