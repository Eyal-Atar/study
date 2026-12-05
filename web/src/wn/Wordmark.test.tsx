import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LocaleProvider } from '../i18n/LocaleProvider'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { Wordmark } from './Wordmark'

// The provider writes lang and dir on <html>, which outlives a test.
afterEach(() => {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY)
  document.documentElement.removeAttribute('lang')
  document.documentElement.removeAttribute('dir')
})

describe('Wordmark', () => {
  it('is whatsnext in lower case, in the display face', () => {
    render(<Wordmark />)
    const el = screen.getByText('whatsnext')
    expect(el.textContent).toBe('whatsnext')
    expect(el).toHaveAttribute('dir', 'ltr')
    expect(el).toHaveAttribute('lang', 'en')
    expect(el).toHaveAttribute('translate', 'no')
    expect(el).toHaveClass('font-wn-display', 'font-bold', 'tracking-wn-title', 'text-wn-button')
  })

  it('stays left to right in Hebrew', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    render(
      <LocaleProvider>
        <Wordmark />
      </LocaleProvider>,
    )
    expect(document.documentElement.dir).toBe('rtl')
    expect(screen.getByText('whatsnext')).toHaveAttribute('dir', 'ltr')
  })
})
