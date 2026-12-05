import { Navigate, type RouteObject } from 'react-router'
import { AUTH_CALLBACK_PATH } from '../auth/AuthContext'
import { RequireAuth } from '../auth/RequireAuth'
import { ExamPage } from '../exam/ExamPage'
import { ExamsPage } from '../exam/ExamsPage'
import { ProgressPage } from '../progress/ProgressPage'
import { CalendarPage } from '../calendar/CalendarPage'
import { CALENDAR_PATH } from '../calendar/calendarState'
// The old calendar keeps the plain names until Task 15 takes it out.
import { CalendarPage as DailyCalendarPage } from '../daily/CalendarPage'
import { DailyFrame } from '../daily/DailyFrame'
// The old focus screen keeps the plain names until Task 15 takes it out.
import { FocusPage as DailyFocusPage } from '../daily/FocusPage'
import { NextPage } from '../daily/NextPage'
import { CALENDAR_PATH as DAILY_CALENDAR_PATH, FOCUS_PATH as DAILY_FOCUS_PATH, NEXT_PATH } from '../daily/paths'
import { AuthCallbackPage } from '../pages/AuthCallbackPage'
import { LegalPage } from '../pages/LegalPage'
import { LoginPage } from '../pages/LoginPage'
import { LangRoot } from '../i18n/LangParam'
import { onboardingRoutes } from '../onboarding/routes'
import { NotFoundPage } from '../pages/NotFoundPage'
import { DeleteAccountPage } from '../settings/DeleteAccountPage'
import { GoodbyePage } from '../settings/GoodbyePage'
import { FocusPage } from '../session/FocusPage'
import { FOCUS_PATH } from '../session/focusSession'
import { SettingsPage } from '../settings/SettingsPage'
import { RouteCrash } from './AppErrorBoundary'
import { AppShell } from './AppShell'
import { TodayRedirect, WeekRedirect } from './legacyRedirects'
import { DoneSender } from './DoneSender'
import { OnboardingGate } from './OnboardingGate'

// The first two destinations, kept as redirects to the calendar (legacyRedirects.tsx).
export const TODAY_PATH = '/today'
export const WEEK_PATH = '/week'
export const EXAMS_PATH = '/exams'
export const SETTINGS_PATH = '/settings'
export const PROGRESS_PATH = '/progress'
export const DELETE_ACCOUNT_PATH = '/settings/delete-account'
// Outside RequireAuth: the page a deleted account lands on, signed out.
export const GOODBYE_PATH = '/goodbye'

// Only in the dev build: Vite replaces import.meta.env.DEV with false in a production build, so the
// branch, the import() and the page's chunk are all dropped. Outside RequireAuth, so the page opens
// without signing in and without data.
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/components',
        lazy: async () => ({ Component: (await import('../dev/ComponentsPage')).ComponentsPage }),
        // Nothing to show while the page's chunk loads; without it the router warns on a first load.
        HydrateFallback: () => null,
      },
    ]
  : []

// The gallery of the WhatsNext kit (W03): in the dev build, and in the build of the screenshot machine,
// which defines VITE_GALLERY (shots/vite.config.ts). The product build has neither, so Vite replaces
// the condition with false and the route and the page's chunk are dropped, like /dev/components.
export const GALLERY_PATH = '/dev/gallery'
const galleryRoutes: RouteObject[] =
  import.meta.env.DEV || import.meta.env.VITE_GALLERY === '1'
    ? [
        {
          path: GALLERY_PATH,
          lazy: async () => ({ Component: (await import('../dev/GalleryPage')).GalleryPage }),
          HydrateFallback: () => null,
        },
      ]
    : []

// main.tsx passes these to createBrowserRouter, and the tests to createMemoryRouter.
export const routes: RouteObject[] = [
  // A pathless root route, only for its ErrorBoundary: an error thrown inside any screen shows the
  // crash screen (S16) instead of the router's English one.
  {
    ErrorBoundary: RouteCrash,
    // ?lang=he|en on any address (W04 Task 14): the root is a layout route, the children are as they were.
    Component: LangRoot,
    children: [
      { path: '/login', Component: LoginPage },
      // S34: linked from the login screen, so outside RequireAuth.
      { path: '/terms', element: <LegalPage kind="terms" /> },
      { path: '/privacy', element: <LegalPage kind="privacy" /> },
      { path: AUTH_CALLBACK_PATH, Component: AuthCallbackPage },
      { path: GOODBYE_PATH, Component: GoodbyePage },
      // Every child of this layout route needs a signed-in user, and renders inside the app shell.
      // OnboardingGate sends a user without a plan to the onboarding, and one with a plan away from it.
      {
        Component: RequireAuth,
        children: [
          {
            Component: AppShell,
            children: [
              {
                // W04 Task 9b: the offline Done sender, once above the old and the new frames.
                Component: DoneSender,
                children: [
                {
                  Component: OnboardingGate,
                  children: [
                    { index: true, element: <Navigate to={CALENDAR_PATH} replace /> },
                    { path: CALENDAR_PATH, Component: CalendarPage },
                    // S42: the focus screen of one block, in the bare frame.
                    { path: `${FOCUS_PATH}/:blockId`, Component: FocusPage },
                    // Inside the gate: a user without a plan goes from /today straight to the onboarding.
                    { path: TODAY_PATH, Component: TodayRedirect },
                    { path: WEEK_PATH, Component: WeekRedirect },
                    { path: EXAMS_PATH, Component: ExamsPage },
                    { path: `${EXAMS_PATH}/:examId`, Component: ExamPage },
                    { path: PROGRESS_PATH, Component: ProgressPage },
                    { path: SETTINGS_PATH, Component: SettingsPage },
                    { path: DELETE_ACCOUNT_PATH, Component: DeleteAccountPage },
                    ...onboardingRoutes,
                    // W04: the new daily screens, at temporary addresses beside the old ones until Task 15
                    // swaps them in. Their frame has no bar; AppShell goes bare for them.
                    {
                      Component: DailyFrame,
                      children: [
                        { path: NEXT_PATH, Component: NextPage },
                        { path: `${DAILY_FOCUS_PATH}/:blockId`, Component: DailyFocusPage },
                        { path: DAILY_CALENDAR_PATH, Component: DailyCalendarPage },
                      ],
                    },
                  ],
                },
                ],
              },
            ],
          },
        ],
      },
      ...devRoutes,
      ...galleryRoutes,
      { path: '*', Component: NotFoundPage },
    ],
  },
]
