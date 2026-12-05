import { Navigate, useLocation } from 'react-router'
import { CALENDAR_PATH, NEXT_PATH } from '../daily/paths'

// Addresses that were screens and now lead to the daily screens (W04 Task 15). The redirect replaces the
// entry, so Back does not land on it again, and useRouteFocus leaves the focus alone on a REPLACE.

// /today?x → /?x: the query passes as it is. It must stay: it is the start_url of the installed app
// (pwa/manifest.ts; changing it would make the installed app another app) and where a reminder opens
// (REMINDER_URL on the server), and notifications already sent and old bookmarks still open it.
export function TodayRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: NEXT_PATH, search, hash }} replace />
}

// /week → the list of the calendar. The old week's ?from has no meaning there, so no query passes.
export function WeekRedirect() {
  const { hash } = useLocation()
  return <Navigate to={{ pathname: CALENDAR_PATH, search: '?view=list', hash }} replace />
}

// /progress (the old progress board, gone with the gamification) → the main screen.
export function ProgressRedirect() {
  return <Navigate to={NEXT_PATH} replace />
}
