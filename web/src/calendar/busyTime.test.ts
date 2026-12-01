import { describe, expect, it } from 'vitest'
import { dayPieces, instantOf } from './busyTime'

describe('instantOf', () => {
  it('converts a wall clock in the zone', () => {
    expect(instantOf('2026-11-16', '10:00', 'Asia/Jerusalem')).toBe(Date.parse('2026-11-16T08:00:00Z'))
  })

  it('is right on the day the clock goes back (25 October 2026)', () => {
    expect(instantOf('2026-10-25', '00:30', 'Asia/Jerusalem')).toBe(Date.parse('2026-10-24T21:30:00Z'))
    expect(instantOf('2026-10-25', '03:00', 'Asia/Jerusalem')).toBe(Date.parse('2026-10-25T01:00:00Z'))
  })

  it('refuses a malformed time', () => {
    expect(instantOf('2026-11-16', '', 'Asia/Jerusalem')).toBeNull()
  })
})

// S29 Task 12: busy time across midnight is drawn in the column of every day it covers.
describe('dayPieces', () => {
  const TZ = 'Asia/Jerusalem'

  it('an event from 22:00 to 02:00 the next day is two pieces, to midnight and from midnight', () => {
    // 22:00 and 02:00 in Jerusalem (UTC+2).
    expect(dayPieces({ starts_at: '2026-11-24T20:00:00Z', ends_at: '2026-11-25T00:00:00Z' }, TZ)).toEqual([
      { date: '2026-11-24', starts_at: '2026-11-24T20:00:00.000Z', ends_at: '2026-11-24T22:00:00.000Z' },
      { date: '2026-11-25', starts_at: '2026-11-24T22:00:00.000Z', ends_at: '2026-11-25T00:00:00.000Z' },
    ])
  })

  it('an event of three days is three pieces, the middle one a whole day', () => {
    expect(dayPieces({ starts_at: '2026-11-24T08:00:00Z', ends_at: '2026-11-26T08:00:00Z' }, TZ)).toEqual([
      { date: '2026-11-24', starts_at: '2026-11-24T08:00:00.000Z', ends_at: '2026-11-24T22:00:00.000Z' },
      { date: '2026-11-25', starts_at: '2026-11-24T22:00:00.000Z', ends_at: '2026-11-25T22:00:00.000Z' },
      { date: '2026-11-26', starts_at: '2026-11-25T22:00:00.000Z', ends_at: '2026-11-26T08:00:00.000Z' },
    ])
  })

  it('an event inside one day, or one that ends at midnight, is one piece', () => {
    expect(dayPieces({ starts_at: '2026-11-24T08:00:00Z', ends_at: '2026-11-24T10:00:00Z' }, TZ)).toEqual([
      { date: '2026-11-24', starts_at: '2026-11-24T08:00:00.000Z', ends_at: '2026-11-24T10:00:00.000Z' },
    ])
    expect(dayPieces({ starts_at: '2026-11-24T20:00:00Z', ends_at: '2026-11-24T22:00:00Z' }, TZ)).toHaveLength(1)
  })

  it('cuts at the midnight of the zone across a clock change (25 October 2026, 25 hours)', () => {
    // 22:00 on the 24th (UTC+3) to 02:00 on the 26th (UTC+2): midnights at 21:00Z on the 24th and 22:00Z on the 25th.
    expect(dayPieces({ starts_at: '2026-10-24T19:00:00Z', ends_at: '2026-10-26T00:00:00Z' }, TZ)).toEqual([
      { date: '2026-10-24', starts_at: '2026-10-24T19:00:00.000Z', ends_at: '2026-10-24T21:00:00.000Z' },
      { date: '2026-10-25', starts_at: '2026-10-24T21:00:00.000Z', ends_at: '2026-10-25T22:00:00.000Z' },
      { date: '2026-10-26', starts_at: '2026-10-25T22:00:00.000Z', ends_at: '2026-10-26T00:00:00.000Z' },
    ])
  })
})
