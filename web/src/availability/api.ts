import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../api/ApiContext'
import type { ApiError } from '../api/client'
import { boardKey, useBoardUserId } from '../board/api'
import type {
  Commitment,
  CommitmentDeleteResponse,
  CommitmentInput,
  CommitmentPatch,
  CommitmentWriteResponse,
  TimetableApply,
  TimetableApplyResponse,
  TimetableRegister,
  TimetableRegisterResponse,
} from './types'

// The calls for busy time and the timetable import, for the onboarding and the settings. Everything
// lives under the board key, so a change refreshes what the board reads with it.
export function commitmentsKey(userId: string | null) {
  return [...boardKey(userId), 'commitments'] as const
}

function useRefreshBoard(): () => Promise<void> {
  const queryClient = useQueryClient()
  const userId = useBoardUserId()
  return () => queryClient.invalidateQueries({ queryKey: boardKey(userId) })
}

const id = (value: string) => encodeURIComponent(value)

export function useCommitments(): UseQueryResult<Commitment[], ApiError> {
  const api = useApi()
  const userId = useBoardUserId()
  return useQuery<Commitment[], ApiError>({
    queryKey: commitmentsKey(userId),
    queryFn: async ({ signal }) =>
      (await api.get<{ commitments: Commitment[] }>('/commitments', { signal })).commitments,
    enabled: userId !== null,
  })
}

// After a write with plan_affected, offer POST /plan/replan (preview, then apply with basis).
export function useCreateCommitment(): UseMutationResult<CommitmentWriteResponse, ApiError, CommitmentInput> {
  const api = useApi()
  const refresh = useRefreshBoard()
  return useMutation<CommitmentWriteResponse, ApiError, CommitmentInput>({
    mutationFn: (body) => api.post<CommitmentWriteResponse>('/commitments', body),
    onSuccess: refresh,
  })
}

export function useUpdateCommitment(): UseMutationResult<
  CommitmentWriteResponse,
  ApiError,
  { id: string; patch: CommitmentPatch }
> {
  const api = useApi()
  const refresh = useRefreshBoard()
  return useMutation<CommitmentWriteResponse, ApiError, { id: string; patch: CommitmentPatch }>({
    mutationFn: ({ id: commitmentId, patch }) =>
      api.patch<CommitmentWriteResponse>(`/commitments/${id(commitmentId)}`, patch),
    onSuccess: refresh,
  })
}

export function useDeleteCommitment(): UseMutationResult<CommitmentDeleteResponse, ApiError, string> {
  const api = useApi()
  const refresh = useRefreshBoard()
  return useMutation<CommitmentDeleteResponse, ApiError, string>({
    mutationFn: (commitmentId) => api.delete<CommitmentDeleteResponse>(`/commitments/${id(commitmentId)}`),
    onSuccess: refresh,
  })
}

export function useRegisterTimetable(): UseMutationResult<TimetableRegisterResponse, ApiError, TimetableRegister> {
  const api = useApi()
  return useMutation<TimetableRegisterResponse, ApiError, TimetableRegister>({
    mutationFn: (body) => api.post<TimetableRegisterResponse>('/timetables', body),
  })
}

export function useApplyTimetable(): UseMutationResult<
  TimetableApplyResponse,
  ApiError,
  { jobId: string; body: TimetableApply }
> {
  const api = useApi()
  const refresh = useRefreshBoard()
  return useMutation<TimetableApplyResponse, ApiError, { jobId: string; body: TimetableApply }>({
    mutationFn: ({ jobId, body }) => api.post<TimetableApplyResponse>(`/timetables/${id(jobId)}/apply`, body),
    onSuccess: refresh,
  })
}
