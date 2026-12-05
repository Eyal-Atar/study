import { act, renderHook } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../auth/AuthContext'
import { fakeSession } from '../test/fakeAuth'
import { focusSessionKey, newSession, readSession, writeSession } from './focusSession'
import { useFocusTimer } from './useFocusTimer'

// The focus clock as a hook (W04 Task 9): it keeps its session on the device and reads the wall clock.

const UID = 'user-a'
const MIN = 60_000
const T0 = Date.parse('2026-12-06T10:00:00Z')
const block = { id: 'b1', minutes: 45 }

let visibility: DocumentVisibilityState = 'visible'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <AuthContext
      value={{
        status: 'signed_in',
        session: fakeSession({ id: UID }),
        signInWithGoogle: () => Promise.resolve(),
        signOut: () => Promise.resolve(),
      }}
    >
      {children}
    </AuthContext>
  )
}

const render = (b: { id: string; minutes: number } = block) => renderHook(() => useFocusTimer(b), { wrapper })

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  window.localStorage.clear()
  vi.useFakeTimers({ now: T0 })
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
})

afterEach(() => {
  vi.useRealTimers()
  delete (document as { visibilityState?: unknown }).visibilityState
  window.localStorage.clear()
})

describe('useFocusTimer', () => {
  it('starts a session for the block, keeps it on the device, and ticks once a second', () => {
    const { result } = render()
    expect(result.current.remainingMs).toBe(45 * MIN)
    expect(result.current.paused).toBe(false)
    expect(readSession(UID, T0)?.blockId).toBe('b1')
    advance(1000)
    expect(result.current.remainingMs).toBe(45 * MIN - 1000)
    advance(9000)
    expect(result.current.remainingMs).toBe(45 * MIN - 10_000)
  })

  // A refresh or a closed tab runs no cleanup: the session the page left on the device is still running.
  it('a running session kept on the device (a refresh) goes on by the wall clock', () => {
    writeSession(UID, newSession(block, T0))
    vi.setSystemTime(T0 + 15 * MIN)
    const { result } = render()
    expect(result.current.remainingMs).toBe(30 * MIN)
    expect(result.current.paused).toBe(false)
  })

  // Final review I2: leaving the screen (a back gesture, the browser's Back, any navigation) unmounts it.
  it('leaving pauses the kept session at that moment: mounted again later it is paused on the time of leaving', () => {
    const first = render()
    advance(10 * MIN)
    first.unmount()
    expect(readSession(UID, Date.now())?.pausedAt).toBe(T0 + 10 * MIN)
    vi.setSystemTime(T0 + 25 * MIN)
    const { result } = render()
    expect(result.current.paused).toBe(true)
    expect(result.current.remainingMs).toBe(35 * MIN)
    expect(result.current.focusedMinutes()).toBe(10)
    act(() => {
      result.current.toggle()
    })
    advance(MIN)
    expect(result.current.remainingMs).toBe(34 * MIN)
  })

  it('leaving in a pause keeps the pause where it began', () => {
    const first = render()
    advance(3 * MIN)
    act(() => {
      first.result.current.toggle()
    })
    advance(5 * MIN)
    first.unmount()
    expect(readSession(UID, Date.now())?.pausedAt).toBe(T0 + 3 * MIN)
  })

  it('StrictMode (mount, unmount, mount) does not pause a clock that just started', () => {
    const strict = ({ children }: { children: ReactNode }) => <StrictMode>{wrapper({ children })}</StrictMode>
    const { result } = renderHook(() => useFocusTimer(block), { wrapper: strict })
    expect(result.current.paused).toBe(false)
    expect(readSession(UID, T0)?.pausedAt).toBeNull()
    advance(MIN)
    expect(result.current.remainingMs).toBe(44 * MIN)
  })

  it('a kept session of another block, or an old one, is replaced by a new one', () => {
    writeSession(UID, newSession({ id: 'other', minutes: 30 }, T0 - 5 * MIN))
    const { result, unmount } = render()
    expect(result.current.remainingMs).toBe(45 * MIN)
    expect(readSession(UID, T0)?.blockId).toBe('b1')
    unmount()

    writeSession(UID, newSession(block, T0 - 13 * 60 * MIN))
    expect(render().result.current.remainingMs).toBe(45 * MIN)
  })

  it('takes the wall clock at once when the page shows again after five minutes away', () => {
    const { result } = render()
    visibility = 'hidden'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    // A locked phone runs no timers: the clock jumps with no tick.
    vi.setSystemTime(T0 + 5 * MIN)
    visibility = 'visible'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current.remainingMs).toBe(40 * MIN)
  })

  it('pageshow also takes the wall clock', () => {
    const { result } = render()
    vi.setSystemTime(T0 + 7 * MIN)
    act(() => {
      window.dispatchEvent(new Event('pageshow'))
    })
    expect(result.current.remainingMs).toBe(38 * MIN)
  })

  it('no tick while the page is hidden', () => {
    const { result } = render()
    visibility = 'hidden'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(vi.getTimerCount()).toBe(0)
    advance(5000)
    expect(result.current.remainingMs).toBe(45 * MIN)
  })

  it('a pause stops the timer and the clock; toggle again goes on from there, and the pause is kept', () => {
    const { result, unmount } = render()
    advance(MIN)
    act(() => {
      result.current.toggle()
    })
    expect(result.current.paused).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
    advance(10 * MIN)
    expect(result.current.remainingMs).toBe(44 * MIN)
    expect(readSession(UID, Date.now())?.pausedAt).toBe(T0 + MIN)

    act(() => {
      result.current.toggle()
    })
    expect(result.current.paused).toBe(false)
    advance(MIN)
    expect(result.current.remainingMs).toBe(43 * MIN)
    expect(result.current.focusedMinutes()).toBe(2)
    unmount()
  })

  it('stays at zero at the end, with nothing done by itself', () => {
    const { result } = render({ id: 'b1', minutes: 1 })
    advance(2 * MIN)
    expect(result.current.remainingMs).toBe(0)
    expect(readSession(UID, Date.now())).not.toBeNull()
  })

  it('stop removes the kept session, and leaving after it writes nothing back', () => {
    const { result, unmount } = render()
    act(() => {
      result.current.stop()
    })
    expect(window.localStorage.getItem(focusSessionKey(UID))).toBeNull()
    unmount()
    expect(window.localStorage.getItem(focusSessionKey(UID))).toBeNull()
  })

  // W04 Task 10: the screen may still be drawn for a moment after Stop or Done.
  it('after stop nothing writes the session back: not a toggle, and not a new render', () => {
    const { result, rerender } = render()
    advance(MIN)
    act(() => {
      result.current.stop()
    })
    act(() => {
      result.current.toggle()
    })
    expect(result.current.paused).toBe(false)
    rerender()
    advance(MIN)
    expect(window.localStorage.getItem(focusSessionKey(UID))).toBeNull()
  })
})
