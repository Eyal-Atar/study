import { afterEach, describe, expect, it } from 'vitest'
import { readReviewOpened, reviewOpenedKey, shouldAutoOpenReview, writeReviewOpened } from './reviewAutoOpen'

// S56 Task 9: the morning review opens by itself on a phone, on the first visit of the study day,
// only when a past block waits for an answer.

const TODAY = '2026-11-24'
const BASE = { desktop: false, readOnly: false, today: TODAY, reviewKnown: true, reviewCount: 2, lastOpened: null, waiting: false } as const

afterEach(() => {
  window.localStorage.clear()
})

describe('shouldAutoOpenReview', () => {
  it.each([
    ['a computer', { desktop: true }, 'wait'],
    ['read only', { readOnly: true }, 'wait'],
    ['the day not known yet', { today: undefined }, 'wait'],
    ['the review not known yet', { reviewKnown: false }, 'wait'],
    ['something else waits (an intent, a request, a Dialog)', { waiting: true }, 'wait'],
    ['already checked today', { lastOpened: TODAY }, 'wait'],
    ['nothing to review', { reviewCount: 0 }, 'mark'],
    ['two blocks to review', {}, 'open'],
    ['checked yesterday, two blocks', { lastOpened: '2026-11-23' }, 'open'],
    ['checked yesterday, nothing to review', { lastOpened: '2026-11-23', reviewCount: 0 }, 'mark'],
    ['a computer that already checked today', { desktop: true, lastOpened: TODAY }, 'wait'],
  ] as const)('%s: %s', (_name, over, expected) => {
    expect(shouldAutoOpenReview({ ...BASE, ...over })).toBe(expected)
  })
})

describe('the day the review was checked', () => {
  it('is kept under archi.reviewOpened.<userId>', () => {
    expect(reviewOpenedKey('u-1')).toBe('archi.reviewOpened.u-1')
    expect(readReviewOpened('u-key')).toBeNull()
    writeReviewOpened('u-key', TODAY)
    expect(window.localStorage.getItem('archi.reviewOpened.u-key')).toBe(TODAY)
    expect(readReviewOpened('u-key')).toBe(TODAY)
  })

  it('a storage that throws keeps the day in memory', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(readReviewOpened('u-broken', broken)).toBeNull()
    writeReviewOpened('u-broken', TODAY, broken)
    expect(readReviewOpened('u-broken', broken)).toBe(TODAY)
  })

  it('no storage at all keeps the day in memory', () => {
    expect(readReviewOpened('u-none', null)).toBeNull()
    writeReviewOpened('u-none', TODAY, null)
    expect(readReviewOpened('u-none', null)).toBe(TODAY)
  })
})
