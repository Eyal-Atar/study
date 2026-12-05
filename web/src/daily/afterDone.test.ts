import { describe, expect, it } from 'vitest'
import { makeBlock } from '../test/boardFixtures'
import { advanceNext, afterDone } from './afterDone'
import type { Next, NextBlock } from './types'

const nb = (id: string, overrides: Partial<NextBlock> = {}): NextBlock => ({ ...makeBlock({ id }), minutes: 45, days_to_exam: 5, ...overrides })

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
        { date: '2026-12-06', done: 2 },
        { date: '2026-12-07', done: 0 },
      ],
      done: 2,
    })
    expect(result.then?.id).toBe('b')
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

  it('shows the current block when the block done is another one, and none if that one is missed', () => {
    expect(afterDone(makeNext(), 'other').then?.id).toBe('a')
    expect(afterDone(makeNext({ state: 'missed' }), 'other').then).toBeNull()
  })

  it('leaves the week alone when today is not in it', () => {
    const next = makeNext({ date: '2026-12-20' })
    expect(afterDone(next, 'a').week.days).toEqual(next.week.days)
    expect(afterDone(next, 'a').week.done).toBe(next.week.done)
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

  it('on a missed block, doing the one after leaves no block and ends the day', () => {
    const result = advanceNext(makeNext({ state: 'missed', move_to: '2026-12-06T16:00:00Z' }), 'b')
    expect(result.block).toBeNull()
    expect(result.state).toBe('day_done')
  })
})
