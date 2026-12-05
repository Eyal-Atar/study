// The one source of the kit's colours (W03). A component never picks a colour: it asks which surface
// it sits on (useSurface) and reads its colours from this table. contrast.test.ts walks the same
// table, so a pair that was not checked cannot reach a screen.

export type SurfaceTone = 'bg' | 'surface' | 'white' | 'lime' | 'lilac' | 'coral' | 'blue' | 'ink'

/** A colour token of wn.css, without the --color-wn- prefix. */
export type Token =
  | 'bg'
  | 'ink'
  | 'muted'
  | 'surface'
  | 'lime'
  | 'lilac'
  | 'coral'
  | 'blue'
  | 'white'
  | 'on-ink-muted'
  | 'ink-raised'
  /** Decoration alone (a dot, a ring). Never a text, an icon or a focus ring: contrast.test.ts refuses it in every table. */
  | 'faint'

export interface SurfaceColors {
  bg: Token
  text: Token
  /** Secondary text. On a colour it is the text colour itself: grey is allowed on bg, surface and white alone. */
  muted: Token
  primary: { bg: Token; text: Token }
  secondary: { bg: Token; text: Token }
  textButton: Token
  iconButton: { bg: Token; icon: Token }
  /** The keyboard focus ring of whatever sits on this surface. */
  focus: Token
}

const ON_LIGHT = { text: 'ink', muted: 'muted', textButton: 'muted', focus: 'ink' } as const
const ON_COLOR = {
  text: 'ink',
  muted: 'ink',
  primary: { bg: 'ink', text: 'white' },
  secondary: { bg: 'white', text: 'ink' },
  textButton: 'ink',
  iconButton: { bg: 'white', icon: 'ink' },
  focus: 'ink',
} as const

export const SURFACES: Record<SurfaceTone, SurfaceColors> = {
  bg: {
    bg: 'bg',
    ...ON_LIGHT,
    primary: { bg: 'ink', text: 'white' },
    secondary: { bg: 'surface', text: 'ink' },
    iconButton: { bg: 'surface', icon: 'ink' },
  },
  surface: {
    bg: 'surface',
    ...ON_LIGHT,
    primary: { bg: 'ink', text: 'white' },
    secondary: { bg: 'white', text: 'ink' },
    iconButton: { bg: 'white', icon: 'ink' },
  },
  white: {
    bg: 'white',
    ...ON_LIGHT,
    primary: { bg: 'ink', text: 'white' },
    secondary: { bg: 'surface', text: 'ink' },
    iconButton: { bg: 'surface', icon: 'ink' },
  },
  lime: { bg: 'lime', ...ON_COLOR },
  lilac: { bg: 'lilac', ...ON_COLOR },
  coral: { bg: 'coral', ...ON_COLOR },
  blue: {
    bg: 'blue',
    text: 'white',
    muted: 'white',
    primary: { bg: 'white', text: 'ink' },
    secondary: { bg: 'ink', text: 'white' },
    textButton: 'white',
    iconButton: { bg: 'white', icon: 'ink' },
    focus: 'white',
  },
  ink: {
    bg: 'ink',
    text: 'white',
    muted: 'on-ink-muted',
    primary: { bg: 'lime', text: 'ink' },
    secondary: { bg: 'ink-raised', text: 'white' },
    textButton: 'on-ink-muted',
    iconButton: { bg: 'ink-raised', icon: 'white' },
    focus: 'white',
  },
}

/** The secondary button that asks for attention ("missed"): black on coral, on every surface but coral. */
export const ATTENTION: { bg: Token; text: Token } = { bg: 'coral', text: 'ink' }

/** The three states of the next card on the canvas: next, missed, practice exam. */
export type CardTone = 'lime' | 'coral' | 'blue'

export interface CardCircle {
  color: Token
  /** Place and size, in logical classes: -end-20 is the far side in both languages, so Hebrew mirrors the card. */
  className: string
  /** Text of the card may not cross this circle (its contrast fails); the card keeps its header out of it. */
  clearOfText?: true
}

// The decoration circles of the next card, in the sizes of the canvas (size-62.5 is 250px).
export const CARD_CIRCLES: Record<CardTone, readonly CardCircle[]> = {
  lime: [
    { color: 'lilac', className: '-end-20 -top-20 size-62.5' }, // 250px, 80px outside
    { color: 'coral', className: '-start-17.5 top-37.5 size-37.5' }, // 150px
  ],
  coral: [
    { color: 'lime', className: '-end-22.5 -top-22.5 size-62.5' }, // 250px, 90px outside
    { color: 'lilac', className: '-start-15 top-42.5 size-32.5' }, // 130px
  ],
  // White on lime is 1.29:1, so the card holds its header to 148px, short of the circle.
  blue: [{ color: 'lime', className: '-end-20 -top-20 size-62.5', clearOfText: true }],
}

const CHIP_ON_ANY = { bg: 'ink', text: 'white' } as const

/** The status chip: white on ink; on ink itself, on the raised ink. */
export const CHIP: Record<SurfaceTone, { bg: Token; text: Token }> = {
  bg: CHIP_ON_ANY,
  surface: CHIP_ON_ANY,
  white: CHIP_ON_ANY,
  lime: CHIP_ON_ANY,
  lilac: CHIP_ON_ANY,
  coral: CHIP_ON_ANY,
  blue: CHIP_ON_ANY,
  ink: { bg: 'ink-raised', text: 'white' },
}

/** The quiet chip is grey on grey, which only bg and white can carry. Elsewhere a chip is the plain one. */
export const CHIP_QUIET: Partial<Record<SurfaceTone, { bg: Token; text: Token }>> = {
  bg: { bg: 'surface', text: 'muted' },
  white: { bg: 'surface', text: 'muted' },
}

/**
  The dots of a day (DayDots). The current one is the text colour of its surface, so it is seen on ink
  too. The others are decoration: faint on the light surfaces, and elsewhere a colour that stands 3:1
  apart from the current one. muted on ink is a dot here, never a text (contrast.test.ts).
  The colours on lime, lilac, coral, blue and ink are not from the canvas (chosen by the contrast rule): look again when a first screen uses them.
*/
export const DOTS: Record<SurfaceTone, { current: Token; rest: Token }> = {
  bg: { current: 'ink', rest: 'faint' },
  surface: { current: 'ink', rest: 'faint' },
  white: { current: 'ink', rest: 'faint' },
  lime: { current: 'ink', rest: 'white' },
  lilac: { current: 'ink', rest: 'white' },
  coral: { current: 'ink', rest: 'white' },
  blue: { current: 'white', rest: 'ink' },
  ink: { current: 'white', rest: 'muted' },
}

/** The segmented toggle, for the bg and white surfaces: a grey track, the chosen option white on ink. */
export const TOGGLE: { track: Token; selected: { bg: Token; text: Token }; rest: Token } = {
  track: 'surface',
  selected: { bg: 'ink', text: 'white' },
  rest: 'muted',
}

/** The "done" circle at the end of a list row. */
export const ROW_CHECK: { bg: Token; icon: Token } = { bg: 'lime', icon: 'ink' }

/**
  The circle of one day of the week (DayMark) has no colours of its own: today is the lime and ink of
  ROW_CHECK, a day that was done is the primary pair of its surface, and a ring is the text colour. On
  lime and on ink two of the three would be one colour, so a row of days is drawn on these alone.
*/
export const DAY_MARK_SURFACES: readonly SurfaceTone[] = ['bg', 'surface', 'white', 'lilac', 'coral', 'blue']

/**
  One day of the calendar's strip (DayButton), in the values of the canvas (Calendar.dc.html): the
  chosen day is white on ink, the others are the text colour on the page. `done` is the dot of a day
  whose blocks are all done (the canvas draws it ink; on the chosen day that would be ink on ink, so
  there it is white). `today` is the mark of today while it is not done. On the chosen day it is the
  lime dot of the canvas. When another day is chosen the canvas has no picture of it, and lime on the
  page is about 1.2:1: there it is a ring in ink, hollow, so it is not the full dot of `done`.
*/
export const DAY_BUTTON: {
  selected: { bg: Token; text: Token; done: Token; today: Token }
  rest: { text: Token; done: Token; today: Token }
} = {
  selected: { bg: 'ink', text: 'white', done: 'white', today: 'lime' },
  rest: { text: 'ink', done: 'ink', today: 'ink' },
}

/** The mark of "now" on the hours of the calendar (NowLine), on the page: a dot and a line in ink. */
export const NOW_LINE: Token = 'ink'

/**
  The mark in front of a line of the week list (ListMark), on the page: the next block is lime in a ring of
  ink, the others a ring of the faint decoration colour with no fill (the ring is drawn with currentColor).
*/
export const LIST_MARK: { current: { ring: Token; fill: Token }; rest: { ring: Token; fill?: Token } } = {
  current: { ring: 'ink', fill: 'lime' },
  rest: { ring: 'faint' },
}

/**
  The six shapes that fly out of the mark of "done" (Burst), in the values of the canvas (Done.dc.html):
  the colour, the size, where it flies to (--x, --y), how long (--d) and after what wait (--delay).
  In a right-to-left language --x changes its sign, so each shape flies to the far side there too.
  They are decoration that ends invisible, so no pair of them is a text pair.
*/
export const BURST: readonly { color: Token; className: string }[] = [
  { color: 'coral', className: 'size-4 [--x:96px] rtl:[--x:-96px] [--y:-64px] [--d:0.7s] [--delay:0.15s]' },
  { color: 'blue', className: 'size-3 [--x:120px] rtl:[--x:-120px] [--y:10px] [--d:0.75s] [--delay:0.2s]' },
  { color: 'white', className: 'h-2.5 w-5 [--x:70px] rtl:[--x:-70px] [--y:74px] [--d:0.7s] [--delay:0.18s]' },
  { color: 'ink', className: 'size-3.5 [--x:-30px] rtl:[--x:30px] [--y:-84px] [--d:0.7s] [--delay:0.22s]' },
  { color: 'coral', className: 'size-2.5 [--x:-20px] rtl:[--x:20px] [--y:86px] [--d:0.8s] [--delay:0.16s]' },
  { color: 'lime', className: 'size-4.5 [--x:150px] rtl:[--x:-150px] [--y:-40px] [--d:0.85s] [--delay:0.24s]' },
]

/**
  The clock of the focus screen (TimerText): the one text of the kit in lime, and on ink alone. On
  any other surface lime fails 4.5:1, so there the clock is the text colour of its surface.
*/
export const TIMER: Token = 'lime'

export type TileTone = 'lime' | 'coral' | 'lilac' | 'blue' | 'ink'

/** The icon tile of a notification card. */
export const TILE_TONES: Record<TileTone, { bg: Token; icon: Token }> = {
  lime: { bg: 'lime', icon: 'ink' },
  coral: { bg: 'coral', icon: 'ink' },
  lilac: { bg: 'lilac', icon: 'ink' },
  blue: { bg: 'blue', icon: 'white' },
  ink: { bg: 'ink', icon: 'lime' },
}

// Token to class, each written whole: Tailwind makes a class only when it finds the full string in
// the source, so a name put together while the app runs would have no CSS.
export const BG: Record<Token, string> = {
  bg: 'bg-wn-bg',
  ink: 'bg-wn-ink',
  muted: 'bg-wn-muted',
  surface: 'bg-wn-surface',
  lime: 'bg-wn-lime',
  lilac: 'bg-wn-lilac',
  coral: 'bg-wn-coral',
  blue: 'bg-wn-blue',
  white: 'bg-wn-white',
  'on-ink-muted': 'bg-wn-on-ink-muted',
  'ink-raised': 'bg-wn-ink-raised',
  faint: 'bg-wn-faint',
}

export const TEXT: Record<Token, string> = {
  bg: 'text-wn-bg',
  ink: 'text-wn-ink',
  muted: 'text-wn-muted',
  surface: 'text-wn-surface',
  lime: 'text-wn-lime',
  lilac: 'text-wn-lilac',
  coral: 'text-wn-coral',
  blue: 'text-wn-blue',
  white: 'text-wn-white',
  'on-ink-muted': 'text-wn-on-ink-muted',
  'ink-raised': 'text-wn-ink-raised',
  // For the stroke of a ring drawn with currentColor, never for words.
  faint: 'text-wn-faint',
}

// The value of --wn-focus, also written whole so a search for a token finds every use of it.
export const FOCUS_VAR: Record<Token, string> = {
  bg: 'var(--color-wn-bg)',
  ink: 'var(--color-wn-ink)',
  muted: 'var(--color-wn-muted)',
  surface: 'var(--color-wn-surface)',
  lime: 'var(--color-wn-lime)',
  lilac: 'var(--color-wn-lilac)',
  coral: 'var(--color-wn-coral)',
  blue: 'var(--color-wn-blue)',
  white: 'var(--color-wn-white)',
  'on-ink-muted': 'var(--color-wn-on-ink-muted)',
  'ink-raised': 'var(--color-wn-ink-raised)',
  faint: 'var(--color-wn-faint)',
}

/** Joins class names, dropping the empty ones. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === 'string' && part !== '').join(' ')
}
