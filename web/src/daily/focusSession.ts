import type { NextBlock } from './types'

// The focus clock of the daily screens (W04 Task 9). It is worked out from the wall clock, never
// counted: a locked phone runs no timers, and a time from the clock is still right after a lock or
// a refresh. A pause keeps when it began; resume adds its length to pausedMs. Everything here is
// pure and takes `now`, except the three storage functions.

export const SESSION_MAX_AGE_MS = 43_200_000

const MINUTE = 60_000
// The server's range for focused_minutes.
const MIN_FOCUSED = 1
const MAX_FOCUSED = 600

export interface FocusSession {
  v: 2
  blockId: string
  totalMs: number
  startedAt: number
  pausedAt: number | null
  pausedMs: number
}

export function newSession(block: Pick<NextBlock, 'id' | 'minutes'>, now: number): FocusSession {
  return { v: 2, blockId: block.id, totalMs: block.minutes * MINUTE, startedAt: now, pausedAt: null, pausedMs: 0 }
}

export function elapsedMs(s: FocusSession, now: number): number {
  const ms = (s.pausedAt ?? now) - s.startedAt - s.pausedMs
  return Math.min(Math.max(ms, 0), s.totalMs)
}

export function remainingMs(s: FocusSession, now: number): number {
  return s.totalMs - elapsedMs(s, now)
}

// A clock set back before the start keeps the start, the shape parse() accepts back from storage.
export function pause(s: FocusSession, now: number): FocusSession {
  return s.pausedAt === null ? { ...s, pausedAt: Math.max(now, s.startedAt) } : s
}

export function resume(s: FocusSession, now: number): FocusSession {
  if (s.pausedAt === null) return s
  return { ...s, pausedAt: null, pausedMs: s.pausedMs + Math.max(0, now - s.pausedAt) }
}

export function focusedMinutes(s: FocusSession, now: number): number {
  return Math.min(MAX_FOCUSED, Math.max(MIN_FOCUSED, Math.round(elapsedMs(s, now) / MINUTE)))
}

const two = (n: number) => String(n).padStart(2, '0')

// 'mm:ss' under an hour, 'h:mm:ss' from an hour. Rounded up, so the clock reads 00:00 only at the end.
export function clockText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  return h > 0 ? `${String(h)}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`
}

// Storage

export function focusSessionKey(userId: string): string {
  return `whatsnext.focus.${userId}`
}

function defaultStorage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

const isTime = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

// null for anything that is not the documented shape.
function parse(raw: string): FocusSession | null {
  try {
    const o: unknown = JSON.parse(raw)
    if (typeof o !== 'object' || o === null) return null
    const { v, blockId, totalMs, startedAt, pausedAt, pausedMs } = o as Record<string, unknown>
    if (v !== 2 || typeof blockId !== 'string') return null
    if (!isTime(totalMs) || totalMs <= 0 || !isTime(startedAt) || !isTime(pausedMs) || pausedMs < 0) return null
    if (pausedAt !== null && (!isTime(pausedAt) || pausedAt < startedAt)) return null
    return { v: 2, blockId, totalMs, startedAt, pausedAt, pausedMs }
  } catch {
    return null
  }
}

// A session not in the shape, or started more than 12 hours ago, is null and is removed.
export function readSession(
  userId: string,
  now: number,
  storage: Pick<Storage, 'getItem' | 'removeItem'> | undefined = defaultStorage(),
): FocusSession | null {
  if (!storage) return null
  const key = focusSessionKey(userId)
  try {
    const raw = storage.getItem(key)
    if (raw === null) return null
    const s = parse(raw)
    if (s !== null && now - s.startedAt <= SESSION_MAX_AGE_MS) return s
    storage.removeItem(key)
    return null
  } catch {
    return null
  }
}

// A storage that refuses keeps nothing: the clock still runs for this page, and a refresh starts over.
export function writeSession(
  userId: string,
  session: FocusSession,
  storage: Pick<Storage, 'setItem'> | undefined = defaultStorage(),
): void {
  try {
    storage?.setItem(focusSessionKey(userId), JSON.stringify(session))
  } catch {
    // Nothing kept.
  }
}

export function clearSession(userId: string, storage: Pick<Storage, 'removeItem'> | undefined = defaultStorage()): void {
  try {
    storage?.removeItem(focusSessionKey(userId))
  } catch {
    // Nothing to clear that we could reach.
  }
}
