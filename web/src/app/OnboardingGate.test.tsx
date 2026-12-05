import { screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { RouteObject } from 'react-router'
import { RequireAuth } from '../auth/RequireAuth'
import type { Next } from '../daily/types'
import { en } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { makeBlock } from '../test/boardFixtures'
import { COMPLETED_AT, examFixture, jobFixture, jobPreviewFixture, meFixture } from '../test/onboardingFixtures'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { OnboardingGate } from './OnboardingGate'
import { routes } from './routes'

const TITLE = 'פרק 3: גרפים'

const NEXT: Next = {
  state: 'task',
  date: '2026-11-16',
  block: { ...makeBlock({ id: 'b-next', task_title: TITLE }), minutes: 45, days_to_exam: 51 },
  then: null,
  move_to: null,
  today: { total: 1, done: 0 },
  week: { days: [{ date: '2026-11-16', done: 0 }], done: 0 },
}

function server(completedAt: string | null) {
  return createFakeApi()
    .on('GET /me', meFixture({ onboarding_completed_at: completedAt }))
    .on('GET /next', NEXT)
    .on('GET /exams', [examFixture()])
    .on('GET /exams/e1/materials', [])
    .on({ method: 'GET', path: /^\/jobs\// }, jobFixture({ stage: 'analyzing', percent: 30 }))
}

function open(fake: FakeApi, path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return { ...renderRoute(path, { auth: createFakeAuth(fakeSession()), api: fake.api, queryClient }), queryClient }
}

const JOB_KEY = 'studyflow:onboarding-job:user-a'
// The flag of S59's move to the calendar while a plan was being built. The move is gone (W04 Task 15):
// a flag left on a device changes nothing.
const MOVED_KEY = 'studyflow:onboarding-moved:user-a'

beforeEach(() => {
  sessionStorage.clear()
})
afterEach(() => {
  window.localStorage.clear()
})

describe('OnboardingGate', () => {
  it.each(['/', '/calendar', '/focus/x', '/today'])('sends a user without a plan from %s to the first step', async (path) => {
    const { router } = open(server(null), path)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/exams')
    })
  })

  it('sends a user without a plan whose job still runs to the building screen of that job', async () => {
    sessionStorage.setItem(JOB_KEY, 'j7')
    const fake = server(null)
    const { router } = open(fake, '/')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/building')
    })
    expect(router.state.location.search).toBe('?job=j7')
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    expect(fake.calls('POST', '/plans/generate')).toHaveLength(0)
  })

  it.each(['/calendar', '/exams'])('a job with a draft no longer holds the student on the calendar: %s goes to the building screen', async (path) => {
    sessionStorage.setItem(JOB_KEY, 'j1')
    sessionStorage.setItem(MOVED_KEY, 'j1')
    const fake = server(null).on(
      { method: 'GET', path: /^\/jobs\// },
      jobFixture({ stage: 'analyzing', percent: 30, preview_expected: true, preview: jobPreviewFixture() }),
    )
    const { router } = open(fake, path)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/building')
    })
    expect(router.state.location.search).toBe('?job=j1')
  })

  it('/onboarding with a remembered job goes to that job', async () => {
    sessionStorage.setItem(JOB_KEY, 'j7')
    const { router } = open(server(null), '/onboarding')
    await waitFor(() => {
      expect(router.state.location.search).toBe('?job=j7')
    })
  })

  it('a job remembered for another user is not followed', async () => {
    sessionStorage.setItem('studyflow:onboarding-job:user-b', 'j7')
    const { router } = open(server(null), '/')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/exams')
    })
  })

  it('a step the user opened stays, also with a remembered job', async () => {
    sessionStorage.setItem(JOB_KEY, 'j7')
    const { router } = open(server(null), '/onboarding/exams')
    await screen.findByRole('heading', { level: 1 })
    expect(router.state.location.pathname).toBe('/onboarding/exams')
  })

  it('/onboarding goes to the first step', async () => {
    const { router } = open(server(null), '/onboarding')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/exams')
    })
  })

  it('keeps a user without a plan on the step in the URL', async () => {
    const { router } = open(server(null), '/onboarding/schedule')
    await screen.findByRole('heading', { level: 1 })
    expect(router.state.location.pathname).toBe('/onboarding/schedule')
  })

  it.each(['/onboarding/exams', '/onboarding/materials', '/onboarding/building'])('sends a user with a plan from %s to the new main screen', async (path) => {
    const { router } = open(server(COMPLETED_AT), path)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
  })

  it('lets a user with a plan see the building screen of a job (its summary)', async () => {
    const { router } = open(server(COMPLETED_AT), '/onboarding/building?job=j1')
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/onboarding/building')
  })

  describe('while /me loads, and when it fails', () => {
    function hebrewDevice(): void {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    }
    const english = (): void => undefined
    const LANGUAGES: [string, typeof en | typeof he, () => void][] = [
      ['English', en, english],
      ['Hebrew', he, hebrewDevice],
    ]

    it.each(LANGUAGES)('in %s: an empty screen on the page colour, with a heading for screen readers only', async (_name, dict, setup) => {
      setup()
      const fake = createFakeApi().on('GET /me', () => new Promise(() => undefined))
      const { router } = open(fake, '/today')

      const heading = await screen.findByRole('heading', { level: 1, name: dict.common.loading })
      expect(heading).toHaveClass('sr-only')
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      // No frame yet: neither the old shell's banner nor a screen of the new frame.
      expect(screen.queryByRole('banner')).not.toBeInTheDocument()
      expect(screen.getByRole('main')).toContainElement(heading)
      expect(heading.closest('.bg-wn-bg')).not.toBeNull()
      expect(router.state.location.pathname).toBe('/today')
    })

    it.each(LANGUAGES)('in %s: a failed /me says so and retries on demand', async (_name, dict, setup) => {
      setup()
      const user = userEvent.setup()
      let fail = true
      const fake = server(COMPLETED_AT).on('GET /me', () =>
        fail ? problem(503, 'database_unavailable') : meFixture({ onboarding_completed_at: COMPLETED_AT }),
      )
      const { router } = open(fake, '/today')

      expect(await screen.findByRole('alert')).toHaveTextContent(dict.common.loadError)
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      expect(screen.getByRole('heading', { level: 1, name: dict.common.loadError }).closest('.bg-wn-bg')).not.toBeNull()
      fail = false
      await user.click(screen.getByRole('button', { name: dict.common.retry }))
      expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/')
    })
  })
})

// LocaleSync reads the profile's language from the /me cache passively, so every signed-in screen
// must sit under the gate, which is what loads it.
describe('the gate in the route tree', () => {
  function under(list: readonly RouteObject[], inGate: boolean): { path: string; inGate: boolean }[] {
    return list.flatMap((route) => {
      const gate = inGate || route.Component === OnboardingGate
      const own = route.path !== undefined || route.index === true ? [{ path: route.path ?? '(index)', inGate: gate }] : []
      return [...own, ...under(route.children ?? [], gate)]
    })
  }

  it('every route under RequireAuth is a descendant of OnboardingGate', () => {
    const auth = routes[0]?.children?.find((route) => route.Component === RequireAuth)
    expect(auth).toBeDefined()
    const all = under(auth?.children ?? [], false)
    expect(all.length).toBeGreaterThan(10)
    expect(all.filter((leaf) => !leaf.inGate)).toEqual([])
  })
})
