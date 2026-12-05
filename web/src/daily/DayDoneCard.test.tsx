import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LocaleProvider } from '../i18n/LocaleProvider'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import { DayDoneCard } from './DayDoneCard'
import type { Next } from './types'

// The quiet card of a day with nothing left (W04 Task 8). It was not drawn on the canvas.
function dayDone(done: number): Next {
  return {
    state: 'day_done',
    date: '2026-11-16',
    block: null,
    then: null,
    move_to: null,
    today: { total: done, done },
    week: { days: [{ date: '2026-11-15', done: 2 }, { date: '2026-11-16', done }], done: 2 + done },
  }
}

afterEach(() => {
  window.localStorage.clear()
})

describe('DayDoneCard', () => {
  it('is a grey card with the label, the title and the row of the week', () => {
    const { container } = render(<DayDoneCard next={dayDone(3)} />)
    expect(container.firstElementChild).toHaveClass('bg-wn-surface', 'flex-1', 'rounded-wn-card', 'px-6', 'pt-7', 'pb-6', 'justify-between')
    expect(screen.getByText('Today')).toHaveClass('uppercase')
    expect(screen.getByRole('heading', { level: 1, name: 'That’s it for today.' })).toHaveClass('text-wn-title', 'font-wn-display')
    expect(screen.getByText('3 things done today.')).toHaveClass('text-wn-lead', 'font-medium')
    expect(screen.getByRole('img', { name: 'This week: done on Sunday and today.' })).toBeInTheDocument()
    expect(screen.getByText('5 things done this week.')).toBeInTheDocument()
  })

  it('counts one thing', () => {
    render(<DayDoneCard next={dayDone(1)} />)
    expect(screen.getByText('1 thing done today.')).toBeInTheDocument()
  })

  it('says a day with nothing in it had nothing planned', () => {
    render(<DayDoneCard next={dayDone(0)} />)
    expect(screen.getByText('Nothing left for today.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'This week: done on Sunday.' })).toBeInTheDocument()
  })

  it('speaks Hebrew', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    render(
      <LocaleProvider>
        <DayDoneCard next={dayDone(3)} />
      </LocaleProvider>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'זהו להיום.' })).toBeInTheDocument()
    expect(screen.getByText('3 דברים בוצעו היום.')).toBeInTheDocument()
  })

  it('has no axe violation', async () => {
    const { container } = render(<DayDoneCard next={dayDone(3)} />)
    await expectNoAxeViolations(container, { fragment: true })
  })
})
