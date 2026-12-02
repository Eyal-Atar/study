import { describe, expect, it } from 'vitest'
import { buildTime } from './buildTime'

describe('buildTime', () => {
  it('0 to 3 exams: under a minute', () => {
    for (const exams of [0, 1, 3]) expect(buildTime(exams)).toEqual({ kind: 'underMinute' })
  })

  it('4 to 6 exams: 1–2 minutes', () => {
    for (const exams of [4, 6]) expect(buildTime(exams)).toEqual({ kind: 'minutes', min: 1, max: 2 })
  })

  it('7 exams or more: 2–3 minutes', () => {
    for (const exams of [7, 12]) expect(buildTime(exams)).toEqual({ kind: 'minutes', min: 2, max: 3 })
  })

  it('a negative count reads as no exam', () => {
    expect(buildTime(-1)).toEqual({ kind: 'underMinute' })
  })
})
