import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthContext'
import { useApi } from './ApiContext'
import type { ApiError } from './client'
import type { Locale } from '../i18n/locales'

export type StudyWindow = 'morning' | 'afternoon' | 'evening' | 'night'

// GET /me (MeResponse in api/app/schemas/me.py).
export interface Me {
  id: string
  email: string | null
  display_name: string | null
  // An IANA zone name, like 'Asia/Jerusalem'.
  timezone: string
  // 'HH:MM'
  wake_time: string
  sleep_time: string
  daily_study_minutes: number
  study_windows: StudyWindow[]
  rest_days_before_exam: number
  notify_lead_minutes: number
  // Minutes after waking before study may start (0–360, S15 decision 1).
  study_start_delay_minutes: number
  // The daily hobby time (S15 decision 2): both null (off) or both set. 'HH:MM', and 15–240 minutes.
  hobby_start: string | null
  hobby_minutes: number | null
  // null until the first plan is written (the API sets it, S13 decision 1).
  onboarding_completed_at: string | null
  // S48: how much of the planned time the student marks done. The API only measures it: the plan
  // keeps the full hours. Absent from a device snapshot older than S48, read as not measured.
  pace?: Pace
  // W03: the language of the app, null until one is chosen. Absent from a device snapshot older than
  // W03 and from an older server: then the device decides alone (i18n/LocaleSync).
  locale?: Locale | null
}

// percent: 50 to 100 in steps of 5, null until there are enough study days (and again when the
// measurement is old). preferred_window comes only with a percent.
export interface Pace {
  percent: number | null
  preferred_window: StudyWindow | null
}

// PATCH /me: any of the editable fields, at least one.
export type MePatch = Partial<
  Pick<
    Me,
    | 'display_name'
    | 'timezone'
    | 'wake_time'
    | 'sleep_time'
    | 'daily_study_minutes'
    | 'study_windows'
    | 'rest_days_before_exam'
    | 'notify_lead_minutes'
    | 'study_start_delay_minutes'
    | 'hobby_start'
    | 'hobby_minutes'
    | 'locale'
  >
>

export interface MePatchResponse extends Me {
  plan_affected: boolean
}

// The profile part of a PATCH /me answer: everything but plan_affected. A rest, so a new profile
// field can never be left out of the me cache.
export function toMe(answer: MePatchResponse): Me {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the rest needs the name to drop it
  const { plan_affected, ...me } = answer
  return me
}

// The id of the signed-in user, or null. Every query key holds it, so a different user never sees a cached answer.
export function useUserId(): string | null {
  const auth = useAuth()
  // Offline: the snapshot owner, so the restored cache keys match.
  return auth.status === 'signed_in' ? auth.session.user.id : auth.status === 'offline' ? auth.userId : null
}

export function meKey(userId: string | null) {
  return ['me', userId] as const
}

// The signed-in user as the API sees them.
export function useMe(): UseQueryResult<Me, ApiError> {
  const api = useApi()
  const userId = useUserId()
  return useQuery<Me, ApiError>({
    queryKey: meKey(userId),
    queryFn: ({ signal }) => api.get<Me>('/me', { signal }),
    enabled: userId !== null,
  })
}
