import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LocaleProvider } from '../i18n/LocaleProvider'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import type { Next } from './types'
import { WeekRow } from './WeekRow'

// The row of the week (W04 Task 8): Sunday 15 to Saturday 21 Nov 2026, seen from Wednesday the 18th.
const TODAY = '2026-11-18'
const DATES = ['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21']

function week(done: number[]): Next['week'] {
  return { days: DATES.map((date, index) => ({ date, done: done[index] ?? 0 })), done: done.reduce((sum, count) => sum + count, 0) }
}

function inHebrew(ui: React.ReactNode) {
  window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
  return render(<LocaleProvider>{ui}</LocaleProvider>)
}

const marks = (row: HTMLElement) => Array.from(row.children).map((day) => day.children[0] as HTMLElement)
const letters = (row: HTMLElement) => Array.from(row.children).map((day) => day.children[1]?.textContent)

afterEach(() => {
  window.localStorage.clear()
})

describe('WeekRow', () => {
  it('draws the four kinds of day: done, open, today and ahead', () => {
    render(<WeekRow week={week([2, 0, 1, 1, 0, 0, 0])} today={TODAY} />)
    const row = screen.getByRole('img')
    expect(row).toHaveClass('grid', 'grid-cols-7', 'gap-1.5')
    const [sunday, monday, , today, thursday] = marks(row)
    // A day that went by with something done: black, a white check.
    expect(sunday).toHaveClass('size-9', 'rounded-full', 'bg-wn-ink', 'text-wn-white')
    expect(sunday?.querySelector('svg')).toHaveAttribute('width', '16')
    // A day that went by with nothing: a ring in the colour of the text.
    expect(monday).toHaveClass('border-2', 'border-current', 'text-wn-ink')
    expect(monday).not.toHaveClass('border-dashed')
    expect(monday?.querySelector('svg')).toBeNull()
    // Today: lime, a black check once something was done.
    expect(today).toHaveClass('bg-wn-lime', 'text-wn-ink')
    expect(today?.querySelector('svg')).toHaveAttribute('width', '16')
    // A day still ahead: a dashed ring.
    expect(thursday).toHaveClass('border-2', 'border-dashed', 'border-current')
    expect(thursday?.querySelector('svg')).toBeNull()
  })

  it('today with nothing done yet is lime with no check', () => {
    render(<WeekRow week={week([0, 0, 0, 0, 0, 0, 0])} today={TODAY} />)
    const today = marks(screen.getByRole('img'))[3]
    expect(today).toHaveClass('bg-wn-lime')
    expect(today?.querySelector('svg')).toBeNull()
  })

  it('writes the letter of each day under its circle: S M T W T F S', () => {
    render(<WeekRow week={week([0, 0, 0, 0, 0, 0, 0])} today={TODAY} />)
    const row = screen.getByRole('img')
    expect(letters(row)).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    expect(row.children[0]?.children[1]).toHaveClass('text-wn-caption', 'font-semibold')
  })

  it('names the days that had something done, and today as "today"', () => {
    render(<WeekRow week={week([2, 0, 1, 1, 0, 0, 0])} today={TODAY} />)
    expect(screen.getByRole('img', { name: 'This week: done on Sunday, Tuesday and today.' })).toBeInTheDocument()
    expect(screen.getByText('4 things done this week.')).toHaveClass('text-wn-body')
  })

  it('says so when nothing was done yet, and when today alone was', () => {
    const { unmount } = render(<WeekRow week={week([])} today={TODAY} />)
    expect(screen.getByRole('img', { name: 'This week: nothing done yet.' })).toBeInTheDocument()
    unmount()
    render(<WeekRow week={week([0, 0, 0, 1])} today={TODAY} />)
    expect(screen.getByRole('img', { name: 'This week: done today.' })).toBeInTheDocument()
    expect(screen.getByText('1 thing done this week.')).toBeInTheDocument()
  })

  it('speaks Hebrew: the days, the letters and the count', () => {
    inHebrew(<WeekRow week={week([2, 0, 1, 1, 0, 0, 0])} today={TODAY} />)
    const row = screen.getByRole('img', { name: 'השבוע: בוצע בימים יום ראשון, יום שלישי והיום.' })
    expect(letters(row)).toEqual(['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'])
    expect(screen.getByText('4 דברים בוצעו השבוע.')).toBeInTheDocument()
  })

  it('pop marks the circle of the day it names alone, 0.9 seconds in', () => {
    render(<WeekRow week={week([1, 0, 0, 1])} today={TODAY} pop={TODAY} />)
    const [sunday, , , today] = marks(screen.getByRole('img'))
    expect(today).toHaveClass('wn-pop')
    expect(today?.style.getPropertyValue('--delay')).toBe('0.9s')
    expect(sunday).not.toHaveClass('wn-pop')
  })

  it('pop can name a day before today: a missed block done now is counted on its own day', () => {
    render(<WeekRow week={week([1, 0, 0, 0])} today={TODAY} pop="2026-11-15" />)
    const [sunday, , , today] = marks(screen.getByRole('img'))
    expect(sunday).toHaveClass('wn-pop')
    expect(sunday?.style.getPropertyValue('--delay')).toBe('0.9s')
    expect(today).not.toHaveClass('wn-pop')
  })

  it('does not pop unless asked', () => {
    render(<WeekRow week={week([0, 0, 0, 1])} today={TODAY} />)
    expect(marks(screen.getByRole('img'))[3]).not.toHaveClass('wn-pop')
  })

  it('has no axe violation, in English and in Hebrew', async () => {
    const english = render(<WeekRow week={week([2, 0, 1, 1])} today={TODAY} />)
    await expectNoAxeViolations(english.container, { fragment: true })
    english.unmount()
    const hebrew = inHebrew(<WeekRow week={week([2, 0, 1, 1])} today={TODAY} />)
    await expectNoAxeViolations(hebrew.container, { fragment: true })
  })
})
