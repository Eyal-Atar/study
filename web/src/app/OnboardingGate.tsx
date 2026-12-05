import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useMe, useUserId } from '../api/me'
import { NEXT_PATH } from '../daily/paths'
import { useT } from '../i18n/LocaleProvider'
import { rememberedJob } from '../onboarding/activeJob'
import { STEP_PATHS } from '../onboarding/steps'
import { SecondaryButton, Surface } from '../wn'

const ONBOARDING_PATH = '/onboarding'

function underOnboarding(pathname: string): boolean {
  return pathname === ONBOARDING_PATH || pathname.startsWith(`${ONBOARDING_PATH}/`)
}

// What the gate shows before any frame is there: the page colour, and the column of the daily screens
// as the page's <main>. It is above both frames, so it draws in the new kit and in the user's language.
function GateScreen({ children }: { children: ReactNode }) {
  return (
    <Surface tone="bg" className="min-h-dvh">
      <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col gap-5 px-[max(1.25rem,env(safe-area-inset-left),env(safe-area-inset-right))] pt-[calc(1.75rem+env(safe-area-inset-top))]">
        {children}
      </main>
    </Surface>
  )
}

// Decides between the onboarding and the app, from GET /me (S13 decision 1: the API sets
// onboarding_completed_at when the first plan is written). A user without a plan goes to the
// onboarding; a user with one never sees it again. The one exception is the building screen of a
// job (?job=): it is where the plan was just written, and it shows that job's summary.
// A user without a plan whose job still runs (BuildingStep remembers it in sessionStorage) goes from
// any screen, or from /onboarding, back to that job's building screen; a step they open themselves stays.
// It sits above both frames (W04 Task 15), so every signed-in route reads /me through it: LocaleSync,
// which only reads the cache, depends on that. S59's stay on the calendar while the plan was still
// being built is gone with the old calendar: the student stays on the building screen until the end.
export function OnboardingGate() {
  const t = useT()
  const me = useMe()
  const userId = useUserId()
  const { pathname, search } = useLocation()

  // While it waits no screen and so no h1 is there, so it gives the page one of its own, for screen
  // readers only (S29 Task 3).
  if (me.isPending) {
    return (
      <GateScreen>
        <h1 className="sr-only">{t.common.loading}</h1>
      </GateScreen>
    )
  }
  if (me.isError) {
    return (
      <GateScreen>
        {/* An alert: the failure is read out when it appears, as on the daily screens. */}
        <div role="alert" className="flex flex-col gap-5 pt-5">
          <h1 className="text-wn-lead font-medium">{t.common.loadError}</h1>
          <SecondaryButton
            onPress={() => {
              void me.refetch()
            }}
          >
            {t.common.retry}
          </SecondaryButton>
        </div>
      </GateScreen>
    )
  }

  const inOnboarding = underOnboarding(pathname)
  if (me.data.onboarding_completed_at === null) {
    if (!inOnboarding || pathname === ONBOARDING_PATH) {
      const jobId = rememberedJob(userId)
      const to = jobId === null ? STEP_PATHS.exams : `${STEP_PATHS.building}?job=${encodeURIComponent(jobId)}`
      return <Navigate to={to} replace />
    }
  } else if (inOnboarding) {
    const showingJob = pathname === STEP_PATHS.building && new URLSearchParams(search).has('job')
    if (!showingJob) return <Navigate to={NEXT_PATH} replace />
  }
  return <Outlet />
}
