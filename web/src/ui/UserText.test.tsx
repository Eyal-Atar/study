import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isolate } from '../i18n/bidi'
import { UserText } from './UserText'

const HEBREW = 'חדו״א 1 (מועד ב׳)'
const MIXED = 'למידה: גרפים ו-BFS'

describe('UserText', () => {
  it('is an isolated inline element with a direction of its own', () => {
    render(<UserText>{HEBREW}</UserText>)
    const el = screen.getByText(HEBREW)
    expect(el.tagName).toBe('BDI')
    expect(el).toHaveAttribute('dir', 'auto')
    expect(el).not.toHaveClass('block')
  })

  it('keeps English and mixed content as it was typed', () => {
    render(
      <p>
        <UserText>{MIXED}</UserText>
        <UserText>Linear Algebra 2</UserText>
      </p>,
    )
    expect(screen.getByText(MIXED)).toHaveAttribute('dir', 'auto')
    expect(screen.getByText('Linear Algebra 2')).toHaveAttribute('dir', 'auto')
  })

  it('truncate is a block that cuts the end of the text and stays on the interface edge', () => {
    render(<UserText truncate>{HEBREW}</UserText>)
    const el = screen.getByText(HEBREW)
    expect(el).toHaveAttribute('dir', 'auto')
    expect(el).toHaveClass('user-text-truncate')
  })

  it('without layout (jsdom) truncate shows the whole name, with nothing hidden or added', () => {
    const { container } = render(<UserText truncate>{MIXED}</UserText>)
    const el = screen.getByText(MIXED)
    expect(el).not.toHaveAttribute('aria-hidden')
    expect(el).not.toHaveAttribute('title')
    expect(el.textContent).toBe(MIXED)
    expect(container.childNodes).toHaveLength(1)
    expect(container.querySelector('.sr-only')).toBeNull()
  })

  describe('measuring', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    it('a hundred truncated names share one ResizeObserver', () => {
      let made = 0
      const observed = new Set<Element>()
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor() {
            made += 1
          }
          observe(el: Element) {
            observed.add(el)
          }
          unobserve(el: Element) {
            observed.delete(el)
          }
          disconnect() {
            observed.clear()
          }
        },
      )
      const { unmount } = render(
        <ul>
          {Array.from({ length: 100 }, (_, i) => (
            <li key={i}>
              <UserText truncate>{`${MIXED} ${String(i)}`}</UserText>
            </li>
          ))}
        </ul>,
      )
      expect(made).toBe(1)
      expect(observed.size).toBe(100)
      unmount()
      expect(observed.size).toBe(0)
    })

    it('cuts a mixed name on its characters, hides the cut and keeps the whole name for a screen reader', () => {
      let report: ((entries: { target: Element; contentRect: { width: number } }[]) => void) | undefined
      let target: Element | undefined
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: typeof report) {
            report = callback
          }
          observe(el: Element) {
            target = el
          }
          unobserve() {}
          disconnect() {}
        },
      )
      // Every code unit is 10px wide.
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        font: '',
        measureText: (s: string) => ({ width: s.length * 10 }),
      } as unknown as CanvasRenderingContext2D)
      const NAME = 'תרגול: malloc ו-free'
      const { container } = render(<UserText truncate>{NAME}</UserText>)
      const shown = container.querySelector('[data-user-text]')
      expect(shown).toBe(target)

      act(() => {
        report?.([{ target: shown as Element, contentRect: { width: 111 } }])
      })
      expect(shown).toHaveAttribute('aria-hidden', 'true')
      expect(shown).toHaveAttribute('title', NAME)
      expect(shown?.querySelector('[data-cut]')).toHaveAttribute('data-cut', 'תרגול: mal…')
      expect(container.querySelector('.sr-only')).toHaveTextContent(NAME)

      // Room for the whole name again: as it was, with nothing added.
      act(() => {
        report?.([{ target: shown as Element, contentRect: { width: 400 } }])
      })
      expect(shown).not.toHaveAttribute('aria-hidden')
      expect(shown).not.toHaveAttribute('title')
      expect(shown?.textContent).toBe(NAME)
      expect(container.querySelector('.sr-only')).toBeNull()
    })
  })

  it('prose is a block aligned by its own direction', () => {
    render(<UserText prose>{HEBREW}</UserText>)
    const el = screen.getByText(HEBREW)
    expect(el).toHaveAttribute('dir', 'auto')
    expect(el).toHaveClass('block', 'text-start')
  })

  it('takes the element, the id and extra classes of its place', () => {
    render(
      <UserText as="h3" id="title" className="font-semibold">
        {HEBREW}
      </UserText>,
    )
    const el = screen.getByRole('heading', { level: 3 })
    expect(el).toHaveAttribute('id', 'title')
    expect(el).toHaveAttribute('dir', 'auto')
    expect(el).toHaveClass('font-semibold')
  })
})

describe('isolate', () => {
  it('wraps a name in First Strong Isolate and Pop Directional Isolate', () => {
    expect(isolate(HEBREW)).toBe(`⁨${HEBREW}⁩`)
  })
})
