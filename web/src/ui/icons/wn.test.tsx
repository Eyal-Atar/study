import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import * as glyphs from './glyphs'
import { DRAWN_ICONS, WN_ICONS, WnArrowIcon, WnBackIcon, WnCheckIcon } from './index'

interface ShapeSpec {
  tag: string
  attrs: Record<string, string>
}

/** The line-icon shapes of the canvas, copied from the brief, element by element. */
const EXPECTED: Record<string, { directional: boolean; shapes: ShapeSpec[] }> = {
  WnArrowIcon: {
    directional: true,
    shapes: [{ tag: 'path', attrs: { d: 'M5 12h14M13 6l6 6-6 6' } }],
  },
  WnBackIcon: {
    directional: true,
    shapes: [{ tag: 'path', attrs: { d: 'M19 12H5M11 6l-6 6 6 6' } }],
  },
  WnCheckIcon: {
    directional: false,
    shapes: [{ tag: 'path', attrs: { d: 'M5 12.5l4.5 4.5L19 7.5' } }],
  },
  WnPlusIcon: {
    directional: false,
    shapes: [{ tag: 'path', attrs: { d: 'M12 5v14M5 12h14' } }],
  },
  WnMicIcon: {
    directional: false,
    shapes: [
      { tag: 'rect', attrs: { x: '9', y: '3', width: '6', height: '11', rx: '3' } },
      { tag: 'path', attrs: { d: 'M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21' } },
    ],
  },
  WnCameraIcon: {
    directional: false,
    shapes: [
      { tag: 'path', attrs: { d: 'M4 8h3l2-3h6l2 3h3v11H4z' } },
      { tag: 'circle', attrs: { cx: '12', cy: '13', r: '3.5' } },
    ],
  },
  WnPhotoIcon: {
    directional: false,
    shapes: [
      { tag: 'rect', attrs: { x: '3', y: '5', width: '18', height: '14', rx: '3' } },
      { tag: 'circle', attrs: { cx: '9', cy: '10.5', r: '1.6' } },
      { tag: 'path', attrs: { d: 'M21 15l-4.5-4.5L8 19' } },
    ],
  },
  WnPencilIcon: {
    directional: false,
    shapes: [{ tag: 'path', attrs: { d: 'M4 20h4l10.5-10.5a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4' } }],
  },
  WnRefreshIcon: {
    directional: false,
    shapes: [
      {
        tag: 'path',
        attrs: { d: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5' },
      },
    ],
  },
  WnSunIcon: {
    directional: false,
    shapes: [
      {
        tag: 'path',
        attrs: {
          d: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19',
        },
      },
    ],
  },
  WnClockIcon: {
    directional: false,
    shapes: [{ tag: 'path', attrs: { d: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2' } }],
  },
  WnLinkIcon: {
    directional: false,
    shapes: [
      {
        tag: 'path',
        attrs: {
          d: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
        },
      },
    ],
  },
  WnReturnIcon: {
    directional: false,
    shapes: [{ tag: 'path', attrs: { d: 'M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5' } }],
  },
}

const NAMES = Object.keys(EXPECTED)
const ICONS = Object.entries(WN_ICONS)

function svgOf(container: HTMLElement): SVGSVGElement {
  const svg = container.querySelector('svg')
  if (!svg) throw new Error('no svg')
  return svg
}

function shapesOf(svg: SVGSVGElement): ShapeSpec[] {
  return Array.from(svg.children).map((el) => ({
    tag: el.tagName.toLowerCase(),
    attrs: Object.fromEntries(Array.from(el.attributes).map((a) => [a.name, a.value])),
  }))
}

describe('the canvas line icon set (WN_ICONS)', () => {
  it('holds exactly the thirteen icons of the canvas, by name', () => {
    expect(Object.keys(WN_ICONS).sort()).toEqual([...NAMES].sort())
    expect(ICONS).toHaveLength(13)
  })

  it('leaves the older set untouched (21 icons, the garden icons gone)', () => {
    expect(Object.keys(DRAWN_ICONS)).toHaveLength(21)
    for (const name of NAMES) expect(DRAWN_ICONS).not.toHaveProperty(name)
  })

  it('has no name that glyphs.ts (lucide) also exports', () => {
    const glyphNames = new Set(Object.keys(glyphs))
    for (const name of NAMES) expect(glyphNames.has(name)).toBe(false)
  })

  describe.each(NAMES)('%s', (name) => {
    const Icon = WN_ICONS[name] as (typeof WN_ICONS)[string]
    const spec = EXPECTED[name] as (typeof EXPECTED)[string]

    it('draws on the 24 grid with the canvas line, in the current colour', () => {
      const { container } = render(<Icon />)
      const svg = svgOf(container)
      expect(svg).toHaveAttribute('viewBox', '0 0 24 24')
      expect(svg).toHaveAttribute('fill', 'none')
      expect(svg).toHaveAttribute('stroke', 'currentColor')
      expect(svg).toHaveAttribute('stroke-linecap', 'round')
      expect(svg).toHaveAttribute('stroke-linejoin', 'round')
      expect(svg).toHaveAttribute('focusable', 'false')
    })

    it('is 20px with a 2.2 stroke by default, and takes the size and stroke it is given', () => {
      const { container, rerender } = render(<Icon />)
      expect(svgOf(container)).toHaveAttribute('width', '20')
      expect(svgOf(container)).toHaveAttribute('height', '20')
      expect(svgOf(container)).toHaveAttribute('stroke-width', '2.2')
      rerender(<Icon size={32} strokeWidth={1.5} />)
      expect(svgOf(container)).toHaveAttribute('width', '32')
      expect(svgOf(container)).toHaveAttribute('height', '32')
      expect(svgOf(container)).toHaveAttribute('stroke-width', '1.5')
    })

    it('has no paper layer and no fixed colour anywhere in its markup', () => {
      const { container } = render(<Icon />)
      const markup = container.innerHTML
      expect(markup).not.toContain('#')
      expect(markup).not.toContain('rgb')
      expect(markup).not.toMatch(/hsl\(|oklch\(/)
      expect(markup).not.toContain('fill-opacity')
      for (const node of container.querySelectorAll('[fill], [stroke]')) {
        for (const attribute of ['fill', 'stroke']) {
          const value = node.getAttribute(attribute)
          if (value !== null) expect(['currentColor', 'none']).toContain(value)
        }
      }
    })

    it('draws exactly the shapes of the canvas, with the same attributes', () => {
      const { container } = render(<Icon />)
      expect(shapesOf(svgOf(container))).toEqual(spec.shapes)
    })

    it('is hidden from assistive technology when it has no label', () => {
      const { container } = render(<Icon />)
      const svg = svgOf(container)
      expect(svg).toHaveAttribute('aria-hidden', 'true')
      expect(svg).not.toHaveAttribute('role')
      expect(svg).not.toHaveAttribute('aria-label')
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
    })

    it('is an image with an accessible name when it has a label', () => {
      const { container } = render(<Icon label="Label" />)
      const svg = svgOf(container)
      expect(screen.getByRole('img', { name: 'Label' })).toBe(svg)
      expect(svg).not.toHaveAttribute('aria-hidden')
    })

    it('passes its class name through', () => {
      const { container } = render(<Icon className="text-wn-ink" />)
      expect(svgOf(container)).toHaveClass('text-wn-ink')
    })

    it(spec.directional ? 'flips in RTL' : 'does not flip in RTL', () => {
      const { container } = render(<Icon />)
      if (spec.directional) expect(svgOf(container)).toHaveClass('rtl:-scale-x-100')
      else expect(svgOf(container).getAttribute('class') ?? '').not.toContain('rtl:-scale-x-100')
    })
  })

  it('keeps the RTL flip class in front of a class name the caller passes', () => {
    const { container } = render(<WnArrowIcon className="text-wn-ink" />)
    expect(svgOf(container)).toHaveClass('rtl:-scale-x-100')
    expect(svgOf(container)).toHaveClass('text-wn-ink')
  })

  it('exports the directional and plain icons by name from the barrel', () => {
    expect(WnBackIcon).toBe(WN_ICONS['WnBackIcon'])
    expect(WnCheckIcon).toBe(WN_ICONS['WnCheckIcon'])
  })
})
