import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useApi } from '../api/ApiContext'
import { ApiError } from '../api/client'
import { boardKey, useBoardUserId } from '../board/api'
import { en } from '../i18n/en'
import { useReadOnly } from '../offline/useReadOnly'
import { progressKey } from '../progress/api'
import { useToast } from '../ui/useToast'
import { applyPending, readPending, removePending, usePendingCount, type PendingDone } from '../daily/pendingDone'

// The body of POST /blocks/{id}/complete for one waiting press: the press time, and the minutes when
// the press came from a session (the queue keeps only 1..600, the server's range).
// A time no date can hold is left out, so the server uses its own now.
function completeBody({ at, focusedMinutes }: PendingDone): { completed_at?: string; focused_minutes?: number } {
  const body: { completed_at?: string; focused_minutes?: number } = {}
  if (Number.isFinite(new Date(at).getTime())) body.completed_at = new Date(at).toISOString()
  if (focusedMinutes !== undefined) body.focused_minutes = focusedMinutes
  return body
}

// Sends the Done presses kept on the device without a network (S56 Task 11), once writes work again:
// a network and a session. One at a time and in order; the server's complete is idempotent, and a
// block it no longer has (404) has nothing left to send. Any other failure stops the run, and the
// next time the condition holds it starts again from what is left; a failure that is not the
// network (one 500) is also tried again when the window comes back into focus or the page is
// visible again (S56 final round), through the same one-run guard. No celebration and no Undo after
// it (planner's decisions 11–12): one toast says how many went.
export function PendingDoneSync() {
  const readOnly = useReadOnly()
  const userId = useBoardUserId()
  const count = usePendingCount()
  const api = useApi()
  const queryClient = useQueryClient()
  const toast = useToast()
  // One run at a time, also under StrictMode (a ref survives its second effect run).
  const running = useRef(false)
  // The network went away during a run: once it ends, look again, since the return may have come
  // while the run was still going and so was skipped.
  const again = useRef(false)
  const [tick, setTick] = useState(0)
  // Whose session it is now: a run started for one user stops when another takes over.
  const currentUser = useRef(userId)
  useLayoutEffect(() => {
    currentUser.current = userId
  }, [userId])

  // While a Done waits, the board shows it done: what the cache holds now (a restored snapshot,
  // before the first paint) and every board answer that lands before the queue is sent.
  useLayoutEffect(() => {
    if (userId === null || count === 0) return
    applyPending(queryClient, userId)
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return
      const key = (event.query as { queryKey: readonly unknown[] }).queryKey
      if (key[0] === 'board' && key[1] === userId) applyPending(queryClient, userId)
    })
  }, [userId, count, queryClient])

  // The window back with the student: look again. A run under way ignores it (the guard below).
  useEffect(() => {
    if (count === 0) return
    const look = () => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1)
    }
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [count])

  useEffect(() => {
    if (running.current) {
      if (readOnly) again.current = true
      return
    }
    if (readOnly || userId === null || count === 0) return
    running.current = true
    again.current = false
    void (async () => {
      let sent = 0
      try {
        for (const item of readPending(userId)) {
          const { blockId } = item
          if (currentUser.current !== userId) break
          const path = `/blocks/${encodeURIComponent(blockId)}/complete`
          try {
            // The press time is the completion time; the minutes go when the press came from a session.
            try {
              await api.post(path, completeBody(item))
            } catch (error) {
              // 422: a device clock ahead of the server's by more than its tolerance. Once more with
              // no body, so the server's own now is used (this item loses its minutes); never for
              // a network error or a 500, and a second failure stops the run as any other.
              if (!(error instanceof ApiError && error.status === 422)) throw error
              await api.post(path)
            }
            sent += 1
          } catch (error) {
            if (!(error instanceof ApiError && error.code === 'not_found')) break
          }
          removePending(userId, blockId)
          if (currentUser.current !== userId) break
        }
      } finally {
        running.current = false
      }
      // Another user's cache and screen now: nothing of this run is theirs to hear about.
      if (sent > 0 && currentUser.current === userId) {
        void queryClient.invalidateQueries({ queryKey: boardKey(userId) })
        void queryClient.invalidateQueries({ queryKey: progressKey(userId) })
        toast.show({ text: en.offline.doneSent(sent), tone: 'success' })
      }
      if (again.current) {
        again.current = false
        setTick((t) => t + 1)
      }
    })()
  }, [readOnly, userId, count, tick, api, queryClient, toast])

  return null
}
