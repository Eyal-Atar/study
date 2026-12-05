import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { expectNoAxeViolations } from '../test/axe'
import { NowLine } from './NowLine'

// The mark of "now" on the hours of the calendar (W04 Task 12), in the values of the canvas (Calendar.dc.html).

describe('NowLine', () => {
  it('is a dot of 12 and a line of 2 after it, both in ink', () => {
    render(<NowLine label="Now, 15:20" />)
    const mark = screen.getByRole('img', { name: 'Now, 15:20' })
    expect(mark).toHaveClass('flex', 'items-center')
    expect(mark.children).toHaveLength(2)
    expect(mark.children[0]).toHaveClass('size-3', 'shrink-0', 'rounded-full', 'bg-wn-ink')
    expect(mark.children[1]).toHaveClass('h-0.5', 'flex-1', 'bg-wn-ink')
  })

  it('is one image with a name: it says the time to a screen reader', () => {
    render(<NowLine label="Now, 15:20" />)
    expect(screen.getByRole('img', { name: 'Now, 15:20' })).toHaveAttribute('aria-label', 'Now, 15:20')
  })

  it('is placed by whoever draws it', () => {
    render(<NowLine label="Now" className="absolute start-9.5 end-0" style={{ top: 174 }} />)
    const mark = screen.getByRole('img', { name: 'Now' })
    expect(mark).toHaveClass('absolute', 'start-9.5', 'end-0', 'flex')
    expect(mark).toHaveStyle({ top: '174px' })
  })

  it('has no axe violation', async () => {
    const { container } = render(<NowLine label="Now, 15:20" />)
    await expectNoAxeViolations(container, { fragment: true })
  })
})
