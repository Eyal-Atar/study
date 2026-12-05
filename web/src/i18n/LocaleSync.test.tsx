import { onlineManager, QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { StrictMode, useEffect } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { meKey, useMe, type Me, type MePatchResponse } from '../api/me'
import { AppProviders } from '../app/AppProviders'
import { createQueryClient } from '../app/queryClient'
import { SNAPSHOT_KEY } from '../offline/snapshot'
import { createFakeApi, problem, type ApiCall, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession, type FakeAuth } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { meFixture } from '../test/onboardingFixtures'
import { LOCALE_STORAGE_KEY, type Locale } from './locales'
import { useAppLocale } from './LocaleProvider'
import { LegacyEnglish } from './LegacyEnglish'
import { useChangeLocale } from './LocaleSync'

const html = () => document.documentElement
const device = () => window.localStorage.getItem(LOCALE_STORAGE_KEY)
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)))

const shown = () => screen.getByTestId('locale').textContent

// A server whose profile has `locale` (left out when undefined), and whose PATCH /me echoes the body.
function server(locale: Locale | null | undefined): FakeApi {
  let me: Me = meFixture(locale === undefined ? {} : { locale })
  return createFakeApi()
    .on('GET /me', () => me)
    .on('PATCH /me', (call: ApiCall) => {
      me = { ...me, ...(call.body as object) }
      return { ...me, plan_affected: false } satisfies MePatchResponse
    })
}

// LocaleSync only listens to the `me` cache entry. In the app OnboardingGate and TimezoneSync load it;
// here the probe stands in for them with useMe(), unless readsMe is false.
function open(
  fake: FakeApi,
  { auth = createFakeAuth(fakeSession()), queryClient, readsMe = true }: { auth?: FakeAuth; queryClient?: QueryClient; readsMe?: boolean } = {},
) {
  const client = queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // Shows the language, and hands out changeLocale so a test can call it like a screen would.
  const holder: { change?: (next: Locale) => boolean } = {}
  function ReadMe() {
    useMe()
    return null
  }
  function Probe() {
    const { locale } = useAppLocale()
    const changeLocale = useChangeLocale()
    // After the render, not during it: a render must not write to a variable outside the component.
    useEffect(() => {
      holder.change = changeLocale
    }, [changeLocale])
    return <p data-testid="locale">{locale}</p>
  }
  const change = (next: Locale): boolean => {
    const fn = holder.change
    if (fn === undefined) throw new Error('no changeLocale')
    let result = false
    act(() => {
      result = fn(next)
    })
    return result
  }
  render(
    <StrictMode>
      <AppProviders auth={auth.client} api={fake.api} storage={createFakeStorage().client} queryClient={client}>
        {readsMe && <ReadMe />}
        <Probe />
      </AppProviders>
    </StrictMode>,
  )
  return { client, auth, change }
}

// The profile has been read and every effect has run.
async function loaded(fake: FakeApi) {
  await waitFor(() => {
    expect(fake.calls('GET', '/me').length).toBeGreaterThan(0)
  })
  await settle()
}

// The device without a network, with the profile as its snapshot holds it, so the session stays
// read only (S38) with the cache in place.
function offlineWith(me: Me): QueryClient {
  const client = createQueryClient()
  client.setQueryData(meKey('user-a'), me)
  window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ version: 1, userId: 'user-a', state: { mutations: [], queries: [] } }))
  onlineManager.setOnline(false)
  return client
}

afterEach(() => {
  onlineManager.setOnline(true)
  window.localStorage.clear()
  html().lang = 'en'
  html().dir = 'ltr'
})

describe('LocaleSync: the rules', () => {
  it('signed out: the device decides, and nothing is asked of the server', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server('en')
    open(fake, { auth: createFakeAuth(null) })
    await settle()
    expect(shown()).toBe('he')
    expect(html().dir).toBe('rtl')
    expect(fake.calls()).toEqual([])
  })

  it('signed out with no choice: English', async () => {
    const fake = server(null)
    open(fake, { auth: createFakeAuth(null) })
    await settle()
    expect(shown()).toBe('en')
    expect(html().lang).toBe('en')
  })

  it('the profile wins: a different language is adopted and kept on the device, with no PATCH', async () => {
    const fake = server('he')
    open(fake)
    await loaded(fake)
    expect(shown()).toBe('he')
    expect(html().lang).toBe('he')
    expect(html().dir).toBe('rtl')
    expect(device()).toBe('he')
    expect(fake.calls('PATCH', '/me')).toEqual([])
  })

  it('the profile wins over a device choice too', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server('en')
    open(fake)
    await loaded(fake)
    expect(shown()).toBe('en')
    expect(device()).toBe('en')
    expect(fake.calls('PATCH', '/me')).toEqual([])
  })

  it('first sign-in (profile null, a device choice): one PATCH, and the cache holds the answer', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server(null)
    const { client } = open(fake)
    await loaded(fake)
    expect(fake.calls('PATCH', '/me')).toEqual([{ method: 'PATCH', path: '/me', body: { locale: 'he' } }])
    const cached = client.getQueryData<Me>(meKey('user-a'))
    expect(cached).toMatchObject({ locale: 'he' })
    expect(cached).not.toHaveProperty('plan_affected')
    expect(shown()).toBe('he')

    // Another read of the profile, and another render: no second PATCH.
    await act(() => client.invalidateQueries({ queryKey: meKey('user-a') }))
    await settle()
    expect(fake.calls('GET', '/me').length).toBeGreaterThan(1)
    expect(fake.calls('PATCH', '/me')).toHaveLength(1)
  })

  it('first sign-in that fails is not sent again until the app is reloaded', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server(null).on('PATCH /me', problem(500, 'internal'))
    const { client } = open(fake)
    await loaded(fake)
    expect(fake.calls('PATCH', '/me')).toHaveLength(1)

    await act(() => client.invalidateQueries({ queryKey: meKey('user-a') }))
    await settle()
    // The network drops and comes back: the effect runs again, and still sends nothing.
    act(() => {
      onlineManager.setOnline(false)
    })
    await settle()
    act(() => {
      onlineManager.setOnline(true)
    })
    await settle()
    expect(fake.calls('PATCH', '/me')).toHaveLength(1)
    // The device choice stands: the profile is still null.
    expect(shown()).toBe('he')
  })

  it('first sign-in while read only sends nothing, and sends the one PATCH once the network is back', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server(null)
    open(fake, { queryClient: offlineWith(meFixture({ locale: null })) })
    await settle()
    expect(fake.calls('PATCH', '/me')).toEqual([])

    act(() => {
      onlineManager.setOnline(true)
    })
    await waitFor(() => {
      expect(fake.calls('PATCH', '/me')).toEqual([{ method: 'PATCH', path: '/me', body: { locale: 'he' } }])
    })
    await settle()
    expect(fake.calls('PATCH', '/me')).toHaveLength(1)
  })

  it('profile null and no device choice: nothing happens, English, and the profile stays null', async () => {
    const fake = server(null)
    const { client } = open(fake)
    await loaded(fake)
    expect(fake.calls('PATCH', '/me')).toEqual([])
    expect(shown()).toBe('en')
    expect(device()).toBeNull()
    expect(client.getQueryData<Me>(meKey('user-a'))?.locale).toBeNull()
  })

  it('a profile without locale (an older server or snapshot): nothing happens', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server(undefined)
    open(fake)
    await loaded(fake)
    expect(fake.calls('PATCH', '/me')).toEqual([])
    expect(shown()).toBe('he')
    expect(device()).toBe('he')
  })

  it('two users on one device: one first-sign-in PATCH each', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = createFakeApi()
      .on('GET /me', () => meFixture({ locale: null }))
      .on('PATCH /me', (call: ApiCall) => ({ ...meFixture(), ...(call.body as object), plan_affected: false }))
    const { auth } = open(fake)
    await loaded(fake)
    expect(fake.calls('PATCH', '/me')).toHaveLength(1)

    act(() => {
      auth.emit('SIGNED_IN', fakeSession({ id: 'user-b', email: 'b@example.com' }))
    })
    await waitFor(() => {
      expect(fake.calls('PATCH', '/me')).toHaveLength(2)
    })
    await settle()
    expect(fake.calls('PATCH', '/me')).toHaveLength(2)
  })
})

describe('LocaleSync: passive', () => {
  it('alone it asks the server nothing: no GET /me, and no query in the cache', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server(null)
    const { client } = open(fake, { readsMe: false })
    await settle()
    expect(fake.calls()).toEqual([])
    expect(client.getQueryCache().find({ queryKey: meKey('user-a') })).toBeUndefined()
    expect(shown()).toBe('he')
  })

  it('it follows the cache entry when someone else writes it', async () => {
    const fake = server(null)
    const { client } = open(fake, { readsMe: false })
    await settle()
    expect(shown()).toBe('en')
    act(() => {
      client.setQueryData(meKey('user-a'), meFixture({ locale: 'he' }))
    })
    await settle()
    expect(shown()).toBe('he')
    expect(device()).toBe('he')
    expect(fake.calls()).toEqual([])
  })
})

describe('LocaleSync: changeLocale', () => {
  it('signed out: keeps it on the device and switches', async () => {
    const fake = server(null)
    const { change } = open(fake, { auth: createFakeAuth(null) })
    await settle()
    expect(change('he')).toBe(true)
    expect(shown()).toBe('he')
    expect(device()).toBe('he')
    expect(html().dir).toBe('rtl')
    expect(fake.calls()).toEqual([])
  })

  it('signed in: switches and keeps it at once, updates the cache before the answer, and sends PATCH', async () => {
    let answer: (value: MePatchResponse) => void = () => undefined
    const fake = server('en').on(
      'PATCH /me',
      () =>
        new Promise<MePatchResponse>((resolve) => {
          answer = resolve
        }),
    )
    const { client, change } = open(fake)
    await loaded(fake)

    expect(change('he')).toBe(true)
    expect(shown()).toBe('he')
    expect(device()).toBe('he')
    expect(client.getQueryData<Me>(meKey('user-a'))?.locale).toBe('he')
    await waitFor(() => {
      expect(fake.calls('PATCH', '/me')).toEqual([{ method: 'PATCH', path: '/me', body: { locale: 'he' } }])
    })

    await act(async () => {
      answer({ ...meFixture({ locale: 'he', display_name: 'Noa' }), plan_affected: false })
      await Promise.resolve()
    })
    await settle()
    expect(client.getQueryData<Me>(meKey('user-a'))?.display_name).toBe('Noa')
    expect(shown()).toBe('he')
  })

  it('signed in, the PATCH fails: the cache goes back, and with it the language and the device', async () => {
    let fail: () => void = () => undefined
    const fake = server('en').on(
      'PATCH /me',
      () =>
        new Promise((resolve) => {
          fail = () => {
            resolve(problem(500, 'internal'))
          }
        }),
    )
    const { client, change } = open(fake)
    await loaded(fake)

    change('he')
    expect(shown()).toBe('he')
    await waitFor(() => {
      expect(fake.calls('PATCH', '/me')).toHaveLength(1)
    })
    await act(async () => {
      fail()
      await Promise.resolve()
    })
    await settle()
    expect(client.getQueryData<Me>(meKey('user-a'))?.locale).toBe('en')
    expect(shown()).toBe('en')
    expect(device()).toBe('en')
    expect(html().dir).toBe('ltr')
  })

  it('signed in and read only: changes nothing and says false', async () => {
    const fake = server('en')
    const { change } = open(fake, { queryClient: offlineWith(meFixture({ locale: 'en' })) })
    await settle()
    expect(change('he')).toBe(false)
    expect(shown()).toBe('en')
    expect(device()).toBeNull()
    expect(fake.calls('PATCH', '/me')).toEqual([])
  })
})

describe('LocaleSync: the old screens stay as they are', () => {
  it.each([
    ['en', 'en' as const],
    ['null', null],
    ['absent', undefined],
  ])('no device choice and a profile locale %s: no PATCH, and <html> stays lang="en" dir="ltr"', async (_name, locale) => {
    const fake = server(locale)
    open(fake)
    await loaded(fake)
    expect(fake.calls('PATCH', '/me')).toEqual([])
    expect(html().lang).toBe('en')
    expect(html().dir).toBe('ltr')
    expect(shown()).toBe('en')
  })
})

function Probe() {
  return <p data-testid="locale">{useAppLocale().locale}</p>
}

describe('LocaleSync under an old screen', () => {
  it('LegacyEnglish mounted: no PATCH /me goes out, and the language in context stays', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const fake = server('he')
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    function ReadMe() {
      useMe()
      return null
    }
    render(
      <AppProviders auth={createFakeAuth(fakeSession()).client} api={fake.api} storage={createFakeStorage().client} queryClient={client}>
        <ReadMe />
        <Probe />
        <LegacyEnglish>
          <p>old</p>
        </LegacyEnglish>
      </AppProviders>,
    )
    await loaded(fake)
    expect(html().lang).toBe('en')
    expect(html().dir).toBe('ltr')
    expect(shown()).toBe('he')
    expect(device()).toBe('he')
    expect(fake.calls('PATCH', '/me')).toEqual([])
  })
})
