// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ENTRANCE_MS } from './useEntrance'

// Read from disk: Vitest does not load CSS content into tests.
const css = readFileSync(new URL('./progress.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const SAFE = '@media (prefers-reduced-motion: no-preference)'

// The one no-preference block, matched by counting braces, and the CSS around it.
function split(text: string): { inside: string; outside: string } {
  const start = text.indexOf(SAFE)
  if (start === -1) return { inside: '', outside: text }
  let depth = 0
  let end = text.indexOf('{', start)
  for (; end < text.length; end++) {
    if (text[end] === '{') depth++
    else if (text[end] === '}' && --depth === 0) break
  }
  return { inside: text.slice(start, end + 1), outside: text.slice(0, start) + text.slice(end + 1) }
}

// S60, Task 3: the entrance of the progress board. Four small motions, once, all over by
// ENTRANCE_MS, and only for whoever did not ask for less motion.
describe('progress.css: the entrance motion', () => {
  const { inside, outside } = split(css)

  it('the split works on a violating sample', () => {
    const sample = split(`.a { animation: x 1s } ${SAFE} { .b { animation: y 1s } }`)
    expect(sample.outside).toContain('animation: x')
    expect(sample.outside).not.toContain('animation: y')
    expect(sample.inside).toContain('animation: y')
  })

  it('nothing loops', () => {
    expect(css).not.toMatch(/\binfinite\b/)
  })

  it('no raw duration: every time is a token or a calc() on one', () => {
    expect(css.match(/(?<![\w.-])\d+(?:\.\d+)?m?s\b/g) ?? []).toEqual([])
  })

  it('every animation and every @keyframes is inside the no-preference block', () => {
    expect(inside).toMatch(/@keyframes progress-grow\s*\{/)
    expect(inside).toMatch(/@keyframes progress-settle\s*\{/)
    expect(inside).toMatch(/@keyframes progress-sway\s*\{/)
    expect(outside).not.toMatch(/@keyframes/)
    expect(outside).not.toMatch(/animation/)
    expect(css.split(SAFE)).toHaveLength(2)
  })

  it('every rule that moves starts at .progress-board[data-entering], so it plays on the way in only', () => {
    // The rules of the block that are not keyframes: selector { declarations }.
    const rules = [...inside.matchAll(/([^{}]+)\{([^{}]*animation[^{}]*)\}/g)].map((m) => (m[1] ?? '').trim())
    expect(rules).toHaveLength(3)
    for (const selector of rules) expect(selector.startsWith('.progress-board[data-entering] ')).toBe(true)
  })

  it('each motion plays once, and the last leaf and the last stone end before ENTRANCE_MS', () => {
    expect(inside).toMatch(/animation: progress-grow var\(--duration-slow\) var\(--ease-standard\) 1 both;/)
    expect(inside).toMatch(/animation-delay: calc\(var\(--duration-fast\) \* 0\.5 \* var\(--i, 0\)\);/)
    expect(inside).toMatch(/animation: progress-settle var\(--duration-gesture\) var\(--ease-standard\) 1 both;/)
    expect(inside).toMatch(/animation-delay: calc\(var\(--duration-fast\) \* var\(--i, 0\)\);/)
    expect(inside).toMatch(/animation: progress-sway var\(--duration-celebrate\) ease-in-out 1;/)
    // fast 120, slow 240, gesture 400, celebrate 600 (index.css).
    expect(ENTRANCE_MS).toBe(1200)
    expect(120 * 0.5 * 13 + 240).toBeLessThanOrEqual(ENTRANCE_MS)
    expect(120 * 6 + 400).toBeLessThanOrEqual(ENTRANCE_MS)
    expect(600).toBeLessThanOrEqual(ENTRANCE_MS)
  })

  it('the leaf of a day and the leaf of the streak turn and grow from their foot, with or without motion', () => {
    expect(outside).toMatch(/\.progress-day-grow,\s*\.progress-streak-sway\s*\{\s*transform-origin: 50% 100%;\s*\}/)
  })
})
