import { useCallback, useEffect, useRef, useState } from 'react'
import { useBoardUserId } from '../board/api'
import {
  clearSession,
  focusedMinutes as minutesOf,
  newSession,
  pause,
  readSession,
  remainingMs as remainingOf,
  resume,
  writeSession,
  type FocusSession,
} from './focusSession'
import type { NextBlock } from './types'

const TICK_MS = 1000

export interface FocusTimer {
  remainingMs: number
  paused: boolean
  toggle: () => void
  stop: () => void
  // Read when Done is pressed, from the wall clock of that moment.
  focusedMinutes: () => number
}

function start(userId: string | null, block: Pick<NextBlock, 'id' | 'minutes'>): FocusSession {
  const now = Date.now()
  const kept = userId === null ? null : readSession(userId, now)
  return kept !== null && kept.blockId === block.id ? kept : newSession(block, now)
}

// The focus clock of one block (W04 Task 9). A session kept on the device for the same block goes
// on (running after a refresh, paused after the screen was left); otherwise a new one starts. The time is the wall clock's: a
// tick once a second only redraws while it runs and the page is visible, and the page coming back
// (visibilitychange, pageshow) reads the clock at once. At zero it stays at zero and does nothing.
// The block is read once, on mount: a screen that can change blocks mounts it with key={block.id}.
// stop() ends it for good: the kept session is removed, and no toggle or render writes it back.
export function useFocusTimer(block: Pick<NextBlock, 'id' | 'minutes'>): FocusTimer {
  const userId = useBoardUserId()
  const [session, setSession] = useState(() => start(userId, block))
  const [now, setNow] = useState(() => Date.now())
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible')

  // After stop the session is over: nothing writes it back, though the screen may be drawn a moment more.
  const stopped = useRef(false)

  // The session is kept on every change. Leaving the screen (a back gesture, the browser's Back, any
  // navigation) unmounts it, and the cleanup keeps the session paused at that moment, so coming back to
  // the block shows the time that was really left, paused, and Done sends only the minutes before
  // leaving (final review I2). A refresh or a closed tab runs no cleanup, so there the session goes on
  // by the wall clock. The cleanup also runs before each new session is kept, and under StrictMode
  // between its two mounts; the setup that follows writes the running session back, so neither pauses
  // anything. After stop (and so after Done) nothing is written back.
  useEffect(() => {
    if (userId === null || stopped.current) return
    writeSession(userId, session)
    return () => {
      if (!stopped.current) writeSession(userId, pause(session, Date.now()))
    }
  }, [userId, session])

  useEffect(() => {
    const look = () => {
      setVisible(document.visibilityState === 'visible')
      setNow(Date.now())
    }
    document.addEventListener('visibilitychange', look)
    window.addEventListener('pageshow', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      window.removeEventListener('pageshow', look)
    }
  }, [])

  const remainingMs = remainingOf(session, now)
  const paused = session.pausedAt !== null
  const ticking = !paused && visible && remainingMs > 0

  useEffect(() => {
    if (!ticking) return
    const id = window.setInterval(() => {
      setNow(Date.now())
    }, TICK_MS)
    return () => {
      window.clearInterval(id)
    }
  }, [ticking])

  const toggle = useCallback(() => {
    if (stopped.current) return
    const at = Date.now()
    setSession((s) => (s.pausedAt === null ? pause(s, at) : resume(s, at)))
    setNow(at)
  }, [])

  const stop = useCallback(() => {
    stopped.current = true
    if (userId !== null) clearSession(userId)
  }, [userId])

  const focusedMinutes = useCallback(() => minutesOf(session, Date.now()), [session])

  return { remainingMs, paused, toggle, stop, focusedMinutes }
}
