import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWakeLock } from './useWakeLock'

let visibility: DocumentVisibilityState = 'visible'

function setVisibility(state: DocumentVisibilityState) {
  visibility = state
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

beforeEach(() => {
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
})

afterEach(() => {
  // The own property goes, and the prototype's getter is back.
  delete (document as { visibilityState?: unknown }).visibilityState
})

interface FakeSentinel {
  released: boolean
  release: ReturnType<typeof vi.fn<() => Promise<void>>>
}

function fakeSentinel(): FakeSentinel {
  const s: FakeSentinel = {
    released: false,
    release: vi.fn(() => {
      s.released = true
      return Promise.resolve()
    }),
  }
  return s
}

function installWakeLock(request: () => Promise<unknown>) {
  const fn = vi.fn(request)
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: fn } })
  return fn
}

// Lets the promise of request() settle.
async function settle() {
  await act(async () => {
    await Promise.resolve()
  })
}

describe('useWakeLock', () => {
  afterEach(() => {
    delete (navigator as { wakeLock?: unknown }).wakeLock
  })

  it('asks for the screen once when active, again when the page comes back with the lock released, and releases on false', async () => {
    const sentinels: FakeSentinel[] = []
    const request = installWakeLock(() => {
      const s = fakeSentinel()
      sentinels.push(s)
      return Promise.resolve(s)
    })
    const { rerender } = renderHook(
      ({ active }) => {
        useWakeLock(active)
      },
      { initialProps: { active: true } },
    )
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('screen')

    // The browser lets the lock go when the page hides.
    setVisibility('hidden')
    const [first] = sentinels
    if (first) first.released = true
    setVisibility('visible')
    await settle()
    expect(request).toHaveBeenCalledTimes(2)

    // Shown again while the lock still holds: no new request.
    setVisibility('visible')
    await settle()
    expect(request).toHaveBeenCalledTimes(2)

    rerender({ active: false })
    expect(sentinels[1]?.release).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await settle()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('releases on unmount, and stops listening', async () => {
    const s = fakeSentinel()
    const request = installWakeLock(() => Promise.resolve(s))
    const { unmount } = renderHook(() => {
      useWakeLock(true)
    })
    await settle()
    unmount()
    expect(s.release).toHaveBeenCalledTimes(1)
    setVisibility('visible')
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('does not ask while the page is hidden, and asks when it shows', async () => {
    const request = installWakeLock(() => Promise.resolve(fakeSentinel()))
    visibility = 'hidden'
    renderHook(() => {
      useWakeLock(true)
    })
    await settle()
    expect(request).not.toHaveBeenCalled()
    setVisibility('visible')
    await settle()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('does nothing while not active', async () => {
    const request = installWakeLock(() => Promise.resolve(fakeSentinel()))
    renderHook(() => {
      useWakeLock(false)
    })
    await settle()
    expect(request).not.toHaveBeenCalled()
  })

  it('a lock that arrives after it is no longer wanted is released at once', async () => {
    const s = fakeSentinel()
    let resolve: (v: unknown) => void = () => undefined
    installWakeLock(
      () =>
        new Promise((r) => {
          resolve = r
        }),
    )
    const { rerender } = renderHook(
      ({ active }) => {
        useWakeLock(active)
      },
      { initialProps: { active: true } },
    )
    rerender({ active: false })
    resolve(s)
    await settle()
    expect(s.release).toHaveBeenCalledTimes(1)
  })

  it('without the API it does not throw', () => {
    expect('wakeLock' in navigator).toBe(false)
    expect(() =>
      renderHook(() => {
        useWakeLock(true)
      }),
    ).not.toThrow()
  })

  it('a refused request, and a release that fails, leave no unhandled rejection', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    try {
      installWakeLock(() => Promise.reject(new DOMException('denied', 'NotAllowedError')))
      const first = renderHook(() => {
        useWakeLock(true)
      })
      await settle()
      first.unmount()

      const s = fakeSentinel()
      s.release.mockImplementation(() => Promise.reject(new Error('gone')))
      installWakeLock(() => Promise.resolve(s))
      const second = renderHook(() => {
        useWakeLock(true)
      })
      await settle()
      second.unmount()
      expect(s.release).toHaveBeenCalledTimes(1)
      await new Promise((r) => setTimeout(r, 0))
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', unhandled)
    }
  })
})
