import { dehydrate, defaultShouldDehydrateQuery, hydrate, type DehydratedState, type Query, type QueryClient } from '@tanstack/react-query'

// The last calendar, kept on the device. It knows nothing about auth: whoever starts it says who the
// owner is and when to clear (see AuthProvider).
export const SNAPSHOT_KEY = 'studyflow.offline.v1'
// Restored data renders before any refetch, online too: a change to the shape of a saved response
// must bump the version, or the first screen draws the old shape.
const VERSION = 1
export const WRITE_DELAY_MS = 1000
export const MAX_SNAPSHOT_CHARS = 2_000_000
export const MAX_PLAN_RANGES = 4

type Stored = { version: number; userId: string; state: DehydratedState }

const BOARD_PARTS = new Set(['today', 'progress', 'exams', 'next'])

function isPlanKey(key: readonly unknown[]): boolean {
  // ['board', uid, 'plan', from, to]; a longer key (a '...waiting' or '...unsaved' variant) is not saved.
  return key[0] === 'board' && key[2] === 'plan' && key.length === 5 && key[key.length - 1] !== 'waiting'
}

// The closed list of what is saved, for one owner.
function isSavedKey(key: readonly unknown[], userId: string): boolean {
  if (key[1] !== userId) return false
  if (key[0] === 'me' || key[0] === 'exams') return key.length === 2
  // ['tasks', uid, examId]: the progress of each exam, in the sidebar and in the garden.
  if (key[0] === 'tasks') return key.length === 3
  if (key[0] !== 'board') return false
  if (key.length === 3 && typeof key[2] === 'string' && BOARD_PARTS.has(key[2])) return true
  return isPlanKey(key)
}

function buildState(client: QueryClient, userId: string): DehydratedState {
  const state = dehydrate(client, {
    shouldDehydrateQuery: (query: Query) => defaultShouldDehydrateQuery(query) && isSavedKey(query.queryKey, userId),
  })
  const plans = state.queries.filter((q) => isPlanKey(q.queryKey)).sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
  const dropped = new Set(plans.slice(MAX_PLAN_RANGES))
  return { ...state, mutations: [], queries: state.queries.filter((q) => !dropped.has(q)) }
}

// A saved query whose last refetch failed still holds its data, but dehydrate would leave it out:
// on a flaky connection one write would erase it (today, say) from the device.
function hasFailedSaved(client: QueryClient, userId: string): boolean {
  return client
    .getQueryCache()
    .getAll()
    .some((query) => query.state.status === 'error' && query.state.data !== undefined && isSavedKey(query.queryKey, userId))
}

function writeNow(client: QueryClient, getOwner: () => string | null): void {
  try {
    const userId = getOwner()
    if (userId === null) return
    // The previous snapshot stays until every saved query is in success again.
    if (hasFailedSaved(client, userId)) return
    const json = JSON.stringify({ version: VERSION, userId, state: buildState(client, userId) } satisfies Stored)
    if (json.length > MAX_SNAPSHOT_CHARS) return
    localStorage.setItem(SNAPSHOT_KEY, json)
  } catch {
    // Private mode or a full quota: no snapshot, nothing else breaks.
  }
}

// Subscribes to the query cache; one write per burst of successful responses. Returns unsubscribe.
export function startSnapshot(client: QueryClient, getOwner: () => string | null): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    // Only a success writes. 'removed' (queryClient.clear() on sign-out) must not: deleting is clearSnapshot()'s job.
    if (event.type !== 'updated' || event.action.type !== 'success' || timer !== null) return
    timer = setTimeout(() => {
      timer = null
      writeNow(client, getOwner)
    }, WRITE_DELAY_MS)
  })
  return () => {
    unsubscribe()
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
}

function parse(raw: string): Stored | null {
  const value: unknown = JSON.parse(raw)
  if (typeof value !== 'object' || value === null) return null
  const stored = value as { version?: unknown; userId?: unknown; state?: { queries?: unknown } | null }
  if (stored.version !== VERSION || typeof stored.userId !== 'string') return null
  if (typeof stored.state !== 'object' || stored.state === null || !Array.isArray(stored.state.queries)) return null
  return stored as Stored
}

// Loads the snapshot into the client, synchronously, so the first render already has the calendar.
// Returns the owner's userId, or null (and deletes the key) when it is missing, broken or of another
// version. There is no age limit: the saved calendar stays until sign-out (AuthProvider clears it).
export function restoreSnapshot(client: QueryClient): string | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY)
    if (raw === null) return null
    const stored = parse(raw)
    if (stored === null) {
      clearSnapshot()
      return null
    }
    // a saved calendar lives until sign-out (S56). Observers cannot shorten it (query-core's updateGcTime keeps the longest).
    hydrate(client, stored.state, { defaultOptions: { queries: { gcTime: Infinity } } })
    return stored.userId
  } catch {
    clearSnapshot()
    return null
  }
}

export function readSnapshotOwner(): string | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY)
    return raw === null ? null : (parse(raw)?.userId ?? null)
  } catch {
    return null
  }
}

export function clearSnapshot(): void {
  try {
    localStorage.removeItem(SNAPSHOT_KEY)
  } catch {
    // Nothing to do.
  }
}
