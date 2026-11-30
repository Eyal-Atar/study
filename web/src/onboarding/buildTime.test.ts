import { describe, expect, it } from 'vitest'
import { buildMinutes } from './buildTime'

describe('buildMinutes', () => {
  it('no file: 1–2 minutes', () => {
    expect(buildMinutes(0)).toEqual({ min: 1, max: 2 })
  })

  it('1 or 2 files: 2–4 minutes', () => {
    expect(buildMinutes(1)).toEqual({ min: 2, max: 4 })
    expect(buildMinutes(2)).toEqual({ min: 2, max: 4 })
  })

  it('3 to 5 files: 3–6 minutes', () => {
    expect(buildMinutes(3)).toEqual({ min: 3, max: 6 })
    expect(buildMinutes(5)).toEqual({ min: 3, max: 6 })
  })

  it('6 files or more: 5–10 minutes', () => {
    expect(buildMinutes(6)).toEqual({ min: 5, max: 10 })
    expect(buildMinutes(40)).toEqual({ min: 5, max: 10 })
  })

  it('a negative count reads as no file', () => {
    expect(buildMinutes(-3)).toEqual({ min: 1, max: 2 })
  })
})
