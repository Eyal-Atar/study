import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useArchiInContent, useArchiShownInContent } from './contentArchi'

// S58 Task 13 (C10): a screen that draws Archi in its own content (an empty state) says so, and the
// anchor reads it. A count, so two such parts at once, and the order they leave in, are right.

describe('Archi in the content', () => {
  it('is not shown while no part says so', () => {
    const { result } = renderHook(() => useArchiShownInContent())
    expect(result.current).toBe(false)
  })

  it('is shown while a part that calls useArchiInContent is mounted, and not after it leaves', () => {
    const shown = renderHook(() => useArchiShownInContent())
    const part = renderHook(() => {
      useArchiInContent()
    })
    expect(shown.result.current).toBe(true)
    act(() => {
      part.unmount()
    })
    expect(shown.result.current).toBe(false)
  })

  it('counts two parts at once: it stays shown until both have left', () => {
    const shown = renderHook(() => useArchiShownInContent())
    const first = renderHook(() => {
      useArchiInContent()
    })
    const second = renderHook(() => {
      useArchiInContent()
    })
    act(() => {
      first.unmount()
    })
    expect(shown.result.current).toBe(true)
    act(() => {
      second.unmount()
    })
    expect(shown.result.current).toBe(false)
  })
})
