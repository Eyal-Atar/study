import { describe, expect, it } from 'vitest'
import { fitText } from './truncate'

// A fake measure: every code unit is 10px wide.
const measure = (s: string) => s.length * 10
const MIXED = 'תרגול: malloc ו-free'
const POINTED = 'שָׁלוֹם'
const MARK = /\p{M}/u

describe('fitText', () => {
  it('returns a text that fits as it is', () => {
    expect(fitText(MIXED, MIXED.length * 10, measure)).toBe(MIXED)
    expect(fitText('', 0, measure)).toBe('')
  })

  it('keeps the logical start of a Hebrew name with an English word, and cuts at its end', () => {
    const cut = fitText(MIXED, 120, measure)
    expect(cut.startsWith('תרגול')).toBe(true)
    expect(cut.endsWith('…')).toBe(true)
    expect(cut).not.toContain('free')
    expect(measure(cut)).toBeLessThanOrEqual(120)
    expect(fitText(MIXED, 110, measure)).toBe('תרגול: mal…')
  })

  it('leaves no space before the ellipsis', () => {
    // "תרגול:" + space + "…" would fit in 8; the space is dropped.
    expect(fitText(MIXED, 80, measure)).toBe('תרגול:…')
  })

  it('never cuts a letter from its pointing', () => {
    for (let width = 10; width < POINTED.length * 10; width += 10) {
      const cut = fitText(POINTED, width, measure)
      const prefix = cut.slice(0, -1)
      expect(POINTED.startsWith(prefix)).toBe(true)
      // The next code unit of the full name, after the prefix, is never a mark: no letter loses its points.
      const next = POINTED.slice(prefix.length, prefix.length + 1)
      expect(MARK.test(next)).toBe(false)
      expect(prefix === '' || !MARK.test(prefix.slice(0, 1))).toBe(true)
    }
  })

  it('is only the ellipsis when there is no room', () => {
    expect(fitText(MIXED, 0, measure)).toBe('…')
  })
})
