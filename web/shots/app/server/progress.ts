import { makeBadges } from '../../../src/progress/testFixtures'
import type { Progress } from '../../../src/progress/types'
import type { FakeApi } from '../../../src/test/fakeApi'
import { TODAY } from '../../clock.ts'

// The 14 study days up to TODAY, oldest first, with XP on some of them.
function days(): Progress['days'] {
  const xp = [0, 100, 0, 0, 60, 120, 0, 90, 80, 0, 140, 120, 80, 60]
  const today = Date.parse(`${TODAY}T00:00:00Z`)
  return xp.map((value, i) => ({ date: new Date(today - (13 - i) * 86_400_000).toISOString().slice(0, 10), xp: value }))
}

// GET /progress: the shell's level and streak chip reads it on every signed-in screen.
export const PROGRESS: Progress = {
  total_xp: 1240,
  level: 2,
  level_start_xp: 1000,
  next_level_xp: 2000,
  max_level: 50,
  blocks_done: 12,
  streak: { current: 4, longest: 9, studied_today: true, today: TODAY },
  days: days(),
  badges: makeBadges({ first_task: '2026-11-12T09:00:00Z', task_master_10: '2026-11-20T18:03:00Z', xp_1000: '2026-11-22T10:00:00Z' }),
  archive: [],
}

export function progressRoutes(fake: FakeApi): void {
  fake.on('GET /progress', PROGRESS)
}
