import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { expectNoAxeViolations } from '../test/axe'
import { ListMark } from './ListMark'

// The mark in front of a line of the week list (W04 Task 13), in the values of Week.dc.html.

describe('ListMark', () => {
  it('the next one is a lime circle of 12 in a ring of 2 in ink', () => {
    const { container } = render(<ListMark current />)
    expect(container.firstElementChild).toHaveClass('size-3', 'shrink-0', 'rounded-full', 'border-2', 'border-current', 'bg-wn-lime', 'text-wn-ink')
  })

  it('the others are a ring of 2 in the faint decoration colour, with no fill', () => {
    const { container } = render(<ListMark />)
    expect(container.firstElementChild).toHaveClass('size-3', 'shrink-0', 'rounded-full', 'border-2', 'border-current', 'text-wn-faint')
    expect(container.firstElementChild?.className).not.toMatch(/\bbg-/)
  })

  it('is decoration: a screen reader skips it', () => {
    const { container } = render(<ListMark current />)
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  })

  it('has no axe violation', async () => {
    const { container } = render(<ListMark current />)
    await expectNoAxeViolations(container, { fragment: true })
  })
})
