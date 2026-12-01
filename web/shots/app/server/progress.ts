import type { Plan } from '../../../src/board/types'
import { addDays } from '../../../src/exam/dates'
import { makeBadges, newUserProgress } from '../../../src/progress/testFixtures'
import type { Progress } from '../../../src/progress/types'
import { TODAY } from '../../clock.ts'
import { closureArchive } from './closure.ts'
import type { ShotContext } from './index.ts'

// The 14 study days up to TODAY, oldest first, with XP on some of them.
function days(xp: number[]): Progress['days'] {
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
  days: days([0, 100, 0, 0, 60, 120, 0, 90, 80, 0, 140, 120, 80, 60]),
  badges: makeBadges({ first_task: '2026-11-12T09:00:00Z', task_master_10: '2026-11-20T18:03:00Z', xp_1000: '2026-11-22T10:00:00Z', iron_will_7: '2026-11-21T20:00:00Z' }),
  archive: [],
}

// A long-time student on level 22 (the bonsai stage), for the tall-garden scene.
// Must list the same badge keys as TALL_CELEBRATED in shots/scenes.ts.
const TALL: Progress = {
  ...PROGRESS,
  total_xp: 21_400,
  level: 22,
  level_start_xp: 21_000,
  next_level_xp: 22_000,
  blocks_done: 62,
  streak: { current: 12, longest: 12, studied_today: true, today: TODAY },
  badges: makeBadges({
    first_task: '2026-10-12T09:00:00Z',
    task_master_10: '2026-10-20T18:03:00Z',
    task_master_20: '2026-10-28T18:03:00Z',
    task_master_50: '2026-11-12T18:03:00Z',
    iron_will_7: '2026-11-05T20:00:00Z',
    iron_will_10: '2026-11-08T20:00:00Z',
    knowledge_seeker_5: '2026-10-25T10:00:00Z',
    knowledge_seeker_10: '2026-11-02T10:00:00Z',
    knowledge_seeker_20: '2026-11-18T10:00:00Z',
    xp_1000: '2026-10-22T10:00:00Z',
    xp_5000: '2026-11-01T10:00:00Z',
    xp_10000: '2026-11-14T10:00:00Z',
  }),
}

// A student who has not studied yet: zero everywhere, on the clock of the scene.
const NEW_USER: Progress = {
  ...newUserProgress(),
  streak: { current: 0, longest: 0, studied_today: false, today: TODAY },
  days: days(Array.from({ length: 14 }, () => 0)),
}

export function progressRoutes(ctx: ShotContext): void {
  // GET /plan on the progress board (S56 reads it): an empty week, in the shape of the calendar's answer.
  if (ctx.scene.route === '/progress') {
    ctx.fake.on({ method: 'GET', path: /^\/plan(\?.*)?$/ }, (call: { path: string }): Plan => {
      const params = new URLSearchParams(call.path.split('?')[1] ?? '')
      const from = params.get('from') ?? TODAY
      return { from, to: params.get('to') ?? addDays(from, 6), blocks: [], unplaced: [], undo: null, busy: [] }
    })
  }
  const base = ctx.scene.state === 'empty' && ctx.scene.route === '/progress' ? NEW_USER : ctx.has('tall') ? TALL : PROGRESS
  ctx.fake.on('GET /progress', ctx.has('closure') ? { ...base, archive: closureArchive() } : base)
}
