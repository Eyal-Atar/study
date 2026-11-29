// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DARK_QUERY,
  THEME_CHOICES,
  THEME_COLOR,
  THEME_STORAGE_KEY,
  isThemeChoice,
  prefersDark,
  readChoice,
  resolveTheme,
  writeChoice,
} from './theme'

describe('resolveTheme', () => {
  it('auto follows the device: dusk in dark mode, day in light mode', () => {
    expect(resolveTheme('auto', true)).toBe('dusk')
    expect(resolveTheme('auto', false)).toBe('day')
  })

  it('day and dusk are themselves in both device modes', () => {
    for (const dark of [true, false]) {
      expect(resolveTheme('day', dark)).toBe('day')
      expect(resolveTheme('dusk', dark)).toBe('dusk')
    }
  })

  it('has the query, the key and the choices of the plan', () => {
    expect(DARK_QUERY).toBe('(prefers-color-scheme: dark)')
    expect(THEME_STORAGE_KEY).toBe('archi.theme')
    expect(THEME_CHOICES).toEqual(['auto', 'day', 'dusk'])
  })
})

describe('prefersDark', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reads the dark query of the device', () => {
    const asked: string[] = []
    vi.stubGlobal('window', {
      matchMedia: (query: string) => {
        asked.push(query)
        return { matches: true }
      },
    })
    expect(prefersDark()).toBe(true)
    expect(asked).toEqual([DARK_QUERY])
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    expect(prefersDark()).toBe(false)
  })

  it('is false without matchMedia, and when it throws', () => {
    vi.stubGlobal('window', {})
    expect(prefersDark()).toBe(false)
    vi.stubGlobal('window', {
      matchMedia: () => {
        throw new Error('nope')
      },
    })
    expect(prefersDark()).toBe(false)
  })
})

describe('the choice on the device', () => {
  const storing = (value: string | null) => ({ getItem: (key: string) => (key === THEME_STORAGE_KEY ? value : null) })

  it('reads a known choice', () => {
    expect(readChoice(storing('dusk'))).toBe('dusk')
    expect(readChoice(storing('day'))).toBe('day')
  })

  it('falls back to auto for nothing, an unknown value, a throw, or no storage', () => {
    expect(readChoice(storing(null))).toBe('auto')
    expect(readChoice(storing('night'))).toBe('auto')
    expect(
      readChoice({
        getItem: () => {
          throw new Error('SecurityError')
        },
      }),
    ).toBe('auto')
    expect(readChoice(null)).toBe('auto')
  })

  it('writes under the key, and answers false (without throwing) when storage throws or is missing', () => {
    const written: [string, string][] = []
    expect(writeChoice({ setItem: (k, v) => written.push([k, v]) }, 'dusk')).toBe(true)
    expect(written).toEqual([[THEME_STORAGE_KEY, 'dusk']])
    const throwing = {
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(writeChoice(throwing, 'day')).toBe(false)
    expect(writeChoice(null, 'day')).toBe(false)
  })

  it('isThemeChoice accepts exactly the three choices', () => {
    for (const choice of THEME_CHOICES) expect(isThemeChoice(choice)).toBe(true)
    for (const other of ['night', '', 'Dusk', ' dusk', null, undefined, 1, {}]) expect(isThemeChoice(other)).toBe(false)
  })
})

// Read from disk: Vitest does not load CSS content into tests.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const duskBlock = /:root\[data-theme='dusk'\]\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''

function hex(source: string, name: string): string {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(source)
  if (match?.[1] === undefined) throw new Error(`--color-${name} is not defined as #rrggbb`)
  return match[1].toLowerCase()
}

describe('THEME_COLOR', () => {
  // The browser bar cannot read CSS variables, so the hex values are repeated; this keeps them in step.
  it('repeats the day brand and the dusk canvas', () => {
    expect(THEME_COLOR.day.toLowerCase()).toBe(hex(css, 'brand'))
    expect(THEME_COLOR.dusk.toLowerCase()).toBe(hex(duskBlock, 'canvas'))
  })
})
