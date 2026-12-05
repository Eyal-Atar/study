import type { QueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'
import { boardKey, useBoardUserId } from '../board/api'
import type { Block } from '../board/types'
import { advanceNext } from './afterDone'
import { nextKey } from './api'
import type { Next } from './types'

// The one write that waits for the network (S56, Eyal's decision of 29.11): Done on the focus screen
// without a network is kept here, on the device, and PendingDoneSync sends it once the connection is
// back. The block's id goes to the server, with `at` as completed_at (when it was pressed) and, when
// the press came from a focus session, the whole minutes of focus (S48 Task 9). Cleared on sign-out,
// as the snapshot is.

export const MAX_PENDING_DONE = 50

export interface PendingDone {
  blockId: string
  at: number
  // Whole minutes of focus, 1..600 (the server's range); absent for a press with no session.
  focusedMinutes?: number
}

type Reader = Pick<Storage, 'getItem' | 'removeItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function pendingDoneKey(userId: string): string {
  return `archi.pendingDone.${userId}`
}

function defaultStorage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

// null for anything that is not the documented shape: {"v":2,"items":[{"blockId","at","focusedMinutes"?}]}.
// v 1 (no focusedMinutes) is still read, since such items already sit in users' queues; it is written
// back as v 2 on the next write.
function parse(raw: string): PendingDone[] | null {
  try {
    const o: unknown = JSON.parse(raw)
    if (typeof o !== 'object' || o === null) return null
    const r = o as Record<string, unknown>
    if ((r.v !== 1 && r.v !== 2) || !Array.isArray(r.items)) return null
    const items: PendingDone[] = []
    for (const item of r.items as unknown[]) {
      // One malformed item is skipped; the rest of the queue is still waiting to be sent.
      if (typeof item !== 'object' || item === null) continue
      const { blockId, at, focusedMinutes } = item as Record<string, unknown>
      if (typeof blockId !== 'string' || typeof at !== 'number' || !Number.isFinite(at)) continue
      // A value the server would refuse is dropped, not the press: Done must never fail on it.
      const minutes =
        typeof focusedMinutes === 'number' && Number.isInteger(focusedMinutes) && focusedMinutes >= 1 && focusedMinutes <= 600
          ? focusedMinutes
          : undefined
      items.push(minutes === undefined ? { blockId, at } : { blockId, at, focusedMinutes: minutes })
    }
    return items
  } catch {
    return null
  }
}

// When storage throws, each user's queue lives here until a refresh (or a sign-out clears it).
const memory = new Map<string, PendingDone[]>()
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((l) => {
    l()
  })
}

export function readPending(userId: string, storage: Reader | undefined = defaultStorage()): PendingDone[] {
  const kept = memory.get(userId)
  if (kept !== undefined) return kept
  if (!storage) return []
  const key = pendingDoneKey(userId)
  try {
    const raw = storage.getItem(key)
    if (raw === null) return []
    const items = parse(raw)
    if (items !== null) return items
    storage.removeItem(key)
    return []
  } catch {
    return []
  }
}

function write(userId: string, items: PendingDone[], storage: Writer | undefined) {
  try {
    if (!storage) throw new Error('no storage')
    const key = pendingDoneKey(userId)
    if (items.length === 0) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify({ v: 2, items }))
    memory.delete(userId)
  } catch {
    memory.set(userId, items)
  }
  notify()
}

// The same block twice is one item (the first press); past the limit the oldest goes first.
export function addPending(
  userId: string,
  blockId: string,
  at: number,
  focusedMinutes?: number,
  storage: Writer | undefined = defaultStorage(),
): void {
  const items = readPending(userId, storage)
  if (items.some((i) => i.blockId === blockId)) return
  const item: PendingDone = focusedMinutes === undefined ? { blockId, at } : { blockId, at, focusedMinutes }
  write(userId, [...items, item].slice(-MAX_PENDING_DONE), storage)
}

export function removePending(userId: string, blockId: string, storage: Writer | undefined = defaultStorage()): void {
  const items = readPending(userId, storage)
  if (!items.some((i) => i.blockId === blockId)) return
  write(
    userId,
    items.filter((i) => i.blockId !== blockId),
    storage,
  )
}

export function clearPending(userId: string, storage: Pick<Storage, 'removeItem'> | undefined = defaultStorage()): void {
  memory.delete(userId)
  try {
    storage?.removeItem(pendingDoneKey(userId))
  } catch {
    // Nothing was written there either: every write to it failed into memory.
  }
  notify()
}

function minutesOf(block: Block): number {
  return Math.round((Date.parse(block.ends_at) - Date.parse(block.starts_at)) / 60_000)
}

// One board answer with the waiting blocks done. GET /today also carries minutes, which move from
// planned to done with each block. The same object back when nothing in it waits and is not done.
function markWaitingDone(data: { blocks: Block[] }, waiting: Set<string>): object {
  let moved = 0
  const blocks = data.blocks.map((block): Block => {
    if (!waiting.has(block.id) || block.status === 'done') return block
    if (block.status === 'planned') moved += minutesOf(block)
    return { ...block, status: 'done', state: 'done' }
  })
  if (blocks.every((block, i) => block === data.blocks[i])) return data
  const r = data as { planned_minutes?: unknown; done_minutes?: unknown }
  const done = blocks.reduce((sum, b, i) => sum + (b !== data.blocks[i] ? minutesOf(b) : 0), 0)
  if (typeof r.planned_minutes !== 'number' || typeof r.done_minutes !== 'number') return { ...data, blocks }
  return {
    ...data,
    blocks,
    planned_minutes: Math.max(0, r.planned_minutes - moved),
    done_minutes: Math.max(0, r.done_minutes + done),
  }
}

function isNext(data: unknown): data is Next {
  return typeof data === 'object' && data !== null && 'state' in data && 'today' in data && 'week' in data
}

// Every board answer in the cache shows the waiting blocks done: a snapshot restored while auth is
// offline (when no snapshot is written, so the Done in it is still planned), and a today, plan or
// next answer that comes before the queue is sent. GET /next moves on past each waiting block
// (advanceNext), which takes it out of the answer, so a second call changes nothing. Only a query
// that changes is written, so calling it from a cache listener does not loop; its time stays, so
// its staleness does.
export function applyPending(client: QueryClient, userId: string): void {
  const waiting = new Set(readPending(userId).map((i) => i.blockId))
  if (waiting.size === 0) return
  for (const query of client.getQueryCache().findAll({ queryKey: boardKey(userId) })) {
    const before: unknown = query.state.data
    if (typeof before !== 'object' || before === null || !Array.isArray((before as { blocks?: unknown }).blocks)) continue
    const data = markWaitingDone(before as { blocks: Block[] }, waiting)
    if (data !== before) client.setQueryData(query.queryKey, data, { updatedAt: query.state.dataUpdatedAt })
  }
  const key = nextKey(userId)
  const state = client.getQueryState(key)
  const before: unknown = client.getQueryData(key)
  if (!isNext(before)) return
  let next = before
  for (const id of waiting) next = advanceNext(next, id)
  if (next !== before) client.setQueryData(key, next, { updatedAt: state?.dataUpdatedAt })
}

// How many Done presses of the signed-in user wait for the network; follows other tabs too.
export function usePendingCount(): number {
  const userId = useBoardUserId()
  const subscribe = useCallback(
    (onChange: () => void) => {
      listeners.add(onChange)
      const onStorage = (event: StorageEvent) => {
        if (userId !== null && (event.key === null || event.key === pendingDoneKey(userId))) onChange()
      }
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(onChange)
        window.removeEventListener('storage', onStorage)
      }
    },
    [userId],
  )
  const count = useCallback(() => (userId === null ? 0 : readPending(userId).length), [userId])
  return useSyncExternalStore(subscribe, count, () => 0)
}
