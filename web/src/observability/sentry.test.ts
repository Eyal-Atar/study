import * as Sentry from '@sentry/react'
import type { Breadcrumb, ErrorEvent } from '@sentry/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WebEnv } from '../config/env'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { DATA_COLLECTION, initSentry, integrations, scrubBreadcrumb, scrubEvent, trackSentryUser, type Integration } from './sentry'

// No network: Sentry itself is a mock, so init never builds a transport.
vi.mock('@sentry/react', () => ({
  init: vi.fn(),
  setUser: vi.fn(),
  captureException: vi.fn(),
  breadcrumbsIntegration: vi.fn((options: object) => ({ name: 'Breadcrumbs', options })),
}))

const env: WebEnv = {
  supabaseUrl: 'https://test-ref.supabase.co',
  supabasePublishableKey: 'sb_publishable_abc123',
  apiUrl: 'http://localhost:8000',
  vapidPublicKey: null,
  // Not a real project: the key and the project id are made up.
  sentryDsn: 'https://publickey@o0.ingest.sentry.io/0',
  sentryEnvironment: 'production',
  release: 'abc1234',
}

function event(fields: Partial<ErrorEvent>): ErrorEvent {
  return { type: undefined, ...fields }
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('scrubEvent', () => {
  // The Google sign-in comes back with tokens in the fragment (or a one-time code in the query).
  it.each([
    ['https://x.pages.dev/auth/callback#access_token=abc&refresh_token=def', 'https://x.pages.dev/auth/callback'],
    ['https://x.pages.dev/auth/callback?code=abc', 'https://x.pages.dev/auth/callback'],
    ['https://x.pages.dev/auth/callback?code=abc#state=x', 'https://x.pages.dev/auth/callback'],
  ])('drops the query and fragment of request.url %s', (url, expected) => {
    expect(scrubEvent(event({ request: { url } })).request?.url).toBe(expected)
  })

  it('drops the query string, cookies, body and every header but User-Agent', () => {
    const scrubbed = scrubEvent(
      event({
        request: {
          url: 'https://x.pages.dev/exams?id=1',
          query_string: 'id=1',
          cookies: { a: 'b' },
          data: { title: 'Linear algebra' },
          headers: { 'User-Agent': 'Safari', Referer: 'https://x.pages.dev/auth/callback?code=abc', Authorization: 'Bearer t' },
        },
      }),
    )
    expect(scrubbed.request).toEqual({ url: 'https://x.pages.dev/exams', headers: { 'User-Agent': 'Safari' } })
  })

  it('keeps only the id of the user', () => {
    const scrubbed = scrubEvent(event({ user: { id: 'u-1', email: 'a@example.com', ip_address: '1.2.3.4', username: 'a' } }))
    expect(scrubbed.user).toEqual({ id: 'u-1' })
  })

  // GlobalHandlers puts a rejected plain object into extra.__serialized__: it can hold user data.
  it('drops extra', () => {
    expect(scrubEvent(event({ extra: { __serialized__: { title: 'Linear algebra' } } }))).not.toHaveProperty('extra')
  })

  it('drops a user without an id', () => {
    expect(scrubEvent(event({ user: { email: 'a@example.com' } })).user).toBeUndefined()
  })

  it('leaves an event without a request or a user as it is', () => {
    expect(scrubEvent(event({ message: 'boom' }))).toEqual({ type: undefined, message: 'boom' })
  })
})

describe('scrubBreadcrumb', () => {
  // The text of a click or an input can be a user's exam name; the console can hold anything.
  it.each(['ui.click', 'ui.input', 'console'])('drops a %s breadcrumb', (category) => {
    expect(scrubBreadcrumb({ category, message: 'Linear algebra' })).toBeNull()
  })

  it.each(['fetch', 'xhr'])('drops the query and fragment of a %s URL', (category) => {
    const crumb: Breadcrumb = { category, data: { url: 'https://api.example.com/exams?q=algebra#x', method: 'GET', status_code: 200 } }
    expect(scrubBreadcrumb(crumb)).toEqual({ category, data: { url: 'https://api.example.com/exams', method: 'GET', status_code: 200 } })
  })

  it('drops the query and fragment of both navigation URLs', () => {
    const crumb: Breadcrumb = { category: 'navigation', data: { from: '/auth/callback#access_token=abc', to: '/today?code=abc' } }
    expect(scrubBreadcrumb(crumb)).toEqual({ category: 'navigation', data: { from: '/auth/callback', to: '/today' } })
  })

  it('keeps any other breadcrumb', () => {
    const crumb: Breadcrumb = { category: 'sentry.event', message: 'x' }
    expect(scrubBreadcrumb(crumb)).toEqual(crumb)
  })
})

describe('initSentry', () => {
  it('does nothing without a DSN', () => {
    expect(initSentry({ ...env, sentryDsn: null })).toBe(false)
    expect(Sentry.init).not.toHaveBeenCalled()
  })

  it('starts Sentry with no personal data, no tracing and no Replay', () => {
    expect(initSentry(env)).toBe(true)
    expect(Sentry.init).toHaveBeenCalledOnce()
    const options = vi.mocked(Sentry.init).mock.calls[0]?.[0]
    expect(options).toMatchObject({
      dsn: env.sentryDsn,
      environment: 'production',
      release: 'abc1234',
      dataCollection: DATA_COLLECTION,
      tracesSampleRate: 0,
      integrations,
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
    })
    expect(options).not.toHaveProperty('replaysSessionSampleRate')
    expect(options).not.toHaveProperty('replaysOnErrorSampleRate')
  })

  // @sentry/react 11 replaced sendDefaultPii with dataCollection: userInfo false never infers the IP.
  it('collects no user info, cookies, headers, bodies, query params or variables', () => {
    expect(DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    })
  })

  it('removes Console and Replay, and records no DOM breadcrumbs', () => {
    const defaults = ['InboundFilters', 'Breadcrumbs', 'Console', 'GlobalHandlers', 'Replay'].map((name): Integration => ({ name }))
    expect(integrations(defaults).map((integration) => integration.name)).toEqual(['InboundFilters', 'GlobalHandlers', 'Breadcrumbs'])
    expect(Sentry.breadcrumbsIntegration).toHaveBeenCalledWith({ dom: false })
  })

  // main.tsx calls it before the first render: a throw here would leave a white page.
  it('returns false and logs when Sentry.init throws', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.mocked(Sentry.init).mockImplementationOnce(() => {
      throw new Error('bad options')
    })
    expect(initSentry(env)).toBe(false)
    expect(consoleError).toHaveBeenCalledWith('Sentry did not start', expect.any(Error))
  })

  it('passes no release when there is none', () => {
    initSentry({ ...env, release: null })
    expect(vi.mocked(Sentry.init).mock.calls[0]?.[0]?.release).toBeUndefined()
  })
})

describe('trackSentryUser', () => {
  it('sets the user id on sign-in and clears it on sign-out', async () => {
    const auth = createFakeAuth(null)
    trackSentryUser(auth.client)
    await Promise.resolve()
    expect(Sentry.setUser).toHaveBeenLastCalledWith(null)

    auth.emit('SIGNED_IN', fakeSession({ id: 'user-b', email: 'b@example.com' }))
    expect(Sentry.setUser).toHaveBeenLastCalledWith({ id: 'user-b' })

    auth.emit('SIGNED_OUT', null)
    expect(Sentry.setUser).toHaveBeenLastCalledWith(null)
  })
})
