// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Read from disk: Vitest does not load CSS content into tests.
const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

describe('index.css: a cut name (UserText truncate)', () => {
  // The canvas measure and the DOM layout can differ by a fraction of a pixel; a cut text that still
  // overflows would get a second ellipsis from CSS beside the one the cut already ends with.
  it('a block holding a cut text clips instead of adding an ellipsis of its own', () => {
    const rule = /\.user-text-truncate:has\(\s*>\s*\.user-text-cut\s*\)\s*\{([^}]*)\}/.exec(css)
    expect(rule?.[1]).toMatch(/text-overflow:\s*clip/)
  })
})
