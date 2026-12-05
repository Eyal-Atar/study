import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../test/axe'
import { DayButton } from './DayButton'
import { Rule } from './Rule'

// One day of the calendar's strip (W04 Task 12), in the values of the canvas (Calendar.dc.html).

const dot = (button: HTMLElement) => button.querySelector('.size-1\\.5') as HTMLElement

describe('DayButton', () => {
  it('is a 68px button with corners of 20: the letter, the number and a dot of 6', () => {
    render(<DayButton letter="F" day={4} selected={false} name="Friday 4" onPress={() => undefined} />)
    const button = screen.getByRole('button', { name: 'Friday 4' })
    expect(button).toHaveClass('wn-focus', 'flex', 'h-17', 'flex-col', 'items-center', 'justify-center', 'gap-0.75', 'rounded-[1.25rem]')
    expect(button).toHaveClass('data-[pressed]:opacity-85')
    expect(screen.getByText('F')).toHaveClass('text-wn-caption', 'font-semibold')
    expect(screen.getByText('4')).toHaveClass('text-wn-lead-sm', 'font-semibold', 'tabular-nums')
    expect(dot(button)).toHaveClass('size-1.5', 'rounded-full')
    expect(dot(button)).toHaveAttribute('aria-hidden', 'true')
  })

  it('the chosen day is white on ink and pressed; the others are see-through, in the text colour', () => {
    render(
      <>
        <DayButton letter="F" day={4} selected name="chosen" onPress={() => undefined} />
        <DayButton letter="S" day={5} selected={false} name="other" onPress={() => undefined} />
      </>,
    )
    const chosen = screen.getByRole('button', { name: 'chosen' })
    expect(chosen).toHaveClass('bg-wn-ink', 'text-wn-white')
    expect(chosen).toHaveAttribute('aria-pressed', 'true')
    const other = screen.getByRole('button', { name: 'other' })
    expect(other).toHaveClass('text-wn-ink')
    expect(other).not.toHaveClass('bg-wn-ink')
    expect(other).toHaveAttribute('aria-pressed', 'false')
  })

  it('with no dot the place of the dot is kept, see-through', () => {
    render(<DayButton letter="S" day={5} selected={false} name="5" onPress={() => undefined} />)
    const mark = dot(screen.getByRole('button'))
    expect(mark).toHaveClass('size-1.5')
    expect(mark.className).not.toMatch(/bg-wn-/)
  })

  it('a day that is all done has an ink dot, white when the day is the chosen one', () => {
    render(
      <>
        <DayButton letter="M" day={30} selected={false} dot="done" name="other" onPress={() => undefined} />
        <DayButton letter="T" day={1} selected dot="done" name="chosen" onPress={() => undefined} />
      </>,
    )
    expect(dot(screen.getByRole('button', { name: 'other' }))).toHaveClass('bg-wn-ink')
    expect(dot(screen.getByRole('button', { name: 'chosen' }))).toHaveClass('bg-wn-white')
  })

  it('today has a lime dot when it is the chosen day', () => {
    render(<DayButton letter="F" day={4} selected dot="today" name="chosen" onPress={() => undefined} />)
    const mark = dot(screen.getByRole('button', { name: 'chosen' }))
    expect(mark).toHaveClass('bg-wn-lime')
    expect(mark.className).not.toMatch(/\bborder/)
  })

  // Lime on the page is about 1.2:1 and cannot be seen. So today, when another day is chosen, is a
  // ring in ink of the same 6px: hollow, where the dot of a day that is all done is full.
  it('today has a hollow ring in ink when another day is chosen', () => {
    render(<DayButton letter="F" day={4} selected={false} dot="today" name="other" onPress={() => undefined} />)
    const mark = dot(screen.getByRole('button', { name: 'other' }))
    expect(mark).toHaveClass('size-1.5', 'rounded-full', 'border-[1.5px]', 'border-current', 'text-wn-ink')
    expect(mark.className).not.toMatch(/\bbg-/)
  })

  it('is named by words of its own, with no aria-label: the letter and the number are for the eye alone', () => {
    render(<DayButton letter="F" day={4} selected dot="done" name="Today, 4, all done" onPress={() => undefined} />)
    const button = screen.getByRole('button', { name: 'Today, 4, all done' })
    expect(button).not.toHaveAttribute('aria-label')
    expect(screen.getByText('F')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByText('4')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByText('Today, 4, all done')).toHaveClass('sr-only')
  })

  it('tells of a press', async () => {
    const onPress = vi.fn()
    render(<DayButton letter="F" day={4} selected={false} name="4" onPress={onPress} />)
    await userEvent.click(screen.getByRole('button', { name: '4' }))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('has no axe violation', async () => {
    const { container } = render(<DayButton letter="F" day={4} selected dot="today" name="Today, 4, all done" onPress={() => undefined} />)
    await expectNoAxeViolations(container, { fragment: true })
  })
})

describe('Rule', () => {
  it('is a line of 1px in the line colour, that says nothing', () => {
    const { container } = render(<Rule className="flex-1" />)
    expect(container.firstElementChild).toHaveClass('h-px', 'bg-wn-line', 'flex-1')
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  })
})
