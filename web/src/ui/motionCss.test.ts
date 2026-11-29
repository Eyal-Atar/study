// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest does not load CSS content into tests.
const css = readFileSync(new URL('./motion.css', import.meta.url), 'utf8')

describe('motion.css: the checked box', () => {
  it('the box pops over --duration-slow and its mark comes in over --duration-base', () => {
    expect(css).toMatch(/\.ui-check-pop\s*\{[^}]*animation:[^;}]*var\(--duration-slow\)/)
    expect(css).toMatch(/\.ui-check-pop > svg\s*\{[^}]*animation:[^;}]*var\(--duration-base\)/)
  })

  it('the box goes 0.8, 1.08 at 60%, 1 and the mark 0.4 to 1', () => {
    expect(css).toContain('scale: 1.08')
    expect(css).toContain('scale: 0.8')
    expect(css).toContain('scale: 0.4')
    expect(css).toContain('60%')
  })

  it('has no colour and no raw duration', () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/#|rgb\(|hsl\(|oklch\(/)
    expect(css).not.toMatch(/(?<![\w.-])\d+(\.\d+)?m?s\b/)
  })
})
