import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clearIntent, INTENT_TTL_MS, sendIntent, takeIntent, useIntentWaiting } from './intent'

afterEach(clearIntent)

describe('intent store', () => {
  it('gives an intent once', () => {
    sendIntent('review', 1000)
    expect(takeIntent(1000)).toBe('review')
    expect(takeIntent(1000)).toBeNull()
  })
  it('a second send replaces the first', () => {
    sendIntent('review', 1000)
    sendIntent('freeTime', 1000)
    expect(takeIntent(1000)).toBe('freeTime')
  })
  it('expires after the TTL and empties the store', () => {
    sendIntent('day', 1000)
    expect(takeIntent(1000 + INTENT_TTL_MS + 1)).toBeNull()
    expect(takeIntent(1000)).toBeNull()
  })
  it('an intent at exactly the TTL is still good', () => {
    sendIntent('report', 1000)
    expect(takeIntent(1000 + INTENT_TTL_MS)).toBe('report')
  })
  it('useIntentWaiting follows send and take', () => {
    const { result } = renderHook(() => useIntentWaiting())
    expect(result.current).toBe(false)
    act(() => {
      sendIntent('day')
    })
    expect(result.current).toBe(true)
    act(() => {
      takeIntent(Date.now())
    })
    expect(result.current).toBe(false)
  })
})
