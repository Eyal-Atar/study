import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addPending, clearPending, MAX_PENDING_DONE, pendingDoneKey, readPending, removePending } from './pendingDone'

// The queue of Done presses made on the focus screen without a network (S56 Task 11), on the device.

function stored(userId: string): unknown {
  const raw = window.localStorage.getItem(pendingDoneKey(userId))
  return raw === null ? null : JSON.parse(raw)
}

// A storage that refuses everything, as Safari's private mode or a full quota does.
const blocked: Storage = {
  length: 0,
  clear: () => {
    throw new Error('blocked')
  },
  getItem: () => {
    throw new Error('blocked')
  },
  key: () => null,
  removeItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
}

beforeEach(() => {
  window.localStorage.clear()
})
afterEach(() => {
  window.localStorage.clear()
})

describe('pendingDone', () => {
  it('the key is per user', () => {
    expect(pendingDoneKey('u1')).toBe('archi.pendingDone.u1')
    expect(MAX_PENDING_DONE).toBe(50)
  })

  it('adds an item in the documented shape, and reads it back', () => {
    addPending('u1', 'b1', 1000)

    expect(stored('u1')).toEqual({ v: 2, items: [{ blockId: 'b1', at: 1000 }] })
    expect(readPending('u1')).toEqual([{ blockId: 'b1', at: 1000 }])
    expect(readPending('u2')).toEqual([])
  })

  it('the same block twice is one item, the first', () => {
    addPending('u1', 'b1', 1000)
    addPending('u1', 'b1', 2000)

    expect(readPending('u1')).toEqual([{ blockId: 'b1', at: 1000 }])
  })

  it('removes one item and keeps the order of the rest; the last one removes the key', () => {
    addPending('u1', 'b1', 1)
    addPending('u1', 'b2', 2)
    addPending('u1', 'b3', 3)
    removePending('u1', 'b2')
    expect(readPending('u1')).toEqual([
      { blockId: 'b1', at: 1 },
      { blockId: 'b3', at: 3 },
    ])

    removePending('u1', 'b1')
    removePending('u1', 'b3')
    expect(readPending('u1')).toEqual([])
    expect(window.localStorage.getItem(pendingDoneKey('u1'))).toBeNull()
  })

  it('keeps at most 50: the 51st drops the oldest', () => {
    for (let i = 0; i < 51; i += 1) addPending('u1', `b${String(i)}`, i)

    const items = readPending('u1')
    expect(items).toHaveLength(MAX_PENDING_DONE)
    expect(items[0]).toEqual({ blockId: 'b1', at: 1 })
    expect(items.at(-1)).toEqual({ blockId: 'b50', at: 50 })
  })

  it('keeps the focused minutes with the press, as v 2', () => {
    addPending('u1', 'b1', 1000, 42)
    addPending('u1', 'b2', 2000)
    expect(stored('u1')).toEqual({ v: 2, items: [{ blockId: 'b1', at: 1000, focusedMinutes: 42 }, { blockId: 'b2', at: 2000 }] })
    expect(readPending('u1')).toEqual([{ blockId: 'b1', at: 1000, focusedMinutes: 42 }, { blockId: 'b2', at: 2000 }])
  })

  it('a v 1 item already in storage is read, with no focused minutes', () => {
    window.localStorage.setItem(pendingDoneKey('u1'), '{"v":1,"items":[{"blockId":"b1","at":1700000000000}]}')
    expect(readPending('u1')).toEqual([{ blockId: 'b1', at: 1700000000000 }])
  })

  it('a focused-minutes value outside 1..600 is dropped, and the press is kept', () => {
    window.localStorage.setItem(pendingDoneKey('u1'), '{"v":2,"items":[{"blockId":"b1","at":1,"focusedMinutes":0},{"blockId":"b2","at":2,"focusedMinutes":900}]}')
    expect(readPending('u1')).toEqual([{ blockId: 'b1', at: 1 }, { blockId: 'b2', at: 2 }])
  })

  it('a broken value is an empty queue, and is removed', () => {
    for (const raw of ['{not json', '{"v":3,"items":[]}', '{"v":1}', 'null']) {
      window.localStorage.setItem(pendingDoneKey('u1'), raw)
      expect(readPending('u1')).toEqual([])
      expect(window.localStorage.getItem(pendingDoneKey('u1'))).toBeNull()
    }
  })

  it('one malformed item is skipped and the rest of the queue is kept', () => {
    window.localStorage.setItem(
      pendingDoneKey('u1'),
      '{"v":2,"items":[{"blockId":"b1","at":1},{"blockId":3,"at":2},null,{"blockId":"b4","at":"x"},{"blockId":"b5","at":5,"focusedMinutes":7}]}',
    )
    expect(readPending('u1')).toEqual([{ blockId: 'b1', at: 1 }, { blockId: 'b5', at: 5, focusedMinutes: 7 }])
  })

  it('clears one user only', () => {
    addPending('u1', 'b1', 1)
    addPending('u2', 'b2', 2)
    clearPending('u1')

    expect(readPending('u1')).toEqual([])
    expect(readPending('u2')).toEqual([{ blockId: 'b2', at: 2 }])
  })

  it('a storage that throws keeps the queue in memory until it is cleared', () => {
    addPending('u9', 'b1', 1, undefined, blocked)
    addPending('u9', 'b2', 2, undefined, blocked)
    expect(readPending('u9', blocked)).toEqual([
      { blockId: 'b1', at: 1 },
      { blockId: 'b2', at: 2 },
    ])

    removePending('u9', 'b1', blocked)
    expect(readPending('u9', blocked)).toEqual([{ blockId: 'b2', at: 2 }])

    clearPending('u9', blocked)
    expect(readPending('u9', blocked)).toEqual([])
  })
})
