import { QueryClient } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { StrictMode } from 'react'
import { useLocale } from 'react-aria-components'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProviders } from '../app/AppProviders'
import { silentApi } from '../test/fakeApi'
import { createFakeAuth } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { INTL_LOCALE, LOCALE_STORAGE_KEY } from './locales'
import { LocaleProvider, useAppLocale, useT, type AppLocaleState } from './LocaleProvider'

// A device storage behind getItem / setItem, as the provider uses it (the pattern of ThemeProvider.test).
function memoryStorage(initial?: string, { throwOnWrite = false } = {}) {
  const map = new Map<string, string>()
  if (initial !== undefined) map.set(LOCALE_STORAGE_KEY, initial)
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (throwOnWrite) throw new Error('QuotaExceededError')
      map.set(key, value)
    },
    removeItem: (key: string) => map.delete(key),
    clear: () => {
      map.clear()
    },
    key: () => null,
    get length() {
      return map.size
    },
  } as unknown as Storage
  return { storage, map }
}

interface Seen {
  state?: AppLocaleState
  back?: string
}

// A component that records what the hooks give, into `seen` (made per test, like ThemeProvider.test).
function grabber() {
  const seen: Seen = {}
  function Grab() {
    seen.state = useAppLocale()
    seen.back = useT().common.back
    return <p>{seen.back}</p>
  }
  return { seen, Grab }
}

function setup(storage: Storage | null) {
  const { seen, Grab } = grabber()
  const result = render(
    <StrictMode>
      <LocaleProvider storage={storage}>
        <Grab />
      </LocaleProvider>
    </StrictMode>,
  )
  const state = () => {
    if (seen.state === undefined) throw new Error('no locale state')
    return seen.state
  }
  return { ...result, seen, state }
}

const html = () => document.documentElement

afterEach(() => {
  html().lang = 'en'
  html().dir = 'ltr'
  window.localStorage.clear()
})

describe('LocaleProvider', () => {
  it('with no choice on the device it is English, left to right', () => {
    html().lang = ''
    html().dir = ''
    const { state, getByText } = setup(memoryStorage().storage)
    expect(html().lang).toBe('en')
    expect(html().dir).toBe('ltr')
    expect(state().locale).toBe('en')
    expect(state().dir).toBe('ltr')
    expect(getByText('Back')).toBeInTheDocument()
  })

  it('with he on the device it is Hebrew from the first render, with no English flash', () => {
    const { seen, getByText } = setup(memoryStorage('he').storage)
    // No await: the first commit already has the Hebrew words and <html lang dir>.
    expect(getByText('חזרה')).toBeInTheDocument()
    expect(seen.back).toBe('חזרה')
    expect(seen.state?.locale).toBe('he')
    expect(seen.state?.dir).toBe('rtl')
    expect(html().lang).toBe('he')
    expect(html().dir).toBe('rtl')
  })

  it('setLocale switches the words, <html> and the device, and says it was kept', () => {
    const { storage, map } = memoryStorage()
    const { state, getByText } = setup(storage)
    let kept: boolean | undefined
    act(() => {
      kept = state().setLocale('he')
    })
    expect(kept).toBe(true)
    expect(map.get(LOCALE_STORAGE_KEY)).toBe('he')
    expect(state().locale).toBe('he')
    expect(state().dir).toBe('rtl')
    expect(html().lang).toBe('he')
    expect(html().dir).toBe('rtl')
    expect(getByText('חזרה')).toBeInTheDocument()
  })

  it('when the device cannot keep the choice it still switches, and says false', () => {
    const { state } = setup(memoryStorage(undefined, { throwOnWrite: true }).storage)
    let kept: boolean | undefined
    act(() => {
      kept = state().setLocale('he')
    })
    expect(kept).toBe(false)
    expect(state().locale).toBe('he')
    expect(html().dir).toBe('rtl')
  })

  it('a value that is not a language (fr) is as if nothing was chosen', () => {
    const { state } = setup(memoryStorage('fr').storage)
    expect(state().locale).toBe('en')
    expect(state().choice).toBeNull()
    expect(html().lang).toBe('en')
  })

  it('choice is the device choice: null without one, the language once one is made', () => {
    const { state } = setup(memoryStorage().storage)
    expect(state().choice).toBeNull()
    act(() => {
      state().setLocale('en')
    })
    expect(state().choice).toBe('en')
  })

  it('works with no storage at all', () => {
    const { state } = setup(null)
    expect(state().locale).toBe('en')
    let kept: boolean | undefined
    act(() => {
      kept = state().setLocale('he')
    })
    expect(kept).toBe(false)
    expect(state().locale).toBe('he')
  })

  it('without storage given it reads the device localStorage', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const { seen, Grab } = grabber()
    render(
      <LocaleProvider>
        <Grab />
      </LocaleProvider>,
    )
    expect(seen.state?.locale).toBe('he')
  })

  it('outside the provider the hooks give English, so a component test needs no wrapper', () => {
    const { seen, Grab } = grabber()
    render(<Grab />)
    expect(seen.state?.locale).toBe('en')
    expect(seen.state?.dir).toBe('ltr')
    expect(seen.state?.choice).toBeNull()
    expect(seen.back).toBe('Back')
    expect(seen.state?.setLocale('he')).toBe(false)
  })
})

describe('React Aria inside AppProviders', () => {
  function renderProviders() {
    const out: { locale?: string; direction?: string } = {}
    function AriaLocale() {
      const { locale, direction } = useLocale()
      out.locale = locale
      out.direction = direction
      return null
    }
    render(
      <AppProviders
        auth={createFakeAuth().client}
        api={silentApi()}
        storage={createFakeStorage().client}
        queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AriaLocale />
      </AppProviders>,
    )
    return out
  }

  it('is the English Intl locale, left to right, with no choice on the device', () => {
    expect(renderProviders()).toEqual({ locale: INTL_LOCALE.en, direction: 'ltr' })
  })

  it('is the Hebrew Intl locale, right to left, with he on the device', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    expect(renderProviders()).toEqual({ locale: INTL_LOCALE.he, direction: 'rtl' })
    expect(html().dir).toBe('rtl')
  })
})
