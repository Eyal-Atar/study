import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { useApi } from '../api/ApiContext'
import { ApiError, type ApiClient } from '../api/client'
import { boardKey, useBoardUserId } from '../board/api'
import type { DeferResult } from '../board/types'
import { postComplete, type CompleteBody } from './postComplete'
import type { Next, NextBlock } from './types'

// Under the board, so every action on the board refreshes it.
export function nextKey(userId: string | null) {
  return [...boardKey(userId), 'next'] as const
}

const REFRESH_MS = 60_000

export function useNext(): UseQueryResult<Next, ApiError> {
  const api = useApi()
  const userId = useBoardUserId()
  return useQuery<Next, ApiError>({
    queryKey: nextKey(userId),
    queryFn: ({ signal }) => api.get<Next>('/next', { signal }),
    enabled: userId !== null,
    refetchInterval: REFRESH_MS,
  })
}

// One write on a block; the board is refreshed when it settles. No toast: the error goes back to the
// screen through the mutation. The write stays pending until the refreshed board is here, so a screen
// that holds its controls meanwhile lets them go over the new answer; with `wait: false` it is over
// once the server answered, and the refresh goes on behind it. `send` takes the place of the one
// POST when the write needs more than that (Done: postComplete).
function useBlockWrite<V extends { blockId: string }, T = unknown>(
  path: (blockId: string) => string,
  body: (variables: V) => unknown,
  { wait = true, send }: { wait?: boolean; send?: (api: ApiClient, variables: V) => Promise<T> } = {},
): UseMutationResult<T, ApiError, V> {
  const api = useApi()
  const userId = useBoardUserId()
  const client = useQueryClient()
  return useMutation<T, ApiError, V>({
    mutationFn: (variables) => (send ? send(api, variables) : api.post<T>(path(variables.blockId), body(variables))),
    onSettled: () => {
      const refreshed = client.invalidateQueries({ queryKey: boardKey(userId) })
      return wait ? refreshed : undefined
    },
  })
}

// Done does not wait for the refresh: the focus screen leaves on the server's answer, and what comes
// after is worked out from the answer of GET /next it already has (afterDone.ts). A 422 on the time
// of the press (a device clock that runs fast) is sent once more without it (postComplete).
function completeBody({ focusedMinutes, completedAt }: { focusedMinutes?: number; completedAt?: string }): CompleteBody {
  const body: CompleteBody = {}
  if (focusedMinutes !== undefined) body.focused_minutes = focusedMinutes
  if (completedAt !== undefined) body.completed_at = completedAt
  return body
}

export function useComplete() {
  return useBlockWrite<{ blockId: string; focusedMinutes?: number; completedAt?: string }>(
    (id) => `/blocks/${id}/complete`,
    completeBody,
    { wait: false, send: (api, variables) => postComplete(api, variables.blockId, completeBody(variables)) },
  )
}

// `block` and `date` are not sent: they are the block as it was pressed and GET /next's date then,
// which the screen reads to say where the block went (NextPage, moved.ts).
export function useDefer() {
  return useBlockWrite<{ blockId: string; block: NextBlock; date: string }, DeferResult>(
    (id) => `/blocks/${id}/defer`,
    () => ({ to: 'next' }),
  )
}

export function useReschedule() {
  return useBlockWrite<{ blockId: string; when: 'today' | 'tomorrow' }>(
    (id) => `/blocks/${id}/reschedule`,
    ({ when }) => (when === 'today' ? { today_only: true } : { tomorrow: true }),
  )
}

export function actionErrorKey(error: unknown): 'noRoom' | 'actionError' {
  return error instanceof ApiError && error.code === 'placement_failed' ? 'noRoom' : 'actionError'
}
