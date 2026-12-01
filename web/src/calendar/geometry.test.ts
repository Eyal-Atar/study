import { describe, expect, it } from 'vitest'
import { makeBlock } from '../test/boardFixtures'
import { busyColumns, gridSpan, HOUR_PX, localMinutes, titleLines, toPx } from './geometry'
import { ghostOf } from './ghost'
import { makeBusy } from './testFixtures'

const TZ = 'Asia/Jerusalem'
const DAYS = ['2026-11-15', '2026-11-16', '2026-11-17']
const none = { days: DAYS, blocks: [], busy: [], wake: '08:00', sleep: '23:00', tz: TZ }

describe('localMinutes', () => {
  it('is more than 1440 just after midnight of the next day', () => {
    expect(localMinutes('2026-11-16T22:30:00Z', '2026-11-16', TZ)).toBe(1470)
  })
  it('is the wall clock on the day the clocks go back', () => {
    expect(localMinutes('2026-10-25T08:00:00Z', '2026-10-25', TZ)).toBe(600)
  })
})

describe('localMinutes at spring forward', () => {
  it('is the wall clock after the clocks go forward', () => {
    expect(localMinutes('2027-03-26T01:00:00Z', '2027-03-26', TZ)).toBe(240)
  })
})

describe('gridSpan', () => {
  it('does not stretch the start for a busy item that is the tail of the night before', () => {
    const busy = makeBusy({ starts_at: '2026-11-16T22:15:00Z', ends_at: '2026-11-16T22:45:00Z' })
    const span = gridSpan({ ...none, sleep: '01:00', busy: [busy] })
    expect(span).toEqual({ startMin: 480, endMin: 1500 })
    expect(busyColumns(busy, DAYS, span, TZ)).toEqual([{ date: '2026-11-16', startMin: 1455, endMin: 1485 }])
  })
  it('keeps the tail of a night whose column is outside the days in its own column', () => {
    const busy = makeBusy({ starts_at: '2026-11-14T22:30:00Z', ends_at: '2026-11-15T07:00:00Z' })
    const span = gridSpan({ ...none, sleep: '01:00', busy: [busy] })
    expect(span.startMin).toBe(480)
    expect(busyColumns(busy, DAYS, span, TZ)).toEqual([{ date: '2026-11-15', startMin: 480, endMin: 540 }])
  })
  it('rounds wake and sleep to whole hours', () => {
    expect(gridSpan(none)).toEqual({ startMin: 480, endMin: 1380 })
    expect(gridSpan({ ...none, wake: '07:30', sleep: '22:10' })).toEqual({ startMin: 420, endMin: 1380 })
  })
  it('is 08:00–22:00 without /me and without items', () => {
    expect(gridSpan({ ...none, wake: null, sleep: null })).toEqual({ startMin: 480, endMin: 1320 })
  })
  it('stretches to a block that ends at 00:30 of the next date, by its study_date', () => {
    const block = makeBlock({ study_date: '2026-11-16', starts_at: '2026-11-16T21:00:00Z', ends_at: '2026-11-16T22:30:00Z' })
    expect(gridSpan({ ...none, blocks: [block] }).endMin).toBe(1500)
  })
  it('stretches to an item that ends at 03:00 and stops at 26:00', () => {
    const busy = makeBusy({ starts_at: '2026-11-16T20:00:00Z', ends_at: '2026-11-17T01:00:00Z' })
    expect(gridSpan({ ...none, busy: [busy] }).endMin).toBe(1560)
    const late = makeBusy({ starts_at: '2026-11-16T20:00:00Z', ends_at: '2026-11-17T04:00:00Z' })
    expect(gridSpan({ ...none, busy: [late] }).endMin).toBe(1560)
  })
  it('starts at the hour of an item earlier than waking', () => {
    const busy = makeBusy({ starts_at: '2026-11-16T04:30:00Z', ends_at: '2026-11-16T06:00:00Z' })
    expect(gridSpan({ ...none, busy: [busy] }).startMin).toBe(360)
  })
  it('treats a sleep time before waking as after midnight', () => {
    expect(gridSpan({ ...none, sleep: '01:00' }).endMin).toBe(1500)
  })
  it('ignores a block outside the days', () => {
    const block = makeBlock({ study_date: '2026-11-30', starts_at: '2026-11-30T21:00:00Z', ends_at: '2026-11-30T22:30:00Z' })
    expect(gridSpan({ ...none, blocks: [block] }).endMin).toBe(1380)
  })
})

describe('busyColumns', () => {
  const span = { startMin: 480, endMin: 1380 }
  it('puts a 22:00–06:00 shift in the column it starts in, cut at the span end', () => {
    const shift = makeBusy({ starts_at: '2026-11-16T20:00:00Z', ends_at: '2026-11-17T04:00:00Z' })
    expect(busyColumns(shift, DAYS, span, TZ)).toEqual([{ date: '2026-11-16', startMin: 1320, endMin: 1380 }])
  })
  it('puts the tail of that shift in the column before when the span reaches past midnight', () => {
    const wide = { startMin: 480, endMin: 1560 }
    const tail = makeBusy({ starts_at: '2026-11-16T22:00:00Z', ends_at: '2026-11-17T04:00:00Z' })
    expect(busyColumns(tail, DAYS, wide, TZ)).toEqual([{ date: '2026-11-16', startMin: 1440, endMin: 1560 }])
  })
  // S29 Task 12: cut at midnight, an event of several days is drawn in each of its days.
  it('draws busy time of two nights in every column it covers, the hanging part and the rest apart', () => {
    const wide = { startMin: 480, endMin: 1560 }
    // 22:00 on the 16th to 10:00 on the 18th in Jerusalem.
    const trip = makeBusy({ starts_at: '2026-11-16T20:00:00Z', ends_at: '2026-11-18T08:00:00Z' })
    expect(busyColumns(trip, ['2026-11-16', '2026-11-17', '2026-11-18'], wide, TZ)).toEqual([
      { date: '2026-11-16', startMin: 1320, endMin: 1560 },
      { date: '2026-11-17', startMin: 480, endMin: 1560 },
      { date: '2026-11-18', startMin: 480, endMin: 600 },
    ])
    // Without its last day on screen, the last piece only hangs under the day before.
    expect(busyColumns(trip, DAYS, wide, TZ)).toEqual([
      { date: '2026-11-16', startMin: 1320, endMin: 1560 },
      { date: '2026-11-17', startMin: 480, endMin: 1560 },
    ])
  })
  it('is empty outside the days or the span', () => {
    expect(busyColumns(makeBusy({ starts_at: '2026-12-01T08:00:00Z', ends_at: '2026-12-01T09:00:00Z' }), DAYS, span, TZ)).toEqual([])
    expect(busyColumns(makeBusy({ starts_at: '2026-11-16T01:00:00Z', ends_at: '2026-11-16T02:00:00Z' }), DAYS, span, TZ)).toEqual([])
  })
})

describe('toPx and titleLines', () => {
  it('measures from the start of the span', () => {
    expect(toPx(600, { startMin: 480, endMin: 1380 }, HOUR_PX.desktop)).toBe(96)
    expect(HOUR_PX).toEqual({ desktop: 48, phone: 60 })
  })
  it('fits the title to the height (decision 5)', () => {
    // The week has one title line (S58): the time from 32px, so a block of 45 minutes (33px) has it.
    expect(titleLines(31, 'week')).toEqual({ lines: 1, meta: false })
    expect(titleLines(32, 'week')).toEqual({ lines: 1, meta: true })
    expect(titleLines(33, 'week')).toEqual({ lines: 1, meta: true })
    expect(titleLines(45, 'week')).toEqual({ lines: 1, meta: true })
    expect(titleLines(80, 'week')).toEqual({ lines: 1, meta: true })
    expect(titleLines(45, 'day')).toEqual({ lines: 1, meta: true })
    expect(titleLines(30, 'day')).toEqual({ lines: 1, meta: false })
  })
})

describe('ghostOf', () => {
  it('takes the id and colour of the block and the minutes of the new times', () => {
    const block = makeBlock({ id: 'b9', exam_color_index: 3, task_kind: 'practice' })
    const ghost = ghostOf(block, '2026-11-16T08:00:00Z', '2026-11-16T09:30:00Z', '2026-11-16', TZ, 'target', 'Here')
    expect(ghost).toMatchObject({ id: 'b9', date: '2026-11-16', startMin: 600, endMin: 690, colorIndex: 3, kind: 'practice', tone: 'target', label: 'Here' })
  })
})
