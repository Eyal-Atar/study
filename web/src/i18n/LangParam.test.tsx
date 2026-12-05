import { QueryClient } from '@tanstack/react-query'
import { act, render, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProviders } from '../app/AppProviders'
import { createFakeApi, type ApiCall } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { meFixture } from '../test/onboardingFixtures'
import { LangParam } from './LangParam'
import { LOCALE_STORAGE_KEY } from './locales'

const html = () => document.documentElement
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)))

let where = ''
function Where() {
  const { pathname, search } = useLocation()
  useEffect(() => {
    where = pathname + search
  }, [pathname, search])
  return null
}

function open(url: string, { signedIn = false } = {}) {
  const fake = createFakeApi()
    .on('GET /me', () => meFixture({ locale: null }))
    .on('PATCH /me', (call: ApiCall) => ({
      ...meFixture({ locale: null }),
      ...(call.body as object),
      plan_affected: false,
    }))
  const router = createMemoryRouter(
    [
      {
        element: (
          <>
            <LangParam />
            <Where />
          </>
        ),
        children: [{ path: '*', element: null }],
      },
    ],
    { initialEntries: [url] },
  )
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <AppProviders
      auth={createFakeAuth(signedIn ? fakeSession() : null).client}
      api={fake.api}
      storage={createFakeStorage().client}
      queryClient={client}
    >
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return fake
}

afterEach(() => {
  window.localStorage.clear()
  html().lang = 'en'
  html().dir = 'ltr'
})

describe('LangParam', () => {
  it('?lang=he switches to Hebrew, keeps it on the device, and drops the parameter', async () => {
    open('/login?lang=he')
    await waitFor(() => {
      expect(where).toBe('/login')
    })
    expect(html().lang).toBe('he')
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('he')
  })

  it('?lang=xx only drops the parameter', async () => {
    open('/login?lang=xx')
    await waitFor(() => {
      expect(where).toBe('/login')
    })
    expect(html().lang).toBe('en')
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull()
  })

  it('other parameters stay', async () => {
    open('/calendar?view=list&lang=he&date=2026-12-06')
    await waitFor(() => {
      expect(where).toBe('/calendar?view=list&date=2026-12-06')
    })
    expect(html().lang).toBe('he')
  })

  it('no lang parameter: nothing happens', async () => {
    open('/login?view=list')
    await settle()
    expect(where).toBe('/login?view=list')
  })

  it('signed in: one PATCH /me with the locale', async () => {
    const fake = open('/login?lang=he', { signedIn: true })
    await waitFor(() => {
      expect(where).toBe('/login')
    })
    await settle()
    const patches = fake.calls('PATCH', '/me')
    expect(patches).toHaveLength(1)
    expect(patches[0]?.body).toEqual({ locale: 'he' })
  })
})
