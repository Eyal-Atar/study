import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { meKey, useUserId, type Me } from '../api/me'
import { boardKey } from '../board/api'
import { progressKey } from '../progress/api'
import { clearMoved, forgetJob, movedJob, rememberedJob } from './activeJob'
import { planKey, todayKey, useJob } from './api'
import { clearMarkedCells } from './markedHours'
import type { GenerateResult, Job, JobPreview } from './types'

// What the web knows about the draft of one running job (S59). The server decides whether a draft will
// come (Job.preview_expected: null = not decided yet, true = it will, false = it will not); this keeps it
// steady across the polls, so the screen does not flicker when a requeue resets the job:
//  - true is locked to the job id. A later null (the requeue) does not take it back.
//  - false after true, before any draft was shown, means no draft will come: back to the usual progress.
//  - once a draft was shown, it stays (also through null and false, and when the job is done) until
//    another job comes; the caller drops it when the final plan is loaded.
export interface JobPreviewState {
  expected: boolean
  preview: JobPreview | null
}

interface Kept extends JobPreviewState {
  jobId: string | null
}

const NONE: Kept = { jobId: null, expected: false, preview: null }

function next(prev: Kept, job: Job<GenerateResult> | undefined): Kept {
  if (job === undefined) return prev
  const base = prev.jobId === job.id ? prev : { ...NONE, jobId: job.id }
  const preview = job.preview ?? base.preview
  let expected = base.expected
  if (job.preview_expected === true || job.preview != null) expected = true
  else if (job.preview_expected === false && base.preview === null) expected = false
  if (expected === base.expected && preview === base.preview && base === prev) return prev
  return { jobId: job.id, expected, preview }
}

export function useJobPreviewState(job: Job<GenerateResult> | undefined): JobPreviewState {
  const [kept, setKept] = useState<Kept>(NONE)
  const computed = next(kept, job)
  // Derived state, set while rendering: the answer is this render's, and React re-renders at once.
  if (computed !== kept) setKept(computed)
  return { expected: computed.expected, preview: computed.preview }
}

// The generate_plan job the gate follows, from the id that BuildingStep remembers. `building` is true
// while the student may be on the calendar before the plan is final: they moved to the calendar on this
// job, and only the flag of that move says so (it outlives a requeue that takes the draft away, and the
// job's end, until me says the plan is there). A draft alone does not make it true. A failed job is never
// building: the gate then brings the student back to its building screen.
export function useBuildingJob(): {
  jobId: string | null
  job: Job<GenerateResult> | undefined
  preview: JobPreview | null
  expected: boolean
  building: boolean
  // The student moved to the calendar on this job and its first read has not answered yet (a refresh).
  waiting: boolean
} {
  const userId = useUserId()
  const jobId = rememberedJob(userId)
  const query = useJob(jobId)
  const job = query.data
  const { preview, expected } = useJobPreviewState(job)
  const moved = jobId !== null && movedJob(userId) === jobId
  const building = moved && job !== undefined && job.status !== 'failed'
  const waiting = moved && query.isPending
  return { jobId, job, preview, expected, building, waiting }
}

// Runs in the gate, which stays mounted while the student is on the calendar and BuildingStep is not.
//  - done: me, the plan views, today and (when the job gave the first plan's XP) the progress are stale,
//    and the hours marked in step 4 are on the plan now. The job is forgotten once me has been fetched
//    again, so the gate never sees "no plan and no job" in between. The flag stays until the student
//    has seen the summary (Task 14).
//  - failed: the flag goes, and the job stays remembered, so the gate sends the student back to the
//    building screen of this job, where the failure card and its buttons are.
export function useFinishWhileBuilding(jobId: string | null, job: Job<GenerateResult> | undefined): void {
  const queryClient = useQueryClient()
  const userId = useUserId()
  const status = job?.status
  const xp = typeof job?.result?.first_plan_xp === 'number' ? job.result.first_plan_xp : 0
  const moved = jobId !== null && movedJob(userId) === jobId
  useEffect(() => {
    if (jobId === null || !moved) return
    if (status === 'failed') {
      clearMoved(userId)
      return
    }
    if (status !== 'done') return
    clearMarkedCells()
    const invalidations = [
      queryClient.invalidateQueries({ queryKey: meKey(userId) }),
      queryClient.invalidateQueries({ queryKey: planKey(userId) }),
      queryClient.invalidateQueries({ queryKey: todayKey(userId) }),
      // The calendar, today and week screens keep the board under this one key.
      queryClient.invalidateQueries({ queryKey: boardKey(userId) }),
    ]
    if (xp > 0) invalidations.push(queryClient.invalidateQueries({ queryKey: progressKey(userId) }))
    // Forgotten only when the refreshed me says the plan is there. A refresh that failed leaves the job
    // remembered: the gate would otherwise see "no plan and no job" and send the student to step 1.
    void Promise.all(invalidations).then(() => {
      const me = queryClient.getQueryData<Me>(meKey(userId))
      if (me !== undefined && me.onboarding_completed_at !== null) forgetJob(userId)
    })
  }, [jobId, moved, status, xp, queryClient, userId])
}
