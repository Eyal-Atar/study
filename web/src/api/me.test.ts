import { describe, expect, it } from 'vitest'
import { toMe, type MePatchResponse } from './me'

describe('toMe', () => {
  it('keeps every profile field, locale and pace included, and drops plan_affected', () => {
    const answer: MePatchResponse = {
      id: 'user-a',
      email: 'a@example.com',
      display_name: 'Noa',
      timezone: 'Asia/Jerusalem',
      wake_time: '08:00',
      sleep_time: '23:00',
      daily_study_minutes: 240,
      study_windows: ['morning'],
      rest_days_before_exam: 1,
      notify_lead_minutes: 10,
      study_start_delay_minutes: 30,
      hobby_start: null,
      hobby_minutes: null,
      onboarding_completed_at: null,
      pace: { percent: 80, preferred_window: 'morning' },
      locale: 'he',
      plan_affected: true,
    }
    const me = toMe(answer)
    expect(me.locale).toBe('he')
    expect(me.pace).toEqual({ percent: 80, preferred_window: 'morning' })
    expect(me).not.toHaveProperty('plan_affected')
    expect(Object.keys(me).sort()).toEqual(Object.keys(answer).filter((k) => k !== 'plan_affected').sort())
  })
})
