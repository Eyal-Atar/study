import { makeBadges } from '../../../src/progress/testFixtures'
import type { Progress } from '../../../src/progress/types'
import { TODAY } from '../../clock.ts'
import { closureArchive } from './closure.ts'
import type { ShotContext } from './index.ts'

// The 14 study days up to TODAY, oldest first, with XP on some of them.
function days(xp: number[]): Progress['days'] {
  const today = Date.parse(`${TODAY}T00:00:00Z`)
  return xp.map((value, i) => ({ date: new Date(today - (13 - i) * 86_400_000).toISOString().slice(0, 10), xp: value }))
}

// The progress of the demo student: level 2, a streak of four days, and some badges.
export const PROGRESS: Progress = {
  total_xp: 1240,
  level: 2,
  level_start_xp: 1000,
  next_level_xp: 2000,
  max_level: 50,
  blocks_done: 12,
  streak: { current: 4, longest: 9, studied_today: true, today: TODAY },
  days: days([0, 100, 0, 0, 60, 120, 0, 90, 80, 0, 140, 120, 80, 60]),
  badges: makeBadges({ first_task: '2026-11-12T09:00:00Z', task_master_10: '2026-11-20T18:03:00Z', xp_1000: '2026-11-22T10:00:00Z', iron_will_7: '2026-11-21T20:00:00Z' }),
  archive: [],
}

// GET /progress: the old shell's level and streak chip, and the closure card of an exam page, read it until the
// gamification goes (W04 Task 16). The progress board itself is gone (W04 Task 15).
export function progressRoutes(ctx: ShotContext): void {
  ctx.fake.on('GET /progress', ctx.has('closure') ? { ...PROGRESS, archive: closureArchive() } : PROGRESS)
}
