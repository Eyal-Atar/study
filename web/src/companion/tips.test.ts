import { describe, expect, it } from 'vitest'
import { tipIndex } from './tips'

describe('tipIndex', () => {
  it('is stable for one date', () => {
    expect(tipIndex('2026-11-28', 0, 9)).toBe(tipIndex('2026-11-28', 0, 9))
  })
  it('moves to the next tip the next day', () => {
    expect((tipIndex('2026-11-28', 0, 9) + 1) % 9).toBe(tipIndex('2026-11-29', 0, 9))
  })
  it('wraps the step after count', () => {
    expect(tipIndex('2026-11-28', 9, 9)).toBe(tipIndex('2026-11-28', 0, 9))
  })
  it('never negative', () => {
    expect(tipIndex('2026-01-01', -5, 9)).toBeGreaterThanOrEqual(0)
    expect(tipIndex('2026-01-01', -5, 9)).toBeLessThan(9)
  })
  it('is 0 for an empty list', () => {
    expect(tipIndex('2026-11-28', 1, 0)).toBe(0)
  })
})
