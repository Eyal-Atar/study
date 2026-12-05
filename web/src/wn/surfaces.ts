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
}

/** Joins class names, dropping the empty ones. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === 'string' && part !== '').join(' ')
}
