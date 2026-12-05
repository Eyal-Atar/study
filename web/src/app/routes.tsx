import type { RouteObject } from 'react-router'
import { AUTH_CALLBACK_PATH } from '../auth/AuthContext'
import { RequireAuth } from '../auth/RequireAuth'
import { ExamPage } from '../exam/ExamPage'
import { ExamsPage } from '../exam/ExamsPage'
import { CalendarPage } from '../daily/CalendarPage'
import { FocusPage } from '../daily/FocusPage'
import { NextPage } from '../daily/NextPage'
import { CALENDAR_PATH, FOCUS_PATH, NEXT_PATH } from '../daily/paths'
import { AuthCallbackPage } from '../pages/AuthCallbackPage'
import { LegalPage } from '../pages/LegalPage'
import { LoginPage } from '../pages/LoginPage'
import { LangRoot } from '../i18n/LangParam'
import { onboardingRoutes } from '../onboarding/routes'
import { NotFoundPage } from '../pages/NotFoundPage'
import { DeleteAccountPage } from '../settings/DeleteAccountPage'
import { GoodbyePage } from '../settings/GoodbyePage'
import { SettingsPage } from '../settings/SettingsPage'
import { RouteCrash } from './AppErrorBoundary'
import { AppShell } from './AppShell'
import { DailyLayout } from './DailyLayout'
import { ProgressRedirect, TodayRedirect, WeekRedirect } from './legacyRedirects'
import { DoneSender } from './DoneSender'
import { OnboardingGate } from './OnboardingGate'
import { RouteFocusScope } from './RouteFocusScope'

// Old addresses, kept as redirects to the daily screens (legacyRedirects.tsx).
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
      // Every child of this layout route needs a signed-in user (W04 Task 15):
      //   DoneSender: the sender of the Done presses kept offline, once, above both frames, so a press
      //     made without a network reaches the server whichever frame is showing. It must stay the parent
      //     of both frames.
      //   OnboardingGate: reads GET /me (LocaleSync needs it under every signed-in route), sends a user
      //     without a plan to the onboarding, and one with a plan away from it.
      //   RouteFocusScope: remembers the pathname the focus was last moved for, above both frames, so a
      //     move from one frame to the other still takes the focus to the title of the new screen.
      //   DailyLayout: the new daily screens, in their own frame, in the user's language.
      //   AppShell: the old screens that stay until W05, in the old shell, English and LTR.
      {
        Component: RequireAuth,
        children: [
          {
            Component: DoneSender,
            children: [
              {
                Component: OnboardingGate,
                children: [
                  {
                    Component: RouteFocusScope,
                    children: [
                      {
                        Component: DailyLayout,
                        children: [
                          { path: NEXT_PATH, Component: NextPage },
                          { path: `${FOCUS_PATH}/:blockId`, Component: FocusPage },
                          { path: CALENDAR_PATH, Component: CalendarPage },
                        ],
                      },
                      {
                        Component: AppShell,
                        children: [
                          { path: EXAMS_PATH, Component: ExamsPage },
                          { path: `${EXAMS_PATH}/:examId`, Component: ExamPage },
                          { path: SETTINGS_PATH, Component: SettingsPage },
                          { path: DELETE_ACCOUNT_PATH, Component: DeleteAccountPage },
                          ...onboardingRoutes,
                        ],
                      },
                      // Inside the gate: a user without a plan goes from /today straight to the onboarding.
                      { path: TODAY_PATH, Component: TodayRedirect },
                      { path: WEEK_PATH, Component: WeekRedirect },
                      { path: PROGRESS_PATH, Component: ProgressRedirect },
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
