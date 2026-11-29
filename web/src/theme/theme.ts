/// <reference lib="dom" />
// Dusk mode (S43, Auto changed in S56): which theme applies, and the student's choice on this device.
// Auto follows the device's dark mode, not the clock. The dark query, the storage key and the
// browser-bar colours are written only here: themeBoot.ts builds
// the <head> script from them, and the app reads them from here. No React, no DOM beyond Storage.
// (The lib reference lets vite.config.ts, type-checked without the DOM lib, import this file.)

export type ThemeChoice = 'auto' | 'day' | 'dusk'
export type Theme = 'day' | 'dusk'

export const THEME_CHOICES: readonly ThemeChoice[] = ['auto', 'day', 'dusk']
export const THEME_STORAGE_KEY = 'archi.theme'
// Auto is Dusk while the device is in dark mode, Day while it is in light mode.
export const DARK_QUERY = '(prefers-color-scheme: dark)'

// The colour of the browser's bar: index.html's meta theme-color. Day repeats --color-brand (as
// index.html and the manifest do), dusk repeats the dusk --color-canvas.
export const THEME_COLOR: Readonly<Record<Theme, string>> = { day: '#4f7a3a', dusk: '#1b1612' }

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return typeof value === 'string' && (THEME_CHOICES as readonly string[]).includes(value)
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): Theme {
  if (choice !== 'auto') return choice
  return prefersDark ? 'dusk' : 'day'
}

// Whether the device is in dark mode now; false when it cannot say (no matchMedia throws a
// TypeError here, and matchMedia itself may throw).
export function prefersDark(): boolean {
  try {
    return window.matchMedia(DARK_QUERY).matches
  } catch {
    return false
  }
}

// Anything but a known choice, a missing storage, or a throwing one (private browsing) is 'auto'.
export function readChoice(storage: Pick<Storage, 'getItem'> | null): ThemeChoice {
  if (storage === null) return 'auto'
  try {
    const value = storage.getItem(THEME_STORAGE_KEY)
    return isThemeChoice(value) ? value : 'auto'
  } catch {
    return 'auto'
  }
}

// False when the choice could not be kept (no storage, or it throws); never throws itself.
export function writeChoice(storage: Pick<Storage, 'setItem'> | null, choice: ThemeChoice): boolean {
  if (storage === null) return false
  try {
    storage.setItem(THEME_STORAGE_KEY, choice)
    return true
  } catch {
    return false
  }
}

export function deviceStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
