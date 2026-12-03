// The generate_plan job of the onboarding, remembered per user in sessionStorage, so a student who
// comes back while it still runs (to / or /onboarding) lands on its building screen and not on step 1.
// Storage may be unavailable (private mode, blocked site data): every access is wrapped, and without
// it the gate simply sends the student to the first step as before.

const key = (userId: string) => `studyflow:onboarding-job:${userId}`

export function rememberJob(userId: string | null, jobId: string): void {
  if (userId === null) return
  try {
    sessionStorage.setItem(key(userId), jobId)
  } catch {
    // Not remembered: the next visit starts at the first step.
  }
}

export function rememberedJob(userId: string | null): string | null {
  if (userId === null) return null
  try {
    return sessionStorage.getItem(key(userId))
  } catch {
    return null
  }
}

export function forgetJob(userId: string | null): void {
  if (userId === null) return
  try {
    sessionStorage.removeItem(key(userId))
  } catch {
    // Nothing to forget.
  }
}

// S59: the job whose draft took the student to the calendar while it still builds. The gate lets the
// student stay on the calendar (and only there) as long as this is the remembered job. Every access is
// wrapped like the ones above: without storage there is no flag, and the student stays on the building
// screen until the end.
const movedKey = (userId: string) => `studyflow:onboarding-moved:${userId}`

// True only when the flag was really stored: the caller moves the student only then.
export function markMoved(userId: string | null, jobId: string): boolean {
  if (userId === null) return false
  try {
    sessionStorage.setItem(movedKey(userId), jobId)
    return sessionStorage.getItem(movedKey(userId)) === jobId
  } catch {
    return false
  }
}

export function movedJob(userId: string | null): string | null {
  if (userId === null) return null
  try {
    return sessionStorage.getItem(movedKey(userId))
  } catch {
    return null
  }
}

export function clearMoved(userId: string | null): void {
  if (userId === null) return
  try {
    sessionStorage.removeItem(movedKey(userId))
  } catch {
    // Nothing to clear.
  }
}
