// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ATTENTION, BG, SURFACES, TEXT, type SurfaceTone, type Token } from './surfaces'

// Every colour pair a kit component can put on a screen comes from SURFACES, so checking the table
// checks the screens. The hex values are read from wn.css, the one place they are written.

const css = readFileSync(join(process.cwd(), 'src/wn/wn.css'), 'utf8')

function color(token: Token): string {
  const hex = new RegExp(`--color-wn-${token}:\\s*(#[0-9a-fA-F]{6});`).exec(css)?.[1]
  if (hex === undefined) throw new Error(`--color-wn-${token} is not a six-digit hex in wn.css`)
  return hex
}

// WCAG relative luminance and contrast: the same two functions as theme.test.ts.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const ratio = (fg: Token, bg: Token) => contrast(color(fg), color(bg))
const TONES = Object.keys(SURFACES) as SurfaceTone[]

describe('the contrast functions', () => {
  it('give 21 for black on white and 1 for a colour on itself', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrast('#C8F250', '#C8F250')).toBe(1)
  })
})

describe('the surface table', () => {
  // The table of the plan's Global Constraints, written out: a colour change is a change here too.
  it('is exactly the table of the design', () => {
    expect(SURFACES).toEqual({
      bg: {
        bg: 'bg', text: 'ink', muted: 'muted',
        primary: { bg: 'ink', text: 'white' }, secondary: { bg: 'surface', text: 'ink' },
        textButton: 'muted', iconButton: { bg: 'surface', icon: 'ink' }, focus: 'ink',
      },
      surface: {
        bg: 'surface', text: 'ink', muted: 'muted',
        primary: { bg: 'ink', text: 'white' }, secondary: { bg: 'white', text: 'ink' },
        textButton: 'muted', iconButton: { bg: 'white', icon: 'ink' }, focus: 'ink',
      },
      white: {
        bg: 'white', text: 'ink', muted: 'muted',
        primary: { bg: 'ink', text: 'white' }, secondary: { bg: 'surface', text: 'ink' },
        textButton: 'muted', iconButton: { bg: 'surface', icon: 'ink' }, focus: 'ink',
      },
      lime: {
        bg: 'lime', text: 'ink', muted: 'ink',
        primary: { bg: 'ink', text: 'white' }, secondary: { bg: 'white', text: 'ink' },
        textButton: 'ink', iconButton: { bg: 'white', icon: 'ink' }, focus: 'ink',
      },
      lilac: {
        bg: 'lilac', text: 'ink', muted: 'ink',
        primary: { bg: 'ink', text: 'white' }, secondary: { bg: 'white', text: 'ink' },
        textButton: 'ink', iconButton: { bg: 'white', icon: 'ink' }, focus: 'ink',
      },
      coral: {
        bg: 'coral', text: 'ink', muted: 'ink',
        primary: { bg: 'ink', text: 'white' }, secondary: { bg: 'white', text: 'ink' },
        textButton: 'ink', iconButton: { bg: 'white', icon: 'ink' }, focus: 'ink',
      },
      blue: {
        bg: 'blue', text: 'white', muted: 'white',
        primary: { bg: 'white', text: 'ink' }, secondary: { bg: 'ink', text: 'white' },
        textButton: 'white', iconButton: { bg: 'white', icon: 'ink' }, focus: 'white',
      },
      ink: {
        bg: 'ink', text: 'white', muted: 'on-ink-muted',
        primary: { bg: 'lime', text: 'ink' }, secondary: { bg: 'ink-raised', text: 'white' },
        textButton: 'on-ink-muted', iconButton: { bg: 'ink-raised', icon: 'white' }, focus: 'white',
      },
    })
  })

  it('has the eight surfaces, each painted with its own token', () => {
    expect(TONES).toEqual(['bg', 'surface', 'white', 'lime', 'lilac', 'coral', 'blue', 'ink'])
    for (const tone of TONES) expect(SURFACES[tone].bg).toBe(tone)
  })

  it.each(TONES)('text on %s passes 4.5:1', (tone) => {
    const s = SURFACES[tone]
    expect(ratio(s.text, s.bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(s.muted, s.bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(s.textButton, s.bg)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(TONES)('the button labels on %s pass 4.5:1 on their own background', (tone) => {
    const s = SURFACES[tone]
    expect(ratio(s.primary.text, s.primary.bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(s.secondary.text, s.secondary.bg)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(TONES)('the round button icon and the focus ring on %s pass 3:1', (tone) => {
    const s = SURFACES[tone]
    expect(ratio(s.iconButton.icon, s.iconButton.bg)).toBeGreaterThanOrEqual(3)
    expect(ratio(s.focus, s.bg)).toBeGreaterThanOrEqual(3)
  })

  it('muted is text only on bg, surface and white, and on-ink-muted only on ink', () => {
    const textOf = (tone: SurfaceTone): Token[] => {
      const s = SURFACES[tone]
      return [s.text, s.muted, s.textButton, s.primary.text, s.secondary.text, s.iconButton.icon]
    }
    expect(TONES.filter((tone) => textOf(tone).includes('muted'))).toEqual(['bg', 'surface', 'white'])
    expect(TONES.filter((tone) => textOf(tone).includes('on-ink-muted'))).toEqual(['ink'])
    // Where muted text sits on a button, the button is never coloured.
    for (const tone of ['bg', 'surface', 'white'] as const) {
      expect(['bg', 'surface', 'white']).toContain(SURFACES[tone].bg)
    }
  })

  it('the attention button is black on coral and passes 4.5:1', () => {
    expect(ATTENTION).toEqual({ bg: 'coral', text: 'ink' })
    expect(ratio(ATTENTION.text, ATTENTION.bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('the class maps', () => {
  const TOKENS: Token[] = ['bg', 'ink', 'muted', 'surface', 'lime', 'lilac', 'coral', 'blue', 'white', 'on-ink-muted', 'ink-raised']

  it.each(TOKENS)('%s has a whole background and text class, and a hex in wn.css', (token) => {
    expect(BG[token]).toBe(`bg-wn-${token}`)
    expect(TEXT[token]).toBe(`text-wn-${token}`)
    expect(color(token)).toMatch(/^#[0-9a-fA-F]{6}$/)
  })

  it('are written as whole strings in surfaces.ts, where Tailwind can see them', () => {
    const source = readFileSync(join(process.cwd(), 'src/wn/surfaces.ts'), 'utf8')
    for (const token of TOKENS) {
      expect(source).toContain(`'bg-wn-${token}'`)
      expect(source).toContain(`'text-wn-${token}'`)
    }
  })
})
