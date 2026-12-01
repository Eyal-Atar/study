import { keepPreviousData, useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../api/ApiContext'
import { errorMessage, type ApiError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useToast } from '../ui/useToast'
import type { ExamSummary, Plan, ReplanPreview, Today } from './types'

// Every board query lives under ['board', userId], so one action refreshes "today" and "week" together,
// and another user never sees a cached answer.
export function boardKey(userId: string | null) {
  return ['board', userId] as const
}
export function todayKey(userId: string | null) {
  return [...boardKey(userId), 'today'] as const
}
export function planKey(userId: string | null, from?: string, to?: string) {
  return [...boardKey(userId), 'plan', from ?? null, to ?? null] as const
}
export function examsKey(userId: string | null) {
  return [...boardKey(userId), 'exams'] as const
}
export function reportKey(userId: string | null) {
  return [...boardKey(userId), 'report'] as const
}
// S18: GET /review, under the board so every board action refreshes it.
export function reviewKey(userId: string | null) {
  return [...boardKey(userId), 'review'] as const
}

// The block state (upcoming, in_progress, overdue) is derived on the server from `now`, so an open
// screen asks again every minute, and when the window regains focus (TanStack's default).
const REFRESH_MS = 60_000

// How long the review and the plan without a range stay in the cache after the last screen that
// watched them left. Archi's sheet reads them from the cache on any screen (companion/lead.ts) and
// trusts them for the day they were read on; only the calendar asks for them, and TanStack's default
// (5 minutes) would drop them soon after the student left it, so he would ask "How can I help?"
// while a review waits. A day covers that rule; the key, the request and the staleness are as before.
export const LEAD_GC_MS = 24 * 60 * 60_000

export function useBoardUserId(): string | null {
  const auth = useAuth()
  // Offline: the snapshot owner, so the restored cache keys match.
  return auth.status === 'signed_in' ? auth.session.user.id : auth.status === 'offline' ? auth.userId : null
}

export function useToday(): UseQueryResult<Today, ApiError> {
  const api = useApi()
  const userId = useBoardUserId()
  return useQuery<Today, ApiError>({
    queryKey: todayKey(userId),
    queryFn: ({ signal }) => api.get<Today>('/today', { signal }),
    enabled: userId !== null,
    refetchInterval: REFRESH_MS,
  })
}

// Without a range the server shows seven days from today.
// `enabled: false` holds the request back (the calendar's week, until the week is known);
// `keepPrevious` keeps the last range's answer on screen while the next range loads.
// `saved: false` keeps the range out of the calendar saved on the device (offline/snapshot.ts keeps
// only MAX_PLAN_RANGES ranges, and one that is not the calendar's would push a week out): its key
// ends in 'unsaved', still under the board, so every board change refreshes it as before.
export function usePlan(
  from?: string,
  to?: string,
  { enabled = true, keepPrevious = false, saved = true }: { enabled?: boolean; keepPrevious?: boolean; saved?: boolean } = {},
): UseQueryResult<Plan, ApiError> {
  const api = useApi()
  const userId = useBoardUserId()
  return useQuery<Plan, ApiError>({
    // A query held back has a key of its own: with no range yet (the calendar's week before
    // GET /today answers) it would otherwise share the cache of the no-range query, and show (and
    // later keep, as keepPrevious's placeholder) the seven days from today as if they were the week.
    queryKey: [...planKey(userId, from, to), ...(saved ? [] : ['unsaved']), ...(enabled ? [] : ['waiting'])],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams()
      if (from !== undefined) params.set('from', from)
      if (to !== undefined) params.set('to', to)
      const query = params.toString()
      return api.get<Plan>(query === '' ? '/plan' : `/plan?${query}`, { signal })
    },
    enabled: enabled && userId !== null,
    refetchInterval: REFRESH_MS,
    // The plan without a range is the one Archi's sheet reads (LEAD_GC_MS).
    ...(from === undefined && to === undefined && saved && enabled ? { gcTime: LEAD_GC_MS } : {}),
    ...(keepPrevious ? { placeholderData: keepPreviousData } : {}),
  })
}

export function useBoardExams(): UseQueryResult<ExamSummary[], ApiError> {
  const api = useApi()
  const userId = useBoardUserId()
  return useQuery<ExamSummary[], ApiError>({
    queryKey: examsKey(userId),
    queryFn: ({ signal }) => api.get<ExamSummary[]>('/exams', { signal }),
    enabled: userId !== null,
  })
}

// Why tasks did not fit: only the replan preview runs the planner (GET /plan does not), and the
// preview writes nothing. Run it only when there is something to explain.
export function useReport(enabled: boolean): UseQueryResult<ReplanPreview, ApiError> {
  const api = useApi()
  const userId = useBoardUserId()
  return useQuery<ReplanPreview, ApiError>({
    queryKey: reportKey(userId),
    queryFn: ({ signal }) => api.post<ReplanPreview>('/plan/replan', { preview: true }, { signal }),
    enabled: enabled && userId !== null,
  })
}

// PATCH /me {daily_study_minutes}. The board does not change by itself: a change of hours is global
// and goes through a replan preview (spec 7.6 step 8), which the caller offers.
export function useRaiseDailyMinutes(): UseMutationResult<unknown, ApiError, number> {
  const api = useApi()
  const userId = useBoardUserId()
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation<unknown, ApiError, number>({
    mutationFn: (minutes) => api.patch('/me', { daily_study_minutes: minutes }),
    onError: (error) => {
      toast.show({ text: errorMessage(error), tone: 'error' })
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: boardKey(userId) }),
        queryClient.invalidateQueries({ queryKey: ['me', userId] }),
      ]),
  })
}
