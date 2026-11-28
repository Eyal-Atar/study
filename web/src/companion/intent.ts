import { useSyncExternalStore } from 'react'

// What the student asked Archi's sheet to hand over to a screen (S40): one waiting intent, kept
// outside React like celebrate/inbox.ts so it survives the sheet closing and the route changing.
// It has no subscription of its own to hold, so StrictMode's double effects cannot duplicate it.
export type ArchiIntent = 'review' | 'report' | 'day' | 'freeTime'

export const INTENT_TTL_MS = 30_000

let waiting: { intent: ArchiIntent; at: number } | null = null
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of [...listeners]) listener()
}

// A new intent replaces the one that waits.
export function sendIntent(intent: ArchiIntent, now: number = Date.now()): void {
  waiting = { intent, at: now }
  notify()
}

// The intent, once; an older one than the TTL is dropped and reads as none.
export function takeIntent(now: number): ArchiIntent | null {
  if (waiting === null) return null
  const { intent, at } = waiting
  waiting = null
  notify()
  return now - at > INTENT_TTL_MS ? null : intent
}

export function clearIntent(): void {
  if (waiting === null) return
  waiting = null
  notify()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function isWaiting(): boolean {
  return waiting !== null
}

export function useIntentWaiting(): boolean {
  return useSyncExternalStore(subscribe, isWaiting, isWaiting)
}
