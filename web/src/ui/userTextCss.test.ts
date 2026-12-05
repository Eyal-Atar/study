// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest does not load CSS content into tests.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

const escaped = (selector: string) => selector.replace(/[.[\]]/g, '\\$&')
const body = (selector: string) => new RegExp(`(?:^|\\n)${escaped(selector)}\\s*\\{([^}]*)\\}`).exec(css)?.[1]
const at = (selector: string) => new RegExp(`(?:^|\\n)${escaped(selector)}\\s*\\{`).exec(css)?.index ?? -1

describe('index.css: a cut name (UserText truncate)', () => {
  // The canvas measure and the DOM layout can differ by a fraction of a pixel; a cut text that still
  // overflows would get a second ellipsis from CSS beside the one the cut already ends with.
  it('a block holding a cut text clips instead of adding an ellipsis of its own', () => {
    const rule = /\.user-text-truncate:has\(\s*>\s*\.user-text-cut\s*\)\s*\{([^}]*)\}/.exec(css)
    expect(rule?.[1]).toMatch(/text-overflow:\s*clip/)
  })
})

// Since W03 the product is Hebrew or English, so the edge of the interface is no longer the left.
describe('index.css: a cut name sits on the start edge of the screen, in both languages', () => {
  it.each(['.user-text-truncate', '.user-text-clamp'])('%s is not held to the left', (selector) => {
    const rule = body(selector)
    expect(rule, selector).toBeDefined()
    expect(rule).not.toMatch(/text-align:\s*left/)
    expect(rule).toMatch(/text-align:\s*start/)
  })

  // The element is dir="auto", so "start" alone is the side of the TEXT (a Hebrew name on the right
  // of an English screen). The side of the SCREEN is the dir attribute around the name.
  const both = (prefix: string) => `${prefix} .user-text-truncate,\n${prefix} .user-text-clamp`
  const RTL = both("[dir='rtl']")
  const LTR = both("[dir='ltr']")
  const RTL_IN_LTR = both("[dir='ltr'] [dir='rtl']")

  it.each([
    [RTL, 'right'],
    [LTR, 'left'],
    [RTL_IN_LTR, 'right'],
  ])('%s is aligned %s', (selector, side) => {
    const rule = body(selector)
    expect(rule, selector).toBeDefined()
    expect(rule).toMatch(new RegExp(`text-align:\\s*${side};`))
  })

  // All three have the same weight for one class, so the later one wins: a left-to-right island in a
  // Hebrew page matches the first two and must get the second.
  it('the page comes first and an island inside it later', () => {
    expect(at(RTL)).toBeGreaterThan(-1)
    expect(at(LTR)).toBeGreaterThan(at(RTL))
    expect(at(RTL_IN_LTR)).toBeGreaterThan(at(LTR))
  })

  // The build rewrites :dir() to :lang(), the language of the page and not its direction.
  it('does not lean on :dir()', () => {
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toContain(':dir(')
  })
})
