import { describe, expect, it } from 'vitest'
import { dayOf, dayShort, timeOf, todayIn, weekdayLong, weekdayNarrow } from './time'

describe('daily time', () => {
  it('gives the narrow weekday letters of a Sunday to Saturday week in each language', () => {
    const week = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']
    expect(week.map((d) => weekdayNarrow(d, 'en'))).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    const he = week.map((d) => weekdayNarrow(d, 'he'))
    expect(he[0]).toMatch(/^א/)
    expect(he[6]).toMatch(/^ש/)
    expect(new Set(he).size).toBe(7)
  })

  it('gives the long weekday', () => {
    expect(weekdayLong('2026-12-06', 'en')).toBe('Sunday')
    expect(weekdayLong('2026-12-06', 'he')).toBe('יום ראשון')
  })

  it('writes a time on a 24-hour clock in the given zone', () => {
    expect(timeOf('2026-12-06T07:05:00Z', 'en', 'Asia/Jerusalem')).toBe('09:05')
    expect(timeOf('2026-12-06T22:30:00Z', 'he', 'Asia/Jerusalem')).toBe('00:30')
  })

  it('writes a calendar day without moving it', () => {
    expect(dayOf('2026-12-06', 'en')).toContain('6')
    expect(dayOf('2026-12-06', 'he')).toContain('6')
  })

  it('gives today in the zone, not in UTC', () => {
    const now = new Date('2026-12-06T22:30:00Z')
    expect(todayIn('Asia/Jerusalem', now)).toBe('2026-12-07')
    expect(todayIn('UTC', now)).toBe('2026-12-06')
  })
})

describe('dayShort', () => {
  it('is the short weekday and the number, in the language and with no timezone moving it', () => {
    expect(dayShort('2026-11-16', 'en')).toBe('Mon 16')
    expect(dayShort('2026-11-16', 'he')).toBe('יום ב׳ 16')
    expect(dayShort('2026-11-16', 'he')).not.toBe(dayShort('2026-11-17', 'he'))
  })
})
