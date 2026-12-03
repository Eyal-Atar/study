import { screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codeText } from '../i18n/codes'
import { en } from '../i18n/en'
import { COMPLETED_AT, examFixture, jobFixture, jobPreviewFixture, meFixture } from '../test/onboardingFixtures'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'

function server(completedAt: string | null) {
  return createFakeApi()
    .on('GET /me', meFixture({ onboarding_completed_at: completedAt }))
    .on('GET /exams', [examFixture()])
    .on('GET /exams/e1/materials', [])
    .on({ method: 'GET', path: /^\/jobs\// }, jobFixture({ stage: 'analyzing', percent: 30 }))
}

function open(fake: FakeApi, path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return { ...renderRoute(path, { auth: createFakeAuth(fakeSession()), api: fake.api, queryClient }), queryClient }
}

const JOB_KEY = 'studyflow:onboarding-job:user-a'

beforeEach(() => {
  sessionStorage.clear()
})

describe('OnboardingGate', () => {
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

  it('sends a user without a plan from /today to the onboarding', async () => {
    const { router } = open(server(null), '/today')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/exams')
    })
  })

  it('sends a user without a plan from / to the first step', async () => {
    const { router } = open(server(null), '/')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/exams')
    })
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

  it('sends a user with a plan from the onboarding to /calendar', async () => {
    const { router } = open(server(COMPLETED_AT), '/onboarding/materials')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/calendar')
    })
    expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
  })

  it('lets a user with a plan see the building screen of a job (its summary)', async () => {
    const { router } = open(server(COMPLETED_AT), '/onboarding/building?job=j1')
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/onboarding/building')
  })

  it('sends a user with a plan from the building screen without a job to /calendar', async () => {
    const { router } = open(server(COMPLETED_AT), '/onboarding/building')
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/calendar')
    })
  })

  it('shows loading while /me is pending', async () => {
    const fake = createFakeApi().on('GET /me', () => new Promise(() => undefined))
    const { router } = open(fake, '/today')
    // The shell is up (the auth check passed), and the gate holds the screen.
    expect(await screen.findByRole('banner')).toBeInTheDocument()
    // The gate's own status, in main. The shell has one more outside it: the offline announcer (S38).
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent(en.common.loading)
    // S29 Task 3: the screen behind the gate is not there yet, so the gate gives the page its h1 (axe page-has-heading-one).
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: en.appName })).toHaveClass('sr-only')
    expect(router.state.location.pathname).toBe('/today')
  })

  it('a failed /me shows the error and retries on demand', async () => {
    const user = userEvent.setup()
    let fail = true
    const fake = createFakeApi()
      .on('GET /me', () => (fail ? problem(503, 'database_unavailable') : meFixture({ onboarding_completed_at: COMPLETED_AT })))
    const { router } = open(fake, '/today')

    expect(await screen.findByRole('alert')).toHaveTextContent(codeText('database_unavailable'))
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: en.appName })).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/calendar')
    expect(screen.queryByRole('heading', { level: 1, name: en.appName })).not.toBeInTheDocument()
  })

  describe('while a job with a draft is building (S59)', () => {
    const MOVED_KEY = 'studyflow:onboarding-moved:user-a'
    const withDraft = (overrides = {}) =>
      jobFixture({ stage: 'analyzing', percent: 30, preview_expected: true, preview: jobPreviewFixture(), ...overrides })

    function building(job: ReturnType<typeof jobFixture> | (() => ReturnType<typeof jobFixture>)) {
      sessionStorage.setItem(JOB_KEY, 'j1')
      const fake = server(null)
      fake.on({ method: 'GET', path: /^\/jobs\// }, typeof job === 'function' ? job : () => job)
      return fake
    }

    it('lets a user without a plan stay on the calendar', async () => {
      const { router } = open(building(withDraft()), '/calendar')
      expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/calendar')
    })

    it('sends every other screen to the calendar, the exams list too', async () => {
      const { router } = open(building(withDraft()), '/exams')
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/calendar')
      })
    })

    it('with no draft sends the user to the building screen as before', async () => {
      const { router } = open(building(jobFixture({ stage: 'analyzing', percent: 30 })), '/calendar')
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/onboarding/building')
      })
      expect(router.state.location.search).toBe('?job=j1')
    })

    it('with preview_expected false and no draft sends the user to the building screen', async () => {
      const { router } = open(building(jobFixture({ preview_expected: false })), '/calendar')
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/onboarding/building')
      })
    })

    it('a job from an older API, without the preview field at all, is not building', async () => {
      const old = jobFixture({ stage: 'analyzing' })
      expect('preview' in old).toBe(false)
      const { router } = open(building(old), '/calendar')
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/onboarding/building')
      })
    })

    it('a job that already ended has no draft to keep: the user goes back to the building screen', async () => {
      const { router } = open(building(jobFixture({ status: 'done', result: null })), '/calendar')
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/onboarding/building')
      })
    })

    it('keeps the user on the calendar when the draft goes away in a requeue after they moved', async () => {
      sessionStorage.setItem(MOVED_KEY, 'j1')
      const { router } = open(building(jobFixture({ status: 'queued', preview: null, preview_expected: null })), '/calendar')
      expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/calendar')
    })

    it.each([
      ['no draft after a requeue', () => jobFixture({ status: 'queued', preview: null, preview_expected: null })],
      ['a draft', () => withDraft()],
    ])('on a refresh of the calendar, with /jobs/j1 slower than /me and the flag set (%s), the user stays on /calendar', async (_name, make) => {
      sessionStorage.setItem(MOVED_KEY, 'j1')
      const fake = building(make)
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      fake.on({ method: 'GET', path: /^\/jobs\// }, async () => {
        await gate
        return make()
      })
      const { router } = open(fake, '/calendar')
      // /me has answered, the job has not: the gate waits and does not navigate.
      await waitFor(() => {
        expect(fake.calls('GET', '/me').length).toBeGreaterThan(0)
      })
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(router.state.location.pathname).toBe('/calendar')
      release()
      expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
      expect(router.state.location.pathname).toBe('/calendar')
    })

    it('a flag for another job does not hold the user on the calendar', async () => {
      sessionStorage.setItem(MOVED_KEY, 'j-old')
      const { router } = open(building(jobFixture({ preview: null })), '/calendar')
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/onboarding/building')
      })
    })

    it('a job that fails after the move brings the user back to its building screen, with the failure card', async () => {
      sessionStorage.setItem(MOVED_KEY, 'j1')
      let failed = false
      const fake = building(() => (failed ? jobFixture({ status: 'failed', error: 'ai_unavailable' }) : withDraft()))
      const { router, queryClient } = open(fake, '/calendar')
      expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
      failed = true
      await queryClient.invalidateQueries({ queryKey: ['job', 'user-a', 'j1'] })
      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/onboarding/building')
      })
      expect(router.state.location.search).toBe('?job=j1')
      expect(await screen.findByRole('alert')).toHaveTextContent(codeText('ai_unavailable'))
      expect(sessionStorage.getItem(MOVED_KEY)).toBeNull()
      expect(screen.getByRole('button', { name: en.common.retry })).toBeInTheDocument()
    })

    it('a job that ends after the move refreshes me, the plan, today and the progress, and forgets the job', async () => {
      sessionStorage.setItem(MOVED_KEY, 'j1')
      let done = false
      const result = { exams: [], plan: { version_id: 'v1', blocks: 5, unscheduled: [], unscheduled_count: 0, shortfalls: [], warnings: [] }, first_plan_xp: 50 }
      const fake = building(() => (done ? jobFixture({ status: 'done', percent: 100, result }) : withDraft()))
      // me has the plan once the job is done, like the API after the first plan is written.
      fake.on('GET /me', () => meFixture({ onboarding_completed_at: done ? COMPLETED_AT : null }))
      const { queryClient } = open(fake, '/calendar')
      expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
      const spy = vi.spyOn(queryClient, 'invalidateQueries')
      done = true
      await queryClient.invalidateQueries({ queryKey: ['job', 'user-a', 'j1'] })
      await waitFor(() => {
        expect(sessionStorage.getItem(JOB_KEY)).toBeNull()
      })
      const keys = spy.mock.calls.map((call) => JSON.stringify((call[0] as { queryKey: unknown }).queryKey))
      for (const root of ['me', 'plan', 'today', 'board']) {
        expect(keys.some((k) => k.startsWith(`["${root}"`))).toBe(true)
      }
      expect(keys).toContain('["board","user-a","progress"]')
      // Kept for the summary of Task 14.
      expect(sessionStorage.getItem(MOVED_KEY)).toBe('j1')
    })

    it('a job that ends keeps being remembered while me still has no plan (a refresh that did not bring it)', async () => {
      sessionStorage.setItem(MOVED_KEY, 'j1')
      let done = false
      const result = { exams: [], plan: { version_id: 'v1', blocks: 5, unscheduled: [], unscheduled_count: 0, shortfalls: [], warnings: [] } }
      const fake = building(() => (done ? jobFixture({ status: 'done', percent: 100, result }) : withDraft()))
      const { queryClient } = open(fake, '/calendar')
      expect(await screen.findByRole('heading', { name: en.today.title })).toBeInTheDocument()
      const spy = vi.spyOn(queryClient, 'invalidateQueries')
      done = true
      await queryClient.invalidateQueries({ queryKey: ['job', 'user-a', 'j1'] })
      await waitFor(() => {
        expect(spy.mock.calls.length).toBeGreaterThan(1)
      })
      await new Promise((resolve) => setTimeout(resolve, 150))
      expect(sessionStorage.getItem(JOB_KEY)).toBe('j1')
    })

    it('works when sessionStorage throws: the user stays on the building screen, with no flag', async () => {
      const fake = building(withDraft())
      const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      try {
        const { router } = open(fake, '/onboarding/building?job=j1')
        expect(await screen.findByRole('progressbar')).toBeInTheDocument()
        expect(router.state.location.pathname).toBe('/onboarding/building')
      } finally {
        get.mockRestore()
        set.mockRestore()
      }
    })
  })
})
