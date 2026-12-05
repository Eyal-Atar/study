// @vitest-environment node
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(process.cwd(), 'src')
const wn = readFileSync(join(SRC, 'wn/wn.css'), 'utf8')
const index = readFileSync(join(SRC, 'index.css'), 'utf8')

const theme = /@theme\s*\{([\s\S]*?)\n\}/.exec(wn)?.[1] ?? ''
const value = (name: string) =>
  new RegExp(`${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`).exec(theme)?.[1]?.trim()

const COLORS: Record<string, string> = {
  bg: '#FAFAF8', ink: '#0B0B0C', muted: '#5E5E63', surface: '#EFEFEB', line: '#E6E6E2',
  lime: '#C8F250', lilac: '#CDBDFF', coral: '#FF8A65', blue: '#3D5AFE', white: '#FFFFFF',
  'on-ink-muted': '#A9A9AE', 'ink-raised': '#1F1F22',
  // W04: decoration alone (a dot, a ring), never text: contrast.test.ts holds that.
  faint: '#C9C9C4',
}
const SIZES: Record<string, [string, string]> = {
  caption: ['0.75', '1.3'], label: ['0.8125', '1.2'], small: ['0.875', '1.3'], body: ['0.9375', '1.4'],
  action: ['1', '1.25'], 'lead-sm': ['1.0625', '1.35'], 'button-sm': ['1.125', '1.2'], lead: ['1.1875', '1.35'],
  button: ['1.25', '1.2'], 'title-sm': ['2.75', '1'], title: ['3.25', '1.04'], 'title-lg': ['4', '1'],
  // W04: the task title of the focus screen (28px), the date of the day calendar (36px), a timer of an hour or more (88px).
  heading: ['1.75', '1.15'], 'title-xs': ['2.25', '1'],
}
// The two clocks: the size of the canvas in rem, the share of the width of TimerText's own container the size
// is held under (cqi), and how wide the clock is drawn, in em of its size (measured in Chrome, Inter Tight 600
// with tabular digits at -0.04em: 'mm:ss' is 289.2px wide at 112px, 'h:mm:ss' 298.2px at 88px).
const TIMERS: Record<string, { rem: number; cqi: number; widthEm: number }> = {
  timer: { rem: 7, cqi: 36, widthEm: 289.2 / 112 },
  'timer-sm': { rem: 5.5, cqi: 28, widthEm: 298.2 / 88 },
}
// The column of the canvas without its padding (390 - 2 * 20 - 2 * 4), and the same with the text at 200%.
const COLUMN = 342
const COLUMN_AT_200 = 390 - 2 * 40 - 2 * 8

const rubikRange = (script: 'latin' | 'hebrew') =>
  /unicode-range:\s*([^;]+);/.exec(
    (index.match(/@font-face\s*\{[^}]*\}/g) ?? []).find((b) => b.includes(`rubik-${script}.woff2`)) ?? '',
  )?.[1]?.trim()

describe('colours', () => {
  it.each(Object.entries(COLORS))('--color-wn-%s is %s', (name, hex) => {
    expect(value(`--color-wn-${name}`)?.toLowerCase()).toBe(hex.toLowerCase())
  })
  it('lives only in wn.css', () => {
    expect(index).not.toContain('--color-wn-')
  })
})

describe('type', () => {
  it.each(Object.entries(SIZES))('text-wn-%s', (name, [rem, lh]) => {
    expect(value(`--text-wn-${name}`)).toBe(`${rem}rem`)
    expect(value(`--text-wn-${name}--line-height`)).toBe(lh)
  })
  it.each(Object.entries(TIMERS))('text-wn-%s is the size of the canvas, and never wider than its container', (name, { rem, cqi, widthEm }) => {
    expect(value(`--text-wn-${name}`)).toBe(`min(${String(rem)}rem, ${String(cqi)}cqi)`)
    expect(value(`--text-wn-${name}--line-height`)).toBe('1')
    // At 100% the size of the canvas is the smaller of the two, so the clock is drawn exactly as before.
    expect((cqi / 100) * COLUMN).toBeGreaterThan(rem * 16)
    // With the text at 200% the rem size is twice as big and the share of the width takes over.
    expect((cqi / 100) * COLUMN_AT_200).toBeLessThan(rem * 32)
    // At that share every digit is inside the container, whatever its width.
    expect((cqi / 100) * widthEm).toBeLessThan(1)
  })
  it('no size name equals a colour name', () => {
    for (const size of [...Object.keys(SIZES), ...Object.keys(TIMERS)]) expect(Object.keys(COLORS)).not.toContain(size)
  })
  it('families and tracking', () => {
    expect(value('--font-wn-sans')).toBe("'Inter', 'Heebo', system-ui, sans-serif")
    expect(value('--font-wn-display')).toBe("'Inter Tight', 'Heebo', 'Inter', system-ui, sans-serif")
    expect(value('--tracking-wn-title')).toBe('-0.03em')
    expect(value('--tracking-wn-label')).toBe('0.12em')
  })
})

describe('shape', () => {
  it('radii', () => {
    expect(value('--radius-wn-card')).toBe('2.25rem')
    expect(value('--radius-wn-row-lg')).toBe('2rem')
    expect(value('--radius-wn-row')).toBe('1.5rem')
    expect(value('--radius-wn-tile')).toBe('0.875rem')
  })
})

describe('fonts', () => {
  const blocks = wn.match(/@font-face\s*\{[^}]*\}/g) ?? []
  const FILES: Record<string, [string, string]> = {
    Inter: ['inter-latin', 'latin'],
    'Inter Tight': ['inter-tight-latin', 'latin'],
    Heebo: ['heebo-hebrew', 'hebrew'],
  }
  it('has exactly the three faces', () => {
    expect(blocks).toHaveLength(3)
    expect(blocks.map((b) => /font-family:\s*'([^']+)'/.exec(b)?.[1]).sort()).toEqual(['Heebo', 'Inter', 'Inter Tight'])
  })
  it.each(Object.entries(FILES))('%s: swap, weights, range, small file', (family, [file, script]) => {
    const block = blocks.find((b) => b.includes(`font-family: '${family}'`)) ?? ''
    expect(block).toContain('font-display: swap')
    expect(block).toContain('font-weight: 400 700')
    expect(block).toContain(`url('../assets/fonts/${file}.woff2')`)
    expect(/unicode-range:\s*([^;]+);/.exec(block)?.[1]?.trim()).toBe(rubikRange(script as 'latin' | 'hebrew'))
    const path = resolve(SRC, 'assets/fonts', `${file}.woff2`)
    expect(existsSync(path)).toBe(true)
    expect(statSync(path).size).toBeLessThan(60000)
  })
  it('weighs under 150,000 bytes together, and loads nothing from Google', () => {
    const total = ['inter-latin', 'inter-tight-latin', 'heebo-hebrew']
      .map((f) => statSync(resolve(SRC, 'assets/fonts', `${f}.woff2`)).size)
      .reduce((a, b) => a + b, 0)
    expect(total).toBeLessThan(150000)
    expect(wn).not.toMatch(/googleapis|gstatic/)
  })
})

describe('focus and motion', () => {
  it('has the focus rules and no motion of its own', () => {
    expect(wn).toContain('.wn-focus { outline: none; }')
    expect(wn).toContain('.wn-focus[data-focus-visible],')
    expect(wn).toContain('a.wn-focus:focus-visible { outline: 3px solid var(--wn-focus, var(--color-wn-ink)); outline-offset: 2px; }')
    expect(wn).not.toMatch(/@keyframes|animation|transition/)
  })

  // The one motion of the kit lives in motion.css (noMotion.test.ts). An @import counts only before every other rule.
  it('imports motion.css once, before any rule', () => {
    const rules = wn.replace(/\/\*[\s\S]*?\*\//g, '').trim()
    expect(rules.startsWith('@import "./motion.css";')).toBe(true)
    expect(rules.match(/@import/g)).toHaveLength(1)
    expect(existsSync(join(SRC, 'wn/motion.css'))).toBe(true)
  })
})
