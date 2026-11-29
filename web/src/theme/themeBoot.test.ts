// The theme boot script runs in <head>, before the app's bundle, so it cannot import theme.ts. Here it
// runs in jsdom as the browser would, and every result is compared with resolveTheme().
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DARK_QUERY, THEME_COLOR, THEME_STORAGE_KEY, readChoice, resolveTheme } from './theme'
import { THEME_BOOT_SCRIPT, fillThemeBoot } from './themeBoot'

function runBoot(): void {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function(THEME_BOOT_SCRIPT) as () => void
  run()
}

function store(value: string | null): void {
  if (value === null) localStorage.removeItem(THEME_STORAGE_KEY)
  else localStorage.setItem(THEME_STORAGE_KEY, value)
}

type Media = 'dark' | 'light' | 'throws' | 'none'

function stubMedia(kind: Media): void {
  if (kind === 'none') {
    vi.stubGlobal('matchMedia', undefined)
    return
  }
  vi.stubGlobal('matchMedia', (query: string) => {
    if (kind === 'throws') throw new Error('nope')
    return { matches: kind === 'dark' && query === DARK_QUERY }
  })
}

describe('THEME_BOOT_SCRIPT', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    document.head.replaceChildren()
    localStorage.clear()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.clear()
    document.head.replaceChildren()
    document.documentElement.removeAttribute('data-theme')
  })

  // Every device mode, and stored values an older or corrupted write could leave behind.
  it('agrees with resolveTheme for every device mode and every stored value', () => {
    const stored = ['auto', 'day', 'dusk', null, 'garbage', '', 'Dusk', ' dusk', '"dusk"', 'toString']
    const modes: Media[] = ['dark', 'light', 'throws', 'none']
    for (const mode of modes) {
      stubMedia(mode)
      for (const value of stored) {
        store(value)
        document.documentElement.removeAttribute('data-theme')
        runBoot()
        expect(document.documentElement.dataset.theme, `${String(value)} with ${mode}`).toBe(
          resolveTheme(readChoice(localStorage), mode === 'dark'),
        )
      }
    }
  })

  it('sets dusk for auto when the device is dark, and day when it is light', () => {
    stubMedia('dark')
    runBoot()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dusk')
    stubMedia('light')
    runBoot()
    expect(document.documentElement.getAttribute('data-theme')).toBe('day')
  })

  it('a fixed choice ignores the device', () => {
    stubMedia('dark')
    store('day')
    runBoot()
    expect(document.documentElement.dataset.theme).toBe('day')
    stubMedia('light')
    store('dusk')
    runBoot()
    expect(document.documentElement.dataset.theme).toBe('dusk')
  })

  it('is day for auto, without throwing, when matchMedia throws or is missing', () => {
    for (const mode of ['throws', 'none'] as const) {
      stubMedia(mode)
      expect(runBoot).not.toThrow()
      expect(document.documentElement.dataset.theme).toBe('day')
    }
  })

  it('falls back to auto, without throwing, when localStorage.getItem throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    store('day')
    stubMedia('dark')
    expect(runBoot).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('dusk')
    stubMedia('light')
    expect(runBoot).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('day')
  })

  it('writes the theme colour into meta theme-color, and runs without one', () => {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = THEME_COLOR.day
    document.head.append(meta)
    stubMedia('dark')
    runBoot()
    expect(meta.content).toBe(THEME_COLOR.dusk)
    stubMedia('light')
    runBoot()
    expect(meta.content).toBe(THEME_COLOR.day)
    meta.remove()
    expect(runBoot).not.toThrow()
  })

  it('is ES5: no arrow, const, let or template literal', () => {
    expect(THEME_BOOT_SCRIPT).not.toContain('=>')
    expect(THEME_BOOT_SCRIPT).not.toContain('const ')
    expect(THEME_BOOT_SCRIPT).not.toContain('let ')
    expect(THEME_BOOT_SCRIPT).not.toContain('`')
    // Nothing in it may close the inline <script>.
    expect(THEME_BOOT_SCRIPT).not.toContain('</')
  })
})

describe('fillThemeBoot', () => {
  it('replaces the one placeholder with the script', () => {
    expect(fillThemeBoot('<script>%THEME_BOOT%</script>')).toBe(`<script>${THEME_BOOT_SCRIPT}</script>`)
  })

  it('throws without a placeholder, and with two', () => {
    expect(() => fillThemeBoot('<head></head>')).toThrow()
    expect(() => fillThemeBoot('%THEME_BOOT% %THEME_BOOT%')).toThrow()
  })
})

describe('web/index.html', () => {
  // Read by path: Vite rewrites new URL('…html', import.meta.url) into an asset URL.
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')

  it('runs the boot script once, in <head>, after meta theme-color and before any module or stylesheet', () => {
    expect(html.split('%THEME_BOOT%')).toHaveLength(2)
    const at = html.indexOf('<script>%THEME_BOOT%</script>')
    expect(at).toBeGreaterThan(html.indexOf('<head>'))
    expect(at).toBeLessThan(html.indexOf('</head>'))
    expect(at).toBeGreaterThan(html.indexOf('<meta name="theme-color"'))
    expect(html.indexOf('<meta name="theme-color"')).toBeGreaterThan(-1)
    for (const later of ['<script type="module"', '<link rel="stylesheet"']) {
      const first = html.indexOf(later)
      if (first !== -1) expect(at).toBeLessThan(first)
    }
  })
})
