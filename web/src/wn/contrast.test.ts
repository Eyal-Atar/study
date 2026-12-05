// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ATTENTION,
  BURST,
  BG,
  CARD_CIRCLES,
  CHIP,
  CHIP_QUIET,
  DAY_BUTTON,
  DAY_MARK_SURFACES,
  DOTS,
  FOCUS_VAR,
  NOW_LINE,
  ROW_CHECK,
  SURFACES,
  TEXT,
  TILE_TONES,
  TIMER,
  TOGGLE,
  type CardTone,
  type SurfaceTone,
  type TileTone,
  type Token,
} from './surfaces'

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
  })

  // The surface check above looks at the surface under the text. A label sits on its own button,
  // a chip on its own pill, so the same rule is checked against that background.
  it('a grey sits only on the backgrounds that can carry it, on a button, a chip and a toggle too', () => {
    const pairs: { name: string; bg: Token; text: Token }[] = [
      ...TONES.flatMap((tone) => {
        const s = SURFACES[tone]
        return [
          { name: `text on ${tone}`, bg: s.bg, text: s.text },
          { name: `muted on ${tone}`, bg: s.bg, text: s.muted },
          { name: `text button on ${tone}`, bg: s.bg, text: s.textButton },
          { name: `primary on ${tone}`, ...s.primary },
          { name: `secondary on ${tone}`, ...s.secondary },
          { name: `round button on ${tone}`, bg: s.iconButton.bg, text: s.iconButton.icon },
          { name: `chip on ${tone}`, ...CHIP[tone] },
        ]
      }),
      { name: 'attention', ...ATTENTION },
      ...Object.entries(CHIP_QUIET).map(([tone, chip]) => ({ name: `quiet chip on ${tone}`, ...chip })),
      { name: 'toggle, chosen', ...TOGGLE.selected },
      { name: 'toggle, rest', bg: TOGGLE.track, text: TOGGLE.rest },
    ]
    const allowed = (pair: { bg: Token; text: Token }) =>
      pair.text === 'muted' ? ['bg', 'surface', 'white'].includes(pair.bg) : pair.text === 'on-ink-muted' ? pair.bg === 'ink' : true
    expect(pairs.filter((pair) => !allowed(pair)).map((pair) => pair.name)).toEqual([])
    // The check can fail: grey on a colour is refused.
    expect(allowed({ bg: 'lime', text: 'muted' })).toBe(false)
    expect(allowed({ bg: 'ink-raised', text: 'on-ink-muted' })).toBe(false)
  })

  it('the attention button is black on coral and passes 4.5:1', () => {
    expect(ATTENTION).toEqual({ bg: 'coral', text: 'ink' })
    expect(ratio(ATTENTION.text, ATTENTION.bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('the decoration circles of the next card', () => {
  const CARD_TONES = Object.keys(CARD_CIRCLES) as CardTone[]

  it('are the circles of the canvas', () => {
    expect(CARD_CIRCLES).toEqual({
      lime: [
        { color: 'lilac', className: '-end-20 -top-20 size-62.5' },
        { color: 'coral', className: '-start-17.5 top-37.5 size-37.5' },
      ],
      coral: [
        { color: 'lime', className: '-end-22.5 -top-22.5 size-62.5' },
        { color: 'lilac', className: '-start-15 top-42.5 size-32.5' },
      ],
      blue: [{ color: 'lime', className: '-end-20 -top-20 size-62.5', clearOfText: true }],
    })
  })

  it.each(CARD_TONES)('on the %s card each circle passes 4.5:1 against the text, or is kept clear of it', (tone) => {
    for (const circle of CARD_CIRCLES[tone]) {
      if (circle.clearOfText === true) continue
      expect(ratio(SURFACES[tone].text, circle.color), circle.color).toBeGreaterThanOrEqual(4.5)
      expect(ratio(SURFACES[tone].muted, circle.color), circle.color).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('the one circle kept clear of text is the lime on the blue card, which white text cannot cross', () => {
    const clear = CARD_TONES.flatMap((tone) =>
      CARD_CIRCLES[tone].filter((circle) => circle.clearOfText === true).map((circle) => `${circle.color} on ${tone}`),
    )
    expect(clear).toEqual(['lime on blue'])
    expect(ratio(SURFACES.blue.text, 'lime')).toBeLessThan(4.5)
  })

  it('a circle is never the colour of its card', () => {
    for (const tone of CARD_TONES) for (const circle of CARD_CIRCLES[tone]) expect(circle.color).not.toBe(tone)
  })
})

describe('the status chip', () => {
  it('is white on ink everywhere, and white on raised ink on ink', () => {
    for (const tone of TONES) {
      expect(CHIP[tone]).toEqual(tone === 'ink' ? { bg: 'ink-raised', text: 'white' } : { bg: 'ink', text: 'white' })
    }
  })

  it.each(TONES)('on %s its text passes 4.5:1', (tone) => {
    expect(ratio(CHIP[tone].text, CHIP[tone].bg)).toBeGreaterThanOrEqual(4.5)
  })

  it('quiet is muted on the surface grey, on bg and white alone, and passes 4.5:1', () => {
    expect(CHIP_QUIET).toEqual({
      bg: { bg: 'surface', text: 'muted' },
      white: { bg: 'surface', text: 'muted' },
    })
    for (const chip of Object.values(CHIP_QUIET)) expect(ratio(chip.text, chip.bg)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('the segmented toggle', () => {
  it('is white on ink for the chosen option and muted on the surface grey for the rest', () => {
    expect(TOGGLE).toEqual({ track: 'surface', selected: { bg: 'ink', text: 'white' }, rest: 'muted' })
    expect(ratio(TOGGLE.selected.text, TOGGLE.selected.bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(TOGGLE.rest, TOGGLE.track)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('the list row', () => {
  it('text and muted text pass 4.5:1 on the surface grey', () => {
    expect(ratio(SURFACES.surface.text, SURFACES.surface.bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(SURFACES.surface.muted, SURFACES.surface.bg)).toBeGreaterThanOrEqual(4.5)
  })

  it('the check is ink on a lime circle and passes 3:1', () => {
    expect(ROW_CHECK).toEqual({ bg: 'lime', icon: 'ink' })
    expect(ratio(ROW_CHECK.icon, ROW_CHECK.bg)).toBeGreaterThanOrEqual(3)
  })
})

describe('the notification card', () => {
  const TILES = Object.keys(TILE_TONES) as TileTone[]

  it('text and muted text pass 4.5:1 on white', () => {
    expect(ratio(SURFACES.white.text, SURFACES.white.bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(SURFACES.white.muted, SURFACES.white.bg)).toBeGreaterThanOrEqual(4.5)
  })

  it('has the five tiles of the canvas', () => {
    expect(TILE_TONES).toEqual({
      lime: { bg: 'lime', icon: 'ink' },
      coral: { bg: 'coral', icon: 'ink' },
      lilac: { bg: 'lilac', icon: 'ink' },
      blue: { bg: 'blue', icon: 'white' },
      ink: { bg: 'ink', icon: 'lime' },
    })
  })

  it.each(TILES)('the icon on the %s tile passes 3:1', (tile) => {
    expect(ratio(TILE_TONES[tile].icon, TILE_TONES[tile].bg)).toBeGreaterThanOrEqual(3)
  })
})

// W04: #C9C9C4 marks a dot or a ring. On the page it is 1.6:1, so no table may hand it to a text, an
// icon or a focus ring, and none may put a text on it.
describe('the faint decoration colour', () => {
  const pairs: { name: string; bg: Token; fg: Token }[] = [
    ...TONES.flatMap((tone) => {
      const s = SURFACES[tone]
      return [
        { name: `text on ${tone}`, bg: s.bg, fg: s.text },
        { name: `muted on ${tone}`, bg: s.bg, fg: s.muted },
        { name: `text button on ${tone}`, bg: s.bg, fg: s.textButton },
        { name: `focus on ${tone}`, bg: s.bg, fg: s.focus },
        { name: `primary on ${tone}`, bg: s.primary.bg, fg: s.primary.text },
        { name: `secondary on ${tone}`, bg: s.secondary.bg, fg: s.secondary.text },
        { name: `round button on ${tone}`, bg: s.iconButton.bg, fg: s.iconButton.icon },
        { name: `chip on ${tone}`, bg: CHIP[tone].bg, fg: CHIP[tone].text },
      ]
    }),
    { name: 'attention', bg: ATTENTION.bg, fg: ATTENTION.text },
    ...Object.entries(CHIP_QUIET).map(([tone, chip]) => ({ name: `quiet chip on ${tone}`, bg: chip.bg, fg: chip.text })),
    { name: 'toggle, chosen', bg: TOGGLE.selected.bg, fg: TOGGLE.selected.text },
    { name: 'toggle, rest', bg: TOGGLE.track, fg: TOGGLE.rest },
    { name: 'row check', bg: ROW_CHECK.bg, fg: ROW_CHECK.icon },
    ...Object.entries(TILE_TONES).map(([tile, colors]) => ({ name: `${tile} tile`, bg: colors.bg, fg: colors.icon })),
  ]
  const usesFaint = (pair: { bg: Token; fg: Token }) => pair.fg === 'faint' || pair.bg === 'faint'

  it('is in no pair of a text, an icon or a focus ring with its background', () => {
    expect(pairs.length).toBeGreaterThan(70)
    expect(pairs.filter(usesFaint).map((pair) => pair.name)).toEqual([])
    // The check can fail.
    expect(usesFaint({ bg: 'bg', fg: 'faint' })).toBe(true)
    expect(usesFaint({ bg: 'faint', fg: 'ink' })).toBe(true)
  })

  it('could not be text: it fails 3:1 on every light surface', () => {
    for (const tone of ['bg', 'surface', 'white'] as const) expect(ratio('faint', tone), tone).toBeLessThan(3)
  })

  it('is no circle of the next card, which text crosses', () => {
    for (const circles of Object.values(CARD_CIRCLES)) for (const circle of circles) expect(circle.color).not.toBe('faint')
  })
})

// W04: the dots of a day are a graphic, not a text. The current one carries the meaning, so it passes
// 3:1 on its surface and against the others; the others are decoration and need only be seen.
describe('the day dots', () => {
  it('are ink among faint on the light surfaces, and keep to the text colour of every other surface', () => {
    expect(DOTS).toEqual({
      bg: { current: 'ink', rest: 'faint' },
      surface: { current: 'ink', rest: 'faint' },
      white: { current: 'ink', rest: 'faint' },
      lime: { current: 'ink', rest: 'white' },
      lilac: { current: 'ink', rest: 'white' },
      coral: { current: 'ink', rest: 'white' },
      blue: { current: 'white', rest: 'ink' },
      ink: { current: 'white', rest: 'muted' },
    })
  })

  it.each(TONES)('on %s the current dot is the text colour of the surface and passes 3:1', (tone) => {
    expect(DOTS[tone].current).toBe(SURFACES[tone].text)
    expect(ratio(DOTS[tone].current, SURFACES[tone].bg)).toBeGreaterThanOrEqual(3)
  })

  it.each(TONES)('on %s the current dot is told from the others by colour too (3:1), and the others are seen', (tone) => {
    expect(ratio(DOTS[tone].current, DOTS[tone].rest)).toBeGreaterThanOrEqual(3)
    expect(DOTS[tone].rest).not.toBe(SURFACES[tone].bg)
    expect(ratio(DOTS[tone].rest, SURFACES[tone].bg)).toBeGreaterThanOrEqual(1.25)
  })

  it('faint is a dot on the light surfaces alone', () => {
    const withFaint = TONES.filter((tone) => DOTS[tone].rest === 'faint' || DOTS[tone].current === 'faint')
    expect(withFaint).toEqual(['bg', 'surface', 'white'])
  })
})

// W04: the circle of a day of the week (DayMark) has no table of its own. Today is the lime and ink of
// the row check, a day that was done is the primary pair of its surface, and a ring is the text colour.
// That reads as three different marks wherever lime is neither the surface nor its primary fill.
describe('the day marks', () => {
  const colours = (tone: SurfaceTone) => new Set([ROW_CHECK.bg, SURFACES[tone].primary.bg, SURFACES[tone].bg])

  it('are for every surface but lime and ink', () => {
    expect(DAY_MARK_SURFACES).toEqual(['bg', 'surface', 'white', 'lilac', 'coral', 'blue'])
  })

  it.each(DAY_MARK_SURFACES)('on %s today, a done day and the surface are three colours, and what carries meaning passes 3:1', (tone) => {
    const s = SURFACES[tone]
    expect(colours(tone).size).toBe(3)
    expect(ratio(ROW_CHECK.icon, ROW_CHECK.bg)).toBeGreaterThanOrEqual(3)
    expect(ratio(s.primary.text, s.primary.bg)).toBeGreaterThanOrEqual(3)
    // The ring and the filled circle are seen on the surface.
    expect(ratio(s.text, s.bg)).toBeGreaterThanOrEqual(3)
    expect(ratio(s.primary.bg, s.bg)).toBeGreaterThanOrEqual(3)
  })

  it('lime and ink are left out because two of the three would be one colour', () => {
    const rest = TONES.filter((tone) => !DAY_MARK_SURFACES.includes(tone))
    expect(rest).toEqual(['lime', 'ink'])
    for (const tone of rest) expect(colours(tone).size, tone).toBeLessThan(3)
  })
})

// W04 Task 12: one day of the calendar's strip (DayButton), in the colours of the canvas
// (Calendar.dc.html). The strip sits on the page alone.
describe('the day button', () => {
  it('is white on ink when chosen and the text colour of the page otherwise', () => {
    expect(DAY_BUTTON).toEqual({
      selected: { bg: 'ink', text: 'white', done: 'white', today: 'lime' },
      rest: { text: 'ink', done: 'ink', today: 'ink' },
    })
    expect(DAY_BUTTON.rest.text).toBe(SURFACES.bg.text)
  })

  it('its letter and number pass 4.5:1, chosen and not', () => {
    expect(ratio(DAY_BUTTON.selected.text, DAY_BUTTON.selected.bg)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(DAY_BUTTON.rest.text, SURFACES.bg.bg)).toBeGreaterThanOrEqual(4.5)
  })

  it('the dot of a day that is all done passes 3:1 on its button, chosen and not', () => {
    expect(ratio(DAY_BUTTON.selected.done, DAY_BUTTON.selected.bg)).toBeGreaterThanOrEqual(3)
    expect(ratio(DAY_BUTTON.rest.done, SURFACES.bg.bg)).toBeGreaterThanOrEqual(3)
  })

  // The canvas draws today chosen, lime on ink. It has no picture of today when another day is
  // chosen, and lime on the page is about 1.2:1: there today is a ring in ink.
  it('the mark of today passes 3:1 on its button, chosen and not', () => {
    expect(ratio(DAY_BUTTON.selected.today, DAY_BUTTON.selected.bg)).toBeGreaterThanOrEqual(3)
    expect(ratio(DAY_BUTTON.rest.today, SURFACES.bg.bg)).toBeGreaterThanOrEqual(3)
  })
})

// W04 Task 12: the mark of "now" on the hours of the calendar (NowLine), on the page.
describe('the line of now', () => {
  it('is ink, and passes 3:1 on the page', () => {
    expect(NOW_LINE).toBe('ink')
    expect(ratio(NOW_LINE, SURFACES.bg.bg)).toBeGreaterThanOrEqual(3)
  })
})

// W04 Task 10: the clock of the focus screen is the one text in lime, and ink is the one surface
// that can carry it (TimerText draws it in the text colour of any other surface).
describe('the timer', () => {
  it('is lime, and passes 4.5:1 on ink', () => {
    expect(TIMER).toBe('lime')
    expect(ratio(TIMER, SURFACES.ink.bg)).toBeGreaterThanOrEqual(4.5)
  })

  it('could not be lime anywhere else: it fails 4.5:1 on every other surface', () => {
    for (const tone of TONES.filter((t) => t !== 'ink')) expect(ratio(TIMER, SURFACES[tone].bg), tone).toBeLessThan(4.5)
  })
})

// W04 Task 11: the mark of "done" (Burst). Its shapes are decoration that flies off and fades, in the
// colours of the canvas; the one thing in it that carries meaning is the check, black on the lime circle.
describe('the burst', () => {
  it('has the six colours of the canvas, none of them the decoration grey', () => {
    expect(BURST.map((shape) => shape.color)).toEqual(['coral', 'blue', 'white', 'ink', 'coral', 'lime'])
  })

  it('its check passes 3:1 on its circle', () => {
    expect(ratio(ROW_CHECK.icon, ROW_CHECK.bg)).toBeGreaterThanOrEqual(3)
  })
})

describe('the class maps', () => {
  const TOKENS: Token[] = ['bg', 'ink', 'muted', 'surface', 'lime', 'lilac', 'coral', 'blue', 'white', 'on-ink-muted', 'ink-raised', 'faint']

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

  it.each(TOKENS)('%s has its --wn-focus value', (token) => {
    expect(FOCUS_VAR[token]).toBe(`var(--color-wn-${token})`)
  })
})
