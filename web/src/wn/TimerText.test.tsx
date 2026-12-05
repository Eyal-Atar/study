import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Surface } from './Surface'
import { SURFACES, TEXT, TIMER, type SurfaceTone } from './surfaces'
import { TimerText } from './TimerText'

// The clock of the focus screen (W04 Task 10): the one lime text of the kit, on ink alone.

const clock = (container: HTMLElement) => container.querySelector('[data-wn-timer]') as HTMLElement

describe('TimerText', () => {
  it('is lime on ink, in the display face at 112px, with digits of one width', () => {
    const { container } = render(
      <Surface tone="ink">
        <TimerText>45:00</TimerText>
      </Surface>,
    )
    expect(TIMER).toBe('lime')
    expect(clock(container)).toHaveClass('text-wn-lime', 'font-wn-display', 'font-semibold', 'tabular-nums', 'text-wn-timer')
    expect(clock(container)).not.toHaveClass('text-wn-timer-sm')
    // The one arbitrary class of the kit's type: the canvas draws the clock at -0.04em.
    expect(clock(container)).toHaveClass('tracking-[-0.04em]')
  })

  it('keeps its digits left to right, and out of a screen reader that would hear them every second', () => {
    const { container } = render(
      <div dir="rtl">
        <Surface tone="ink">
          <TimerText>45:00</TimerText>
        </Surface>
      </div>,
    )
    const digits = clock(container).firstElementChild
    expect(digits).toHaveTextContent('45:00')
    expect(digits).toHaveAttribute('dir', 'ltr')
    expect(digits).toHaveAttribute('aria-hidden', 'true')
  })

  it('from an hour, three characters longer, it is drawn at 88px', () => {
    const { container } = render(
      <Surface tone="ink">
        <TimerText>1:30:00</TimerText>
      </Surface>,
    )
    expect(clock(container)).toHaveClass('text-wn-timer-sm')
    expect(clock(container)).not.toHaveClass('text-wn-timer')
  })

  it.each(['bg', 'surface', 'white', 'lime', 'lilac', 'coral', 'blue'] as SurfaceTone[])('on %s it is the text colour of the surface, never lime', (tone) => {
    const { container } = render(
      <Surface tone={tone}>
        <TimerText>45:00</TimerText>
      </Surface>,
    )
    expect(clock(container)).not.toHaveClass(TEXT[TIMER])
    expect(clock(container).closest(`.${TEXT[SURFACES[tone].text]}`)).not.toBeNull()
  })
})
