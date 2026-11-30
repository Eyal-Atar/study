import { useLayoutEffect, useSyncExternalStore } from 'react'

// One Archi on the screen (S58, Eyal's C10): a screen that draws him in its own content (the empty
// calendar, the empty list of exams) says so here, and the anchor stays away while it does.
// Why a count and not a look at the cache: a screen is "empty" by a rule of its own (the calendar's
// `empty` counts blocks, the review and what did not fit, not exams), and only the part that draws
// him knows it does. A count, so two such parts at once leave in either order.
// In a layout effect, so the frame in which he first shows in the content never shows the anchor too.

let count = 0
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const shown = () => count > 0

// Called by a part that draws Archi in the content, for as long as it is mounted.
export function useArchiInContent(): void {
  useLayoutEffect(() => {
    count += 1
    emit()
    return () => {
      count -= 1
      emit()
    }
  }, [])
}

// Whether a part of the screen draws Archi now.
export function useArchiShownInContent(): boolean {
  return useSyncExternalStore(subscribe, shown, () => false)
}
