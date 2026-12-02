import { breadcrumbsIntegration, init, setUser, type Breadcrumb, type BrowserOptions, type ErrorEvent } from '@sentry/react'
import type { AuthClient } from '../auth/supabase'
import type { WebEnv } from '../config/env'

// Errors in the browser go to Sentry, with no personal data and no user content (S21):
// - The Google sign-in comes back to /auth/callback with tokens in the fragment or a one-time code in
//   the query, so every URL loses its query and fragment.
// - The text of a click or an input can be an exam's name, and the console can hold anything, so
//   those breadcrumbs are never recorded (no DOM breadcrumbs, no Console integration) and dropped if
//   one gets through.
// - The user is only their id, and the IP address is never inferred.
// - No tracing and no Replay: Replay records the screen, which is all user content.
// @sentry/react 11 dropped sendDefaultPii for dataCollection (the API's sentry-sdk 3 did the same,
// S21 Task 4): userInfo: false is what sendDefaultPii: false did (infer_ip "never"), and the rest is
// switched off too. Console breadcrumbs moved from the Breadcrumbs integration to its own Console
// integration, which is removed.
export const DATA_COLLECTION: NonNullable<BrowserOptions['dataCollection']> = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
}

// @sentry/react does not export the Integration type itself; this is the element of the options' list.
export type Integration = Extract<NonNullable<BrowserOptions['integrations']>, unknown[]>[number]

const REMOVED_INTEGRATIONS = new Set(['Console', 'Breadcrumbs', 'Replay'])

// The defaults without Console (and without Replay, which is not a default but must never be added),
// and Breadcrumbs again without DOM breadcrumbs (clicks and inputs). fetch, xhr and history stay,
// scrubbed by scrubBreadcrumb.
export function integrations(defaults: Integration[]): Integration[] {
  return [...defaults.filter((integration) => !REMOVED_INTEGRATIONS.has(integration.name)), breadcrumbsIntegration({ dom: false })]
}

// Only User-Agent: Referer is a URL (with a query), and the others are not needed to read an error.
const KEPT_HEADERS = new Set(['user-agent'])
const DROPPED_BREADCRUMBS = new Set(['ui.click', 'ui.input', 'console'])
const URL_BREADCRUMBS = new Set(['fetch', 'xhr', 'navigation'])
const URL_FIELDS = ['url', 'from', 'to'] as const

// Everything before the first ? or #. Works on full URLs and on paths alike.
function stripUrl(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? ''
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event }
  // GlobalHandlers serializes a rejected plain object into extra.__serialized__, which can hold user data.
  delete scrubbed.extra
  if (event.request !== undefined) {
    const { url, headers } = event.request
    const request: NonNullable<ErrorEvent['request']> = {}
    if (url !== undefined) request.url = stripUrl(url)
    if (headers !== undefined) {
      request.headers = Object.fromEntries(Object.entries(headers).filter(([name]) => KEPT_HEADERS.has(name.toLowerCase())))
    }
    scrubbed.request = request
  }
  if (event.user !== undefined) {
    const id = event.user.id
    if (id === undefined || id === '') {
      delete scrubbed.user
    } else {
      scrubbed.user = { id }
    }
  }
  return scrubbed
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const category = breadcrumb.category ?? ''
  if (DROPPED_BREADCRUMBS.has(category)) return null
  if (!URL_BREADCRUMBS.has(category) || breadcrumb.data === undefined) return breadcrumb
  const data: Record<string, unknown> = { ...breadcrumb.data }
  for (const field of URL_FIELDS) {
    const value = data[field]
    if (typeof value === 'string') data[field] = stripUrl(value)
  }
  return { ...breadcrumb, data }
}

// Starts Sentry when the DSN is set; returns whether it did. Called once in main.tsx, before the
// first render, so an error while rendering is already caught.
export function initSentry(env: WebEnv): boolean {
  if (env.sentryDsn === null) return false
  // A throw here would stop main.tsx before the first render and leave a white page.
  try {
    init({
      dsn: env.sentryDsn,
      environment: env.sentryEnvironment,
      release: env.release ?? undefined,
      dataCollection: DATA_COLLECTION,
      tracesSampleRate: 0,
      integrations,
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
    })
  } catch (error) {
    console.error('Sentry did not start', error)
    return false
  }
  return true
}

// Keeps Sentry's user in step with the session: the id after a sign-in or a refresh, nothing after a
// sign-out. Registered once in main.tsx, next to the auth client, not in a screen.
export function trackSentryUser(auth: Pick<AuthClient, 'onAuthStateChange'>): void {
  auth.onAuthStateChange((_event, session) => {
    setUser(session === null ? null : { id: session.user.id })
  })
}
