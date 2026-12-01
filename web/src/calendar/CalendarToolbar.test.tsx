import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { CalendarToolbar } from './CalendarToolbar'

function setup() {
  render(<CalendarToolbar view="week" rangeText="22–28 Nov 2026" onToday={vi.fn()} onPrevious={vi.fn()} onNext={vi.fn()} onView={vi.fn()} />)
}

// S29 Task 7 (bug 14): with large text the controls of the calendar in the top bar were one row that could not break,
// and the Day and Week switch never shrank. jsdom has no layout, so this checks what keeps them inside the bar.
describe('CalendarToolbar', () => {
  it('wraps instead of widening the bar, and the range is cut rather than pushing the switch out', () => {
    setup()
    const range = screen.getByText('22–28 Nov 2026')
    expect(range).toHaveClass('min-w-0', 'flex-1', 'truncate')
    const row = range.parentElement
    expect(row).toHaveClass('flex', 'min-w-0', 'flex-1', 'flex-wrap', 'items-center', 'gap-x-2')
    // The switch's own wrapper is display: contents; the box of the toolbar is the one around it.
    const view = screen.getByRole('radiogroup', { name: en.calendar.view }).parentElement?.parentElement
    expect(view).toHaveClass('ms-auto', 'min-w-0')
    expect(view).not.toHaveClass('shrink-0')
  })

  it('names the arrows by the view', () => {
    setup()
    expect(screen.getByRole('button', { name: en.calendar.page.previousWeek })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.calendar.page.nextWeek })).toBeInTheDocument()
  })
})
