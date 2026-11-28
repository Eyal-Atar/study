import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEV_TIER_KEY, readTier } from './tier'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('readTier', () => {
  it('is free without the key', () => {
    expect(readTier(true)).toBe('free')
  })
  it('is pro with the key set to pro in dev', () => {
    localStorage.setItem(DEV_TIER_KEY, 'pro')
    expect(readTier(true)).toBe('pro')
  })
  it('is free for any other value', () => {
    localStorage.setItem(DEV_TIER_KEY, 'yes')
    expect(readTier(true)).toBe('free')
  })
  it('is free when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied')
    })
    expect(readTier(true)).toBe('free')
  })
  it('is free outside dev even with the key', () => {
    localStorage.setItem(DEV_TIER_KEY, 'pro')
    expect(readTier(false)).toBe('free')
  })
})
