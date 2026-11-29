import type { Commitment, CommitmentKind, Weekday } from '../../../src/availability/types'
import { TODAY } from '../../clock.ts'
import type { ShotContext } from './index.ts'

function commitment(id: string, title: string, kind: CommitmentKind, weekday: Weekday, start: string, end: string): Commitment {
  return {
    id,
    title,
    kind,
    weekday,
    start_time: start,
    end_time: end,
    valid_from: '2026-10-11',
    valid_until: null,
    source_job_id: null,
    created_at: `${TODAY}T07:00:00Z`,
  }
}

// The weekly busy times of Noa: work, two classes, and an hour for herself every day.
export const COMMITMENTS: Commitment[] = [
  commitment('c-work-1', 'עבודה', 'work', 1, '14:00', '17:00'),
  commitment('c-work-3', 'עבודה', 'work', 3, '14:00', '17:00'),
  commitment('c-alg', 'הרצאה: אלגוריתמים', 'class', 3, '10:00', '12:00'),
  commitment('c-prob', 'תרגול: הסתברות', 'class', 4, '16:00', '18:00'),
  ...([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((d) => commitment(`c-me-${String(d)}`, 'Me time', 'other', d, '18:00', '19:00')),
]

// GET /commitments, for the settings and for the fixed-hours step. A user in the onboarding has none yet; the
// `commitments` flag gives them the list, as when they come back to the step.
export function settingsRoutes(ctx: ShotContext): void {
  const some = ctx.scene.user === 'onboarded' || ctx.has('commitments')
  ctx.fake.on('GET /commitments', { commitments: some ? COMMITMENTS : [] })
}
