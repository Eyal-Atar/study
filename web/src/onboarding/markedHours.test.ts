import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearMarkedCells, markedCells, setFixedHoursDeclined, setMarkedCells, useBusyMarkedCells, useFixedHoursDeclined } from './markedHours'

beforeEach(() => {
  clearMarkedCells()
})

// S58 follow-up: "No, I’m flexible" keeps the marks ("Yes" again brings them back), but while it is
// the answer they are not busy time for the estimates of steps 1 and 3.
describe('markedHours: the "No" answer', () => {
  it('the busy marks are the marked cells, and none while the answer is "No"', () => {
    const { result } = renderHook(() => ({ busy: useBusyMarkedCells(), declined: useFixedHoursDeclined() }))
    act(() => {
      setMarkedCells(new Set(['0-10']))
    })
    expect(result.current.busy).toEqual(new Set(['0-10']))
    expect(result.current.declined).toBe(false)
    act(() => {
      setFixedHoursDeclined(true)
    })
    expect(result.current.busy.size).toBe(0)
    expect(result.current.declined).toBe(true)
    expect(markedCells()).toEqual(new Set(['0-10']))
    act(() => {
      setFixedHoursDeclined(false)
    })
    expect(result.current.busy).toEqual(new Set(['0-10']))
  })

  it('clearing the marks forgets the "No" too (the build, or a save)', () => {
    setMarkedCells(new Set(['0-10']))
    setFixedHoursDeclined(true)
    clearMarkedCells()
    const { result } = renderHook(() => useFixedHoursDeclined())
    expect(result.current).toBe(false)
    expect(markedCells().size).toBe(0)
  })
})
