// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SWAY_MS } from './GardenScene'

// Read from disk: Vitest does not load CSS content into tests.
const css = readFileSync(new URL('./garden.css', import.meta.url), 'utf8')

// Decision 11: the centre sways once for 1,200ms when the progress screen opens, and the leaf that
// falls with it ends with it, so the timer of GardenCard (SWAY_MS) never cuts either short.
describe('garden.css: the opening motion', () => {
  it('the sway runs 1,200ms, not --duration-ceremony', () => {
    expect(SWAY_MS).toBe(1200)
    expect(css).toMatch(/\.garden-sway\s*\{\s*animation:\s*garden-sway 1200ms /)
    expect(css).not.toMatch(/animation:\s*garden-sway var\(--duration-ceremony\)/)
  })

  it('the falling leaf ends with the sway', () => {
    expect(css).toMatch(/\.garden-leaf-fall\s*\{\s*animation:\s*garden-leaf-fall 1200ms /)
  })

  // S60, Task 2: the sun and the clouds of the backdrop move once with the sway, and take their
  // duration from the token: twice --duration-celebrate is the 1,200ms of SWAY_MS.
  it('the sun and the clouds run twice --duration-celebrate, once', () => {
    expect(css).toMatch(
      /\.garden-sun-rise\s*\{\s*animation:\s*garden-sun-rise calc\(var\(--duration-celebrate\) \* 2\) var\(--ease-standard\) 1 both;/,
    )
    expect(css).toMatch(
      /\.garden-cloud-drift\s*\{\s*animation:\s*garden-cloud-drift calc\(var\(--duration-celebrate\) \* 2\) var\(--ease-standard\) 1 both;/,
    )
    expect(css).toMatch(/@keyframes garden-sun-rise\s*\{/)
    expect(css).toMatch(/@keyframes garden-cloud-drift\s*\{/)
  })

  it('no new raw duration: the four old ones only', () => {
    const code = css.replace(/\/\*[\s\S]*?\*\//g, '')

    expect((code.match(/\b\d+(?:\.\d+)?m?s\b/g) ?? []).sort()).toEqual(['1200ms', '1200ms', '240ms', '400ms'])
  })
})

// S60, Task 2: the backdrop is the progress screen's only. The sheet draws the same scene small,
// twice (before and after), and a far layer there would crowd it. Read as text, like the CSS.
describe('the celebration sheet', () => {
  it('draws the garden without the backdrop', () => {
    const sheet = readFileSync(new URL('../celebrate/CelebrationSheet.tsx', import.meta.url), 'utf8')

    expect(sheet).toContain('<GardenScene')
    expect(sheet).not.toMatch(/<GardenScene[^>]*\bbackdrop\b/)
  })
})
