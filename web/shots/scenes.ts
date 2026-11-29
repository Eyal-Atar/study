// The manifest of the screenshot machine: every scene is one screen in one state, shot in each theme and
// viewport. Data only (no DOM, no Node): the browser harness (shots/app) and the runner (shots/run) both read it.

export type Viewport = 'phone' | 'desktop'
export type Theme = 'day' | 'dusk'
export type StateKind = 'data' | 'empty' | 'loading' | 'error' | 'offline'
export type User = 'signed-out' | 'onboarding' | 'onboarded'

export interface Scene {
  // Unique, kebab-case: 'exams-data', 'exam-pending'.
  id: string
  // The pattern from routes.tsx it covers: '/exams/:examId'; '*' for the 404; '(boot)' for a screen that is no route.
  route: string
  // The URL that is opened, with the app's own query if any: '/onboarding/building?job=j1'.
  path: string
  state: StateKind
  user: User
  // Flags for the fake server, such as ['closure', 'one'].
  data?: string[]
  // Default: both.
  viewports?: Viewport[]
  // ISO; default NOW_ISO.
  clock?: string
  // More localStorage, set before any script (besides archi.theme).
  storage?: Record<string, string>
  // prefers-reduced-motion: reduce.
  reduced?: boolean
  // The name of an interaction in shots/run/acts.ts.
  act?: string
  // A selector that says the page is ready; default: the page's text stopped changing.
  ready?: string
  // Also a shot of the whole page height.
  full?: boolean
  // A console error that is expected, with the reason.
  allowConsole?: { pattern: string; why: string }[]
  // One line: what this shot shows.
  note: string
}

export const VIEWPORTS = {
  phone: { width: 390, height: 844, mobile: true },
  desktop: { width: 1280, height: 800, mobile: false },
} as const

export const THEMES: readonly Theme[] = ['day', 'dusk']

// The URL parameter that names the scene; the app itself reads view, date, from, job, code and error.
export const SHOT_PARAM = '__shot'

export const SCENES: readonly Scene[] = [
  {
    id: 'login-data',
    route: '/login',
    path: '/login',
    state: 'data',
    user: 'signed-out',
    full: true,
    note: 'The sign-in screen of a signed-out visitor.',
  },
  {
    id: 'exams-data',
    route: '/exams',
    path: '/exams',
    state: 'data',
    user: 'onboarded',
    full: true,
    note: 'The exams list of an onboarded user with four exams.',
  },
]

export function shotUrl(scene: Scene): string {
  return `${scene.path}${scene.path.includes('?') ? '&' : '?'}${SHOT_PARAM}=${encodeURIComponent(scene.id)}`
}

export function findScene(id: string | null): Scene | undefined {
  if (id === null) return undefined
  return SCENES.find((scene) => scene.id === id)
}
