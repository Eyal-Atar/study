import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Surface, useSurface } from './Surface'

function Tone({ id }: { id: string }) {
  return <span data-testid={id}>{useSurface()}</span>
}

describe('Surface', () => {
  it('blue paints the background and the text, and sets a white focus ring', () => {
    render(<Surface tone="blue">x</Surface>)
    const el = screen.getByText('x')
    expect(el.tagName).toBe('DIV')
    expect(el).toHaveClass('bg-wn-blue', 'text-wn-white', 'font-wn-sans')
    expect(el.style.getPropertyValue('--wn-focus')).toBe('var(--color-wn-white)')
  })

  it('lime sets an ink focus ring', () => {
    render(<Surface tone="lime">x</Surface>)
    const el = screen.getByText('x')
    expect(el).toHaveClass('bg-wn-lime', 'text-wn-ink')
    expect(el.style.getPropertyValue('--wn-focus')).toBe('var(--color-wn-ink)')
  })

  it('as changes the tag and className is added', () => {
    render(
      <Surface tone="ink" as="section" className="p-6">
        x
      </Surface>,
    )
    const el = screen.getByText('x')
    expect(el.tagName).toBe('SECTION')
    expect(el).toHaveClass('bg-wn-ink', 'text-wn-white', 'p-6')
  })

  it('useSurface gives the nearest surface, and bg with none', () => {
    render(
      <>
        <Tone id="none" />
        <Surface tone="blue">
          <Tone id="outer" />
          <Surface tone="lime">
            <Tone id="inner" />
          </Surface>
        </Surface>
      </>,
    )
    expect(screen.getByTestId('none')).toHaveTextContent('bg')
    expect(screen.getByTestId('outer')).toHaveTextContent('blue')
    expect(screen.getByTestId('inner')).toHaveTextContent('lime')
  })
})
