import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  clearSession,
  clockText,
  elapsedMs,
  focusedMinutes,
  focusSessionKey,
  newSession,
  pause,
  readSession,
  remainingMs,
  resume,
  SESSION_MAX_AGE_MS,
  writeSession,
  type FocusSession,
} from './focusSession'

// The focus clock of the daily screens (W04 Task 9): from wall time, with pause and resume.

const MIN = 60_000
const T0 = Date.parse('2026-12-06T10:00:00Z')
const block = { id: 'b1', minutes: 45 }

beforeEach(() => {
  window.localStorage.clear()
})
afterEach(() => {
  window.localStorage.clear()
})

describe('the clock', () => {
  it('a new session holds the whole block and nothing has passed', () => {
    const s = newSession(block, T0)
    expect(s).toEqual({ v: 2, blockId: 'b1', totalMs: 45 * MIN, startedAt: T0, pausedAt: null, pausedMs: 0 })
    expect(elapsedMs(s, T0)).toBe(0)
    expect(remainingMs(s, T0)).toBe(45 * MIN)
  })

  it('moves with the wall clock', () => {
    const s = newSession(block, T0)
    expect(elapsedMs(s, T0 + 10 * MIN)).toBe(10 * MIN)
    expect(remainingMs(s, T0 + 10 * MIN)).toBe(35 * MIN)
  })

  it('a pause stops it, and the paused time is not counted after resume', () => {
    let s = newSession(block, T0)
    s = pause(s, T0 + 10 * MIN)
    expect(remainingMs(s, T0 + 30 * MIN)).toBe(35 * MIN)
    s = resume(s, T0 + 30 * MIN)
    expect(s.pausedAt).toBeNull()
    expect(s.pausedMs).toBe(20 * MIN)
    expect(remainingMs(s, T0 + 35 * MIN)).toBe(30 * MIN)
  })

  it('two pauses add up', () => {
    let s = newSession(block, T0)
    s = resume(pause(s, T0 + 5 * MIN), T0 + 8 * MIN)
    s = resume(pause(s, T0 + 10 * MIN), T0 + 14 * MIN)
    expect(s.pausedMs).toBe(7 * MIN)
    expect(elapsedMs(s, T0 + 20 * MIN)).toBe(13 * MIN)
  })

  it('pause on a paused session and resume on a running one change nothing', () => {
    const s = pause(newSession(block, T0), T0 + MIN)
    expect(pause(s, T0 + 5 * MIN)).toBe(s)
    const r = newSession(block, T0)
    expect(resume(r, T0 + 5 * MIN)).toBe(r)
  })

  it('stops at the end, and stays at zero', () => {
    const s = newSession(block, T0)
    expect(remainingMs(s, T0 + 45 * MIN)).toBe(0)
    expect(remainingMs(s, T0 + 3 * 60 * MIN)).toBe(0)
    expect(elapsedMs(s, T0 + 3 * 60 * MIN)).toBe(45 * MIN)
  })

  it('a clock set back before the start reads nothing passed', () => {
    expect(elapsedMs(newSession(block, T0), T0 - MIN)).toBe(0)
  })
})

describe('pause with a clock set back', () => {
  it('a pause before the start keeps the start, so the stored session reads back the same', () => {
    const s = pause(newSession(block, T0), T0 - 5 * MIN)
    expect(s.pausedAt).toBe(T0)
    writeSession('u1', s)
    expect(readSession('u1', T0 + MIN)).toEqual(s)
  })
})

describe('clockText', () => {
  it('mm:ss under an hour, h:mm:ss from an hour, rounded up to the second', () => {
    expect(clockText(45 * MIN)).toBe('45:00')
    expect(clockText(59_000)).toBe('00:59')
    expect(clockText(58_001)).toBe('00:59')
    expect(clockText(90 * MIN)).toBe('1:30:00')
    expect(clockText(60 * MIN)).toBe('1:00:00')
    expect(clockText(0)).toBe('00:00')
    expect(clockText(-5)).toBe('00:00')
  })
})

describe('focusedMinutes', () => {
  it('the elapsed minutes, rounded, at least 1 and at most 600', () => {
    const s = newSession(block, T0)
    expect(focusedMinutes(s, T0)).toBe(1)
    expect(focusedMinutes(s, T0 + 20_000)).toBe(1)
    expect(focusedMinutes(s, T0 + 12 * MIN + 31_000)).toBe(13)
    expect(focusedMinutes(s, T0 + 12 * MIN + 29_000)).toBe(12)
    const long = newSession({ id: 'b2', minutes: 900 }, T0)
    expect(focusedMinutes(long, T0 + 900 * MIN)).toBe(600)
  })

  it('paused time is not focus', () => {
    const s = resume(pause(newSession(block, T0), T0 + 10 * MIN), T0 + 40 * MIN)
    expect(focusedMinutes(s, T0 + 45 * MIN)).toBe(15)
  })
})

describe('storage', () => {
  const stored = (s: unknown) => {
    window.localStorage.setItem(focusSessionKey('u1'), JSON.stringify(s))
  }

  it('the key is per user, under whatsnext', () => {
    expect(focusSessionKey('u1')).toBe('whatsnext.focus.u1')
  })

  it('writes and reads back, per user', () => {
    const s = pause(newSession(block, T0), T0 + MIN)
    writeSession('u1', s)
    expect(readSession('u1', T0 + 2 * MIN)).toEqual(s)
    expect(readSession('u2', T0 + 2 * MIN)).toBeNull()
  })

  it('clears', () => {
    writeSession('u1', newSession(block, T0))
    clearSession('u1')
    expect(window.localStorage.getItem(focusSessionKey('u1'))).toBeNull()
    expect(readSession('u1', T0)).toBeNull()
  })

  it('a broken value is null, and is removed', () => {
    window.localStorage.setItem(focusSessionKey('u1'), '{not json')
    expect(readSession('u1', T0)).toBeNull()
    expect(window.localStorage.getItem(focusSessionKey('u1'))).toBeNull()
  })

  it.each([
    ['the old shape', { v: 1, blockId: 'b1', startedAt: T0, endsAt: T0 + MIN, fiveEndsAt: null }],
    ['no block', { v: 2, totalMs: MIN, startedAt: T0, pausedAt: null, pausedMs: 0 }],
    ['a total of zero', { v: 2, blockId: 'b1', totalMs: 0, startedAt: T0, pausedAt: null, pausedMs: 0 }],
    ['a negative pause', { v: 2, blockId: 'b1', totalMs: MIN, startedAt: T0, pausedAt: null, pausedMs: -1 }],
    ['a pause before the start', { v: 2, blockId: 'b1', totalMs: MIN, startedAt: T0, pausedAt: T0 - 1, pausedMs: 0 }],
    ['a text time', { v: 2, blockId: 'b1', totalMs: MIN, startedAt: String(T0), pausedAt: null, pausedMs: 0 }],
    ['null', null],
  ])('%s is null, and is removed', (_name, value) => {
    stored(value)
    expect(readSession('u1', T0)).toBeNull()
    expect(window.localStorage.getItem(focusSessionKey('u1'))).toBeNull()
  })

  it('a session older than 12 hours is null, and is removed', () => {
    const s: FocusSession = newSession(block, T0)
    writeSession('u1', s)
    expect(readSession('u1', T0 + SESSION_MAX_AGE_MS)).toEqual(s)
    expect(readSession('u1', T0 + SESSION_MAX_AGE_MS + 1)).toBeNull()
    expect(window.localStorage.getItem(focusSessionKey('u1'))).toBeNull()
  })

  it('the old archi.focus key is not read', () => {
    window.localStorage.setItem('archi.focus.u1', JSON.stringify(newSession(block, T0)))
    expect(readSession('u1', T0)).toBeNull()
  })

  it('a storage that throws reads null and does not throw on write or clear', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
    }
    expect(() => {
      writeSession('u1', newSession(block, T0), blocked)
    }).not.toThrow()
    expect(readSession('u1', T0, blocked)).toBeNull()
    expect(() => {
      clearSession('u1', blocked)
    }).not.toThrow()
  })
})
