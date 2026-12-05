import type { Me } from '../../../src/api/me'
import type { User } from '../../scenes.ts'
import { ZONE } from '../../clock.ts'

// The profile of Noa Levi, the harness's only user.
const BASE: Me = {
  id: 'user-a',
  email: 'noa.levi@example.com',
  display_name: 'Noa Levi',
  timezone: ZONE,
  wake_time: '07:30',
  sleep_time: '23:30',
  daily_study_minutes: 240,
  study_windows: ['morning', 'afternoon'],
  rest_days_before_exam: 1,
  notify_lead_minutes: 10,
  study_start_delay_minutes: 60,
  hobby_start: null,
  hobby_minutes: null,
  onboarding_completed_at: null,
  // S48: not measured yet; the `pace` flag (server/index.ts) gives a measured one.
  pace: { percent: null, preferred_window: null },
  // W03: a user from before the migration, whose profile was given English.
  locale: 'en',
}

// S48: a measured pace, for the scenes with the `pace` flag: 70%, and the evening as the best time of day.
export const MEASURED_PACE: NonNullable<Me['pace']> = { percent: 70, preferred_window: 'evening' }

// GET /me of a user in the onboarding (no plan yet), or of one who finished it. `hebrew` (the scene flag 'he'): the
// profile's language is Hebrew. A Hebrew scene of a signed-in user needs it beside whatsnext.locale in its storage,
// since LocaleSync puts the app back in the profile's language.
export function meOf(user: Exclude<User, 'signed-out'>, hebrew = false): Me {
  const me: Me = user === 'onboarded' ? { ...BASE, onboarding_completed_at: '2026-11-16T10:00:00Z' } : BASE
  return hebrew ? { ...me, locale: 'he' } : me
}
