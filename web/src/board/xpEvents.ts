// The moment a block was marked done and earned XP (S32), a level or a badge (S33 decision 2): the
// calendar plays its reward once, and the celebration inbox keeps it for the journal.
//
// An event and not state: the moment happens once, and a refetch of the cache must never play it
// again. The listeners live at the module level, with no tie to React; a component subscribes in an
// effect and returns the unsubscribe as its cleanup.

export interface CompletedEvent {
  blockId: string
  // 0 when the Done earned a level or a badge alone (a part of a split task); XpBurst then stays still.
  xp: number
  // The level after the Done, whether it rose, and the badges it earned, as the server sent them.
  level: number
  levelUp: boolean
  badgesEarned: string[]
}

type Listener = (event: CompletedEvent) => void

const listeners = new Set<Listener>()

export function emitCompleted(event: CompletedEvent): void {
  // A copy: a listener may unsubscribe (itself or another) while the event runs.
  for (const listener of [...listeners]) {
    if (!listeners.has(listener)) continue
    try {
      listener(event)
    } catch (error) {
      // A broken listener must not break the action that emitted (complete's onSuccess would fail
      // and roll the block back); the error still surfaces, outside the action.
      setTimeout(() => {
        throw error
      }, 0)
    }
  }
}

export function onCompleted(listener: Listener): () => void {
  // A wrapper per subscription, so the same function subscribed twice is two subscriptions.
  const entry: Listener = (event) => {
    listener(event)
  }
  listeners.add(entry)
  return () => {
    listeners.delete(entry)
  }
}

// The box a Done was pressed on (S29 Task 12): the same block can have two on screen (the grid and
// another view of it), and the chip must rise from the one under the finger. The press notes it, and the
// burst takes it when the event comes back from the server. A Done with no box (a sheet, the keyboard)
// notes nothing, and the burst falls back to the first box shown.
const origins = new Map<string, Element>()

export function noteXpOrigin(blockId: string, box: Element): void {
  origins.set(blockId, box)
}

// Taken once: a later Done of the same block from a sheet does not fly from an old press.
export function takeXpOrigin(blockId: string): Element | null {
  const box = origins.get(blockId) ?? null
  origins.delete(blockId)
  return box
}

// A Done that failed brings no moment to take the box: it is forgotten with the failure.
export function dropXpOrigin(blockId: string): void {
  origins.delete(blockId)
}
