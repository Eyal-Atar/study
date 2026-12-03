import { Navigate, Outlet, useLocation } from 'react-router'
import { errorMessage } from '../api/client'
import { en } from '../i18n/en'
import { useMe, useUserId } from '../api/me'
import { CALENDAR_PATH } from '../calendar/calendarState'
import { rememberedJob } from '../onboarding/activeJob'
import { useBuildingJob, useFinishWhileBuilding } from '../onboarding/buildingMode'
import { STEP_PATHS } from '../onboarding/steps'
import { ErrorState, LoadingState } from '../ui/states'

const ONBOARDING_PATH = '/onboarding'

function underOnboarding(pathname: string): boolean {
  return pathname === ONBOARDING_PATH || pathname.startsWith(`${ONBOARDING_PATH}/`)
}

// Decides between the onboarding and the app, from GET /me (S13 decision 1: the API sets
// onboarding_completed_at when the first plan is written). A user without a plan goes to the
// onboarding; a user with one never sees it again. The one exception is the building screen of a
// job (?job=): it is where the plan was just written, and it shows that job's summary.
// A user without a plan whose job still runs (BuildingStep remembers it in sessionStorage) goes from
// / or /onboarding back to that job's building screen; a step they open themselves stays.
// S59: while that job runs and already has a draft of the first days, the student may be on the calendar
// (and only there: the other screens do not know an exam without tasks yet); every other screen outside
// the onboarding sends them to the calendar. A job without a draft behaves as before.
export function OnboardingGate() {
  const me = useMe()
  const userId = useUserId()
  const { pathname, search } = useLocation()
  const { jobId: followedJob, job, building, waiting } = useBuildingJob()
  useFinishWhileBuilding(followedJob, job)

  // The gate is part of the shell: every screen waits behind it, in the shape of a screen. While it
  // waits no screen and so no h1 is there, so it gives the page one of its own, for screen readers
  // only (S29 Task 3): the product's name, since which screen comes is not known yet.
  if (me.isPending) {
    return (
      <>
        <h1 className="sr-only">{en.appName}</h1>
        <LoadingState shape="card" />
      </>
    )
  }
  if (me.isError) {
    return (
      <>
        <h1 className="sr-only">{en.appName}</h1>
        <ErrorState
          message={errorMessage(me.error)}
          onRetry={() => {
            void me.refetch()
          }}
        />
      </>
    )
  }

  const inOnboarding = underOnboarding(pathname)
  // A refresh on the calendar mid-build: me can answer before the job does. Without the job the gate
  // cannot tell a building student from one who has no plan, so it waits and does not navigate.
  if (me.data.onboarding_completed_at === null && waiting && !inOnboarding) {
    return (
      <>
        <h1 className="sr-only">{en.appName}</h1>
        <LoadingState shape="card" />
      </>
    )
  }
  if (me.data.onboarding_completed_at === null) {
    if (building && !inOnboarding) {
      if (pathname !== CALENDAR_PATH) return <Navigate to={CALENDAR_PATH} replace />
    } else if (!inOnboarding || pathname === ONBOARDING_PATH) {
      const jobId = rememberedJob(userId)
      const to = jobId === null ? STEP_PATHS.exams : `${STEP_PATHS.building}?job=${encodeURIComponent(jobId)}`
      return <Navigate to={to} replace />
    }
  } else if (inOnboarding) {
    const showingJob = pathname === STEP_PATHS.building && new URLSearchParams(search).has('job')
    if (!showingJob) return <Navigate to={CALENDAR_PATH} replace />
  }
  return <Outlet />
}
