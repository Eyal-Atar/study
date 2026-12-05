import { describe, expect, it } from 'vitest'
import { boxOf, dayGrid, HOUR, hoursOf, nowTop, openingScroll } from './dayGeometry'

// The geometry of the day view (W04 Task 12), against the numbers of the canvas (Calendar.dc.html).

describe('boxOf', () => {
  it('gives the box of the canvas: 16:00 for 45 minutes, on a day that starts at 12:00', () => {
    expect(HOUR).toBe(54)
    expect(boxOf({ start: 16, end: 16.75 }, 12)).toEqual({ top: 217, height: 38, tall: true })
  })

  it('a block of half an hour is 24px high, with no room for a second line', () => {
    expect(boxOf({ start: 17.25, end: 17.75 }, 12)).toEqual({ top: 285, height: 24, tall: false })
  })

  it('two hours of busy time from the first hour start 1px under its line', () => {
    expect(boxOf({ start: 12, end: 14 }, 12)).toEqual({ top: 1, height: 105, tall: true })
  })

  // Under 25 minutes the height of the time itself cuts the title (20 minutes are 15px, a line is 17).
  it('is never drawn lower than 24px, so the title of a short block is not cut', () => {
    expect(boxOf({ start: 21, end: 21 + 20 / 60 }, 12)).toEqual({ top: 487, height: 24, tall: false })
    expect(boxOf({ start: 9, end: 9 + 10 / 60 }, 8)).toEqual({ top: 55, height: 24, tall: false })
    expect(boxOf({ start: 9, end: 9 + 25 / 60 }, 8).height).toBe(24)
  })
})

describe('dayGrid', () => {
  it('starts at 08:00 and has ten rows when the day asks for no more', () => {
    const grid = dayGrid([{ start: 12, end: 14 }, { start: 16, end: 16.75 }])
    expect(grid).toEqual({ first: 8, rows: 10, height: 540, hours: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17] })
  })

  it('starts at the hour of the first item when it is before 08:00', () => {
    const grid = dayGrid([{ start: 7, end: 7.75 }, { start: 9.5, end: 10 }])
    expect(grid.first).toBe(7)
    expect(grid.rows).toBe(10)
    expect(grid.hours[0]).toBe(7)
  })

  it('rounds the first hour down: an item at 06:40 opens the day at 06:00', () => {
    expect(dayGrid([{ start: 6 + 40 / 60, end: 7.5 }]).first).toBe(6)
  })

  it('goes on to the end of the last item, rounded up: a day that ends at 23:30 ends at 24:00', () => {
    const grid = dayGrid([{ start: 9, end: 10 }, { start: 22.5, end: 23.5 }])
    expect(grid.first).toBe(8)
    expect(grid.rows).toBe(16)
    expect(grid.height).toBe(16 * 54)
    expect(grid.hours.at(-1)).toBe(23)
  })

  it('an item that ends on the hour adds no row after it', () => {
    expect(dayGrid([{ start: 8, end: 19 }]).rows).toBe(11)
  })

  it('has at least ten rows, also for one short item and for none', () => {
    expect(dayGrid([{ start: 9, end: 9.5 }]).rows).toBe(10)
    expect(dayGrid([])).toMatchObject({ first: 8, rows: 10, height: 540 })
  })

  it('an item that runs past midnight keeps its rows: the labels start again from 0', () => {
    const grid = dayGrid([{ start: 23, end: 25.5 }])
    expect(grid.rows).toBe(18)
    expect(grid.hours.slice(-3)).toEqual([23, 0, 1])
  })
})

describe('dayGrid, on today', () => {
  it('goes on to the hour of now when the last item ended before it', () => {
    const grid = dayGrid([{ start: 9, end: 9.75 }, { start: 16, end: 16.75 }], 20 + 10 / 60)
    expect(grid).toMatchObject({ first: 8, rows: 13 })
    expect(grid.hours.at(-1)).toBe(20)
    expect(nowTop(20 + 10 / 60, grid)).toBe(651)
  })

  it('starts at the hour of now when it is before the first item and before 08:00', () => {
    const grid = dayGrid([{ start: 9, end: 9.75 }], 6.5)
    expect(grid).toMatchObject({ first: 6, rows: 10 })
    expect(nowTop(6.5, grid)).toBe(21)
  })

  it('keeps a whole row under now when now is on the hour', () => {
    const grid = dayGrid([{ start: 9, end: 10 }], 22)
    expect(grid.rows).toBe(15)
    expect(grid.hours.at(-1)).toBe(22)
  })

  it('always draws now: every hour of the day is inside the hours it gives', () => {
    const spans = [{ start: 10, end: 11 }, { start: 14, end: 15.5 }]
    for (let hour = 0; hour < 24; hour += 0.25) expect(nowTop(hour, dayGrid(spans, hour)), String(hour)).not.toBeNull()
  })

  it('changes nothing when now is inside the hours of the items', () => {
    const spans = [{ start: 12, end: 14 }, { start: 20, end: 20.5 }]
    expect(dayGrid(spans, 15 + 20 / 60)).toEqual(dayGrid(spans))
  })
})

describe('openingScroll', () => {
  // A phone of 844px. `at` is where the mark is from the top of the page.
  it('leaves the page where it is when the mark, with three hours under it, is in the first window', () => {
    expect(openingScroll(460, 844)).toBeNull()
    expect(openingScroll(682, 844)).toBeNull()
  })

  it('puts the mark an hour under the top of the window when less than three hours are under it', () => {
    expect(openingScroll(683, 844)).toBe(629)
    // 17:20 on a phone of 844px: the block of 19:00 is inside the window.
    expect(openingScroll(275 + 498, 844)).toBe(719)
    expect(openingScroll(932, 844)).toBe(878)
  })
})

describe('hoursOf', () => {
  const TZ = 'Asia/Jerusalem'

  it('is the wall-clock hour of an instant in the timezone, minutes as a fraction', () => {
    // Jerusalem is UTC+2 in November.
    expect(hoursOf('2026-11-16T14:00:00Z', '2026-11-16', TZ)).toBe(16)
    expect(hoursOf('2026-11-16T15:15:00Z', '2026-11-16', TZ)).toBe(17.25)
  })

  it('counts past 24 for an instant after midnight of the day, and below 0 before it', () => {
    expect(hoursOf('2026-11-16T22:00:00Z', '2026-11-16', TZ)).toBe(24)
    expect(hoursOf('2026-11-16T23:30:00Z', '2026-11-16', TZ)).toBe(25.5)
    expect(hoursOf('2026-11-15T21:00:00Z', '2026-11-16', TZ)).toBe(-1)
  })

  it('follows the timezone it is given', () => {
    expect(hoursOf('2026-11-16T14:00:00Z', '2026-11-16', 'UTC')).toBe(14)
  })
})

describe('nowTop', () => {
  const grid = dayGrid([{ start: 12, end: 14 }])

  it('puts the 12px mark of the canvas with its middle on the time: 15:20 from 12:00 is 174', () => {
    expect(nowTop(15 + 20 / 60, { first: 12, rows: 10 })).toBe(174)
  })

  it('is null outside the hours that are drawn', () => {
    expect(nowTop(7.5, grid)).toBeNull()
    expect(nowTop(18.5, grid)).toBeNull()
    expect(nowTop(8, grid)).toBe(-6)
    expect(nowTop(18, grid)).toBe(534)
  })
})
