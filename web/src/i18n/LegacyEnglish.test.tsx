import { QueryClient } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { useEffect } from 'react'
import { useLocale } from 'react-aria-components'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProviders } from '../app/AppProviders'
import { silentApi } from '../test/fakeApi'
import { createFakeAuth } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { LegacyEnglish } from './LegacyEnglish'
import { LOCALE_STORAGE_KEY } from './locales'
import { useAppLocale } from './LocaleProvider'

const html = () => document.documentElement

const seen: { locale?: string; aria?: string } = {}
function Probe() {
  const app = useAppLocale().locale
  const aria = useLocale().locale
  useEffect(() => {
    seen.locale = app
    seen.aria = aria
  }, [app, aria])
  return null
}

function open(children: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const ui = (kids: React.ReactNode) => (
    <AppProviders
      auth={createFakeAuth(null).client}
      api={silentApi()}
      storage={createFakeStorage().client}
      queryClient={client}
    >
      <Probe />
      {kids}
    </AppProviders>
  )
  const view = render(ui(children))
  return { rerender: (kids: React.ReactNode) => {
      view.rerender(ui(kids))
    },
  }
}

afterEach(() => {
  window.localStorage.clear()
  html().lang = 'en'
  html().dir = 'ltr'
})

describe('LegacyEnglish', () => {
  it('locks <html> to English and LTR while mounted, and gives it back after', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const { rerender } = open(null)
    expect(html().lang).toBe('he')
    expect(html().dir).toBe('rtl')
    rerender(<LegacyEnglish>x</LegacyEnglish>)
    expect(html().lang).toBe('en')
    expect(html().dir).toBe('ltr')
    expect(seen.locale).toBe('he')
    expect(seen.aria).toBe('en-IL')
    rerender(null)
    expect(html().lang).toBe('he')
    expect(html().dir).toBe('rtl')
    expect(seen.locale).toBe('he')
  })

  it('nested ones and one that leaves: still English', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    const { rerender } = open(
      <LegacyEnglish>
        <LegacyEnglish>x</LegacyEnglish>
      </LegacyEnglish>,
    )
    expect(html().lang).toBe('en')
    rerender(
      <LegacyEnglish>
        <span />
      </LegacyEnglish>,
    )
    expect(html().lang).toBe('en')
    expect(html().dir).toBe('ltr')
    rerender(null)
    expect(html().lang).toBe('he')
  })

  it('active={false} does not lock', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    open(<LegacyEnglish active={false}>x</LegacyEnglish>)
    expect(html().lang).toBe('he')
  })

  it('the language in context stays', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    act(() => {
      open(<LegacyEnglish>x</LegacyEnglish>)
    })
    expect(seen.locale).toBe('he')
  })
})
