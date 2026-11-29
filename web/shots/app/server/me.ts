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
}

// GET /me of a user in the onboarding (no plan yet), or of one who finished it.
export function meOf(user: Exclude<User, 'signed-out'>): Me {
  return user === 'onboarded' ? { ...BASE, onboarding_completed_at: '2026-11-16T10:00:00Z' } : BASE
}
