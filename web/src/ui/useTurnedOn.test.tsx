import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useTurnedOn } from './useTurnedOn'

describe('useTurnedOn', () => {
  it('is false at the first render, even when already on', () => {
    const { result } = renderHook(() => useTurnedOn(true))
    expect(result.current).toBe(false)
  })

  it('is true once it turns on by a change, and stays true over another render', () => {
    const { result, rerender } = renderHook(({ on }) => useTurnedOn(on), { initialProps: { on: false } })
    expect(result.current).toBe(false)
    rerender({ on: true })
    expect(result.current).toBe(true)
    rerender({ on: true })
    expect(result.current).toBe(true)
  })

  it('is false again when it turns off, and true when it turns on again', () => {
    const { result, rerender } = renderHook(({ on }) => useTurnedOn(on), { initialProps: { on: false } })
    rerender({ on: true })
    rerender({ on: false })
    expect(result.current).toBe(false)
    rerender({ on: true })
    expect(result.current).toBe(true)
  })

  it('an already-on start stays false until it turns off and on', () => {
    const { result, rerender } = renderHook(({ on }) => useTurnedOn(on), { initialProps: { on: true } })
    rerender({ on: true })
    expect(result.current).toBe(false)
    rerender({ on: false })
    rerender({ on: true })
    expect(result.current).toBe(true)
  })
})
