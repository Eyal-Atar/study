import { describe, expect, it } from 'vitest'
import { nextBadges } from './nextBadges'
import { makeBadges, makeProgress, newUserProgress } from './testFixtures'

const summary = (p: ReturnType<typeof makeProgress>) => nextBadges(p).map((n) => [n.badge.key, n.current])

describe('nextBadges', () => {
  it('is the first badge not earned in each group, with how far the user is', () => {
    expect(summary(makeProgress())).toEqual([
      ['task_master_20', 12],
      ['iron_will_10', 9],
      ['knowledge_seeker_5', 2],
      ['xp_5000', 1240],
    ])
  })

  it('a new user has one next badge in each of the five groups', () => {
    expect(summary(newUserProgress())).toEqual([
      ['first_task', 0],
      ['task_master_10', 0],
      ['iron_will_7', 0],
      ['knowledge_seeker_5', 1],
      ['xp_1000', 0],
    ])
  })

  it('is empty when every badge is earned', () => {
    const all = Object.fromEntries(makeBadges().map((b) => [b.key, '2026-11-01T10:00:00Z']))
    expect(nextBadges(makeProgress({ badges: makeBadges(all) }))).toEqual([])
  })

  it('never shows more than the threshold as current', () => {
    const progress = makeProgress({ blocks_done: 30 })
    const blocks = nextBadges(progress).find((n) => n.badge.key === 'task_master_20')
    expect(blocks?.current).toBe(20)
  })
})
