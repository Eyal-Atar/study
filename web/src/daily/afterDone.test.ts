import { describe, expect, it } from 'vitest'
import { makeBlock } from '../test/boardFixtures'
import { advanceNext, afterDone } from './afterDone'
import type { Next, NextBlock } from './types'

// The blocks are of the day of makeNext() unless a test says otherwise.
const nb = (id: string, overrides: Partial<NextBlock> = {}): NextBlock => ({
  ...makeBlock({ id, study_date: '2026-12-06' }),
  minutes: 45,
  days_to_exam: 5,
  ...overrides,
})

function makeNext(overrides: Partial<Next> = {}): Next {
  return {
    state: 'task',
    date: '2026-12-06',
    block: nb('a'),
    then: nb('b'),
    move_to: null,
    today: { total: 3, done: 1 },
    week: {
      days: [
        { date: '2026-12-05', done: 0 },
        { date: '2026-12-06', done: 1 },
        { date: '2026-12-07', done: 0 },
      ],
      done: 1,
    },
    ...overrides,
  }
}

describe('afterDone', () => {
  it('counts what is left, adds one to today and to the week, and shows the block after', () => {
    const result = afterDone(makeNext(), 'a')
    expect(result.left).toBe(1)
    expect(result.week).toEqual({
      days: [
        { date: '2026-12-05', done: 0 },
        { date: '2026-12-06', done: 2 },
        { date: '2026-12-07', done: 0 },
      ],
      done: 2,
    })
    expect(result.then?.id).toBe('b')
    expect(result.day).toBe('2026-12-06')
  })

  it('has nothing left and no block after on the last block of the day', () => {
    const result = afterDone(makeNext({ then: null, today: { total: 2, done: 1 } }), 'a')
    expect(result.left).toBe(0)
    expect(result.then).toBeNull()
  })

  it('never goes below zero', () => {
    expect(afterDone(makeNext({ today: { total: 1, done: 1 } }), 'a').left).toBe(0)
  })

  it('on a missed block done now, shows the block that was after it', () => {
    const next = makeNext({ state: 'missed', move_to: '2026-12-06T16:00:00Z' })
    expect(afterDone(next, 'a').then?.id).toBe('b')
  })

  it('shows the current block when the block done is another one', () => {
    expect(afterDone(makeNext(), 'other').then?.id).toBe('a')
  })

  // A missed block is still waiting when another one is done: "then" and "left" must not disagree
  // (never "2 left today." over "That's it for today").
  it('on a missed block, doing another block of today offers the block of today after the missed one', () => {
    const result = afterDone(makeNext({ state: 'missed' }), 'other')
    expect(result.then?.id).toBe('b')
    expect(result.left).toBe(1)
  })

  it('on a missed block, doing the block after it offers the missed block while something is left today', () => {
    const result = afterDone(makeNext({ state: 'missed', today: { total: 3, done: 0 } }), 'b')
    expect(result.left).toBe(2)
    expect(result.then?.id).toBe('a')
  })

  it('on a missed block of an earlier day, doing the block after it with nothing left today offers nothing', () => {
    const missed = nb('a', { study_date: '2026-12-05' })
    const result = afterDone(makeNext({ state: 'missed', block: missed, today: { total: 1, done: 0 } }), 'b')
    expect(result.left).toBe(0)
    expect(result.then).toBeNull()
  })

  // GET /next counts today, and the days of the week, by the study day of each block: a missed block
  // of an earlier day, done now, is a block of that day.
  it('a missed block of an earlier day in this week: today keeps its count, and that day gets the one', () => {
    const missed = nb('a', { study_date: '2026-12-05' })
    const result = afterDone(makeNext({ state: 'missed', block: missed, today: { total: 1, done: 0 } }), 'a')
    expect(result.left).toBe(1)
    expect(result.week).toEqual({
      days: [
        { date: '2026-12-05', done: 1 },
        { date: '2026-12-06', done: 1 },
        { date: '2026-12-07', done: 0 },
      ],
      done: 2,
    })
    expect(result.day).toBe('2026-12-05')
    expect(result.then?.id).toBe('b')
  })

  it('a missed block of last week: today and the week shown keep their counts, and no day gets it', () => {
    const missed = nb('a', { study_date: '2026-11-28' })
    const next = makeNext({ state: 'missed', block: missed, today: { total: 1, done: 0 } })
    const result = afterDone(next, 'a')
    expect(result.left).toBe(1)
    expect(result.week).toEqual(next.week)
    expect(result.day).toBeNull()
  })

  it('a block that GET /next does not hold is taken as one of today', () => {
    const result = afterDone(makeNext({ today: { total: 3, done: 1 } }), 'other')
    expect(result.left).toBe(1)
    expect(result.week.done).toBe(2)
    expect(result.day).toBe('2026-12-06')
  })

  it('leaves the week alone when today is not in it', () => {
    const next = makeNext({ date: '2026-12-20', block: nb('a', { study_date: '2026-12-20' }) })
    expect(afterDone(next, 'a').week.days).toEqual(next.week.days)
    expect(afterDone(next, 'a').week.done).toBe(next.week.done)
    expect(afterDone(next, 'a').day).toBeNull()
  })
})

describe('advanceNext', () => {
  it('moves the next block up, counts the done block and clears move_to', () => {
    const result = advanceNext(makeNext({ state: 'missed', move_to: '2026-12-06T16:00:00Z' }), 'a')
    expect(result.block?.id).toBe('b')
    expect(result.then).toBeNull()
    expect(result.today).toEqual({ total: 3, done: 2 })
    expect(result.week.done).toBe(2)
    expect(result.move_to).toBeNull()
    expect(result.state).toBe('task')
  })

  it('is day_done when no block is left', () => {
    const result = advanceNext(makeNext({ then: null }), 'a')
    expect(result.block).toBeNull()
    expect(result.state).toBe('day_done')
  })

  it('is simulation when the next block is a simulation', () => {
    const result = advanceNext(makeNext({ then: nb('b', { task_kind: 'simulation' }) }), 'a')
    expect(result.state).toBe('simulation')
  })

  it('returns the same object for a block that is not in it', () => {
    const next = makeNext()
    expect(advanceNext(next, 'other')).toBe(next)
  })

  it('when the block done is the one after, keeps the current block and clears the one after', () => {
    const result = advanceNext(makeNext(), 'b')
    expect(result.block?.id).toBe('a')
    expect(result.then).toBeNull()
    expect(result.today).toEqual({ total: 3, done: 2 })
    expect(result.state).toBe('task')
  })

  it('on a missed block, doing the one after keeps the missed card, as GET /next will', () => {
    const result = advanceNext(makeNext({ state: 'missed', move_to: '2026-12-06T16:00:00Z' }), 'b')
    expect(result.block?.id).toBe('a')
    expect(result.then).toBeNull()
    expect(result.state).toBe('missed')
    expect(result.move_to).toBe('2026-12-06T16:00:00Z')
    expect(result.today).toEqual({ total: 3, done: 2 })
  })

  it('a missed block of an earlier day: today keeps its count, and that day of the week gets the one', () => {
    const missed = nb('a', { study_date: '2026-12-05' })
    const result = advanceNext(makeNext({ state: 'missed', block: missed, today: { total: 1, done: 0 } }), 'a')
    expect(result.block?.id).toBe('b')
    expect(result.today).toEqual({ total: 1, done: 0 })
    expect(result.week.days[0]).toEqual({ date: '2026-12-05', done: 1 })
    expect(result.week.done).toBe(2)
  })

  it('a missed block of last week leaves today and the week alone', () => {
    const missed = nb('a', { study_date: '2026-11-28' })
    const next = makeNext({ state: 'missed', block: missed, today: { total: 1, done: 0 } })
    const result = advanceNext(next, 'a')
    expect(result.today).toEqual(next.today)
    expect(result.week).toEqual(next.week)
  })
})
