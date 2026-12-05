import { ApiError, type ApiClient } from '../api/client'

export interface CompleteBody {
  focused_minutes?: number
  completed_at?: string
}

// POST /blocks/{id}/complete, for Done on the focus screen (api.ts, useComplete) and for the Done
// presses kept on the device (PendingDoneSync). The server refuses a completed_at more than its
// tolerance ahead of its own clock with a 422, which a device clock that runs fast would hit on every
// try. So a 422 on a body with completed_at is sent once more without it, keeping the minutes (with
// nothing left, with no body), and the server's own now is used. Never for any other failure, and a
// second failure is the caller's, as any other.
export async function postComplete(api: ApiClient, blockId: string, body: CompleteBody): Promise<unknown> {
  const path = `/blocks/${encodeURIComponent(blockId)}/complete`
  try {
    return await api.post<unknown>(path, body)
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 422) || body.completed_at === undefined) throw error
    const rest: CompleteBody = {}
    if (body.focused_minutes !== undefined) rest.focused_minutes = body.focused_minutes
    return rest.focused_minutes === undefined ? api.post<unknown>(path) : api.post<unknown>(path, rest)
  }
}
