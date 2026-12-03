import { useEffect, useState } from 'react'
import { useMe, useUserId } from '../api/me'
import { addDays, dateIn } from '../board/time'
import { clearMoved, movedJob } from '../onboarding/activeJob'
import { useJob } from '../onboarding/api'
import { useJobPreviewState } from '../onboarding/buildingMode'
import type { Exam, GenerateResult, JobPreview, JobPreviewBlock } from '../onboarding/types'

// The calendar of a student whose first plan is still being built (S59 Task 14). BuildingStep moved them
// here when the draft of the first days came, and left a flag with the job's id (activeJob.ts); the
// calendar follows that job from the flag, not from the remembered job, because the gate forgets the job
// as soon as it is done and the flag stays until the student has seen the summary.
//
//   writing: the job queues or runs, or it is done and the final calendar has not loaded yet. The draft
//            blocks are on the grid, and the days after them say they are still being written.
//   ready:   the final calendar is on screen. My row says so and offers the summary; closing the summary
//            ends the build (dismiss), and the flag goes once me says the plan is there.
//
// A job that failed is not the calendar's: the gate takes the flag and brings the student back to the
// building screen, where the failure card is.

// One draft block's identity: the keys (K1, K2...) start again in every exam, and the parts of a split task
// share one, so the exam and the start tell them apart.
export function draftId({ block }: DraftItem): string {
  return `${block.exam_id}:${block.key}:${block.starts_at}`
}

// A draft block with what the grid needs to draw it: the column of its day and its exam.
export interface DraftItem {
  block: JobPreviewBlock
  date: string
  // null: an exam the list does not know (the same neutral look as busy time's ghost).
  colorIndex: number | null
  examName: string | null
}

export type CalendarBuild =
  | {
      phase: 'writing'
      // The draft's study days, or null while no draft is known (a refresh during a requeue).
      days: string[] | null
      blocks: JobPreviewBlock[]
      // The poll of the job has been failing for about half a minute. It keeps trying; `retry` asks now.
      stalled: boolean
      retry: () => void
    }
  | {
      phase: 'ready'
      result: GenerateResult
      // The last day of the draft that was on screen when the final calendar came, while the days after
      // it are still coming in; null once they have, and when there was no draft to hand over from.
      revealAfter: string | null
      dismiss: () => void
    }

// How long the days after the draft take to come in: six days, 120ms apart, and the fade of the last.
const REVEAL_MS = 1200

// How long the poll of the job fails before my row says so.
export const STALL_MS = 30_000

// Whether the final calendar has loaded, for one job. The job's `done` comes a render before the gate asks
// for the calendar again (useFinishWhileBuilding), so the draft waits for that read to come back:
//   idle     the job was never seen running here (the page opened after it ended): nothing to wait for.
//   active   seen running.
//   waiting  done, and the calendar that was on screen at that moment is remembered (`mark`).
//   loaded   the final calendar is on screen, and the days after the draft are coming in.
//   settled  they have.
type Stage = 'idle' | 'active' | 'waiting' | 'loaded' | 'settled'

interface Latch {
  jobId: string | null
  stage: Stage
  // What the calendar's reads held when the job was first seen done.
  mark: readonly unknown[] | null
  // A read was seen on its way since then.
  fetched: boolean
}

const START: Latch = { jobId: null, stage: 'idle', mark: null, fetched: false }

// What the calendar's reads of the plan hold now. `stamp` changes whenever one of them answers again: the
// data of each and the time it came.
export interface BoardReads {
  fetching: boolean
  stamp: readonly unknown[]
}

const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((value, i) => Object.is(value, b[i]))

// The final calendar is on screen once nothing is on its way and one of these is true: a read was seen
// going out and coming back; what the reads hold is not what they held (a fast answer can start and end
// between two renders, so the read itself is never seen); or me already has the plan, which it gets from
// the same round of reads.
function nextLatch(latch: Latch, status: string, board: BoardReads, planKnown: boolean): Latch {
  if (status === 'queued' || status === 'running') return latch.stage === 'active' ? latch : { ...latch, stage: 'active', mark: null, fetched: false }
  if (status !== 'done') return latch
  let { stage, mark, fetched } = latch
  if (stage === 'active') {
    stage = 'waiting'
    mark = board.stamp
    fetched = false
  }
  if (stage !== 'waiting' || mark === null) return stage === latch.stage ? latch : { ...latch, stage, mark, fetched }
  if (board.fetching) fetched = true
  else if (fetched || !same(mark, board.stamp) || planKnown) stage = 'loaded'
  return stage === latch.stage && fetched === latch.fetched && mark === latch.mark ? latch : { ...latch, stage, mark, fetched }
}

export function useCalendarBuild(board: BoardReads): CalendarBuild | null {
  const userId = useUserId()
  const me = useMe()
  const jobId = movedJob(userId)
  const query = useJob(jobId, { pollOnError: true })
  const job = query.data
  // When the poll started failing, until an answer comes. Every failed poll renders this hook again
  // (errorUpdatedAt), so the half minute is noticed at the poll that follows it.
  const [failingSince, setFailingSince] = useState<number | null>(null)
  const failing = query.isError
  if (failing && failingSince === null) setFailingSince(query.errorUpdatedAt)
  else if (!failing && failingSince !== null) setFailingSince(null)
  // errorUpdatedAt is the time of the latest failed poll, so every failed poll renders this hook again.
  const stalled = failing && failingSince !== null && query.errorUpdatedAt - failingSince >= STALL_MS
  const { preview } = useJobPreviewState(job)
  const planKnown = me.data !== undefined && me.data.onboarding_completed_at !== null

  const [kept, setKept] = useState<Latch>(START)
  const base = job !== undefined && kept.jobId === job.id ? kept : { ...START, jobId: job?.id ?? null }
  const latch = job === undefined ? base : nextLatch(base, job.status, board, planKnown)
  // Derived state, set while rendering, as useJobPreviewState does: the answer is this render's.
  if (latch !== kept && (latch.jobId !== kept.jobId || latch.stage !== kept.stage || latch.fetched !== kept.fetched || latch.mark !== kept.mark)) {
    setKept(latch)
  }
  const stage = latch.stage

  // The days after the draft come in for a moment, then the calendar is an ordinary one.
  useEffect(() => {
    if (stage !== 'loaded') return
    const timer = setTimeout(() => {
      setKept((current) => (current.stage === 'loaded' ? { ...current, stage: 'settled' } : current))
    }, REVEAL_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [stage])

  // The student closed the summary of this job. The flag goes only once me has the plan (the review of
  // Task 13): without it the gate would see "no plan and no build" and send the student to step 1.
  const [dismissed, setDismissed] = useState<string | null>(null)
  const closed = jobId !== null && dismissed === jobId
  useEffect(() => {
    if (closed && planKnown) clearMoved(userId)
  }, [closed, planKnown, userId])

  if (jobId === null || job === undefined || job.status === 'failed' || closed) return null
  const final = job.status === 'done' && stage !== 'active' && stage !== 'waiting'
  if (!final) {
    return {
      phase: 'writing',
      days: preview?.days ?? null,
      blocks: preview?.blocks ?? [],
      stalled,
      retry: () => {
        void query.refetch()
      },
    }
  }
  // A done job with no result has nothing to summarise.
  if (job.result === null) return null
  return {
    phase: 'ready',
    result: job.result,
    revealAfter: stage === 'loaded' ? lastDay(preview) : null,
    dismiss: () => {
      setDismissed(jobId)
    },
  }
}

function lastDay(preview: JobPreview | null): string | null {
  if (preview === null || preview.days.length === 0) return null
  return preview.days.reduce((last, day) => (day > last ? day : last))
}

// The days of `days` that are still being written: every day after the draft's last, and every day of the
// draft that has no block. With no draft known, every day from today on.
export function pendingDays(build: CalendarBuild | null, days: string[], today: string, drafts: DraftItem[] = []): Set<string> {
  if (build?.phase !== 'writing') return new Set()
  const last = build.days === null || build.days.length === 0 ? null : build.days.reduce((a, b) => (b > a ? b : a))
  // A study day of the draft that has no block yet is still being written too.
  const filled = new Set(drafts.map((draft) => draft.date))
  const empty = new Set((build.days ?? []).filter((day) => !filled.has(day)))
  return new Set(days.filter((day) => (last === null ? day >= today : day > last || empty.has(day))))
}

// Up to six days after the draft, each with its place in the line: they come in one after the other.
const REVEAL_DAYS = 6

export function revealDays(build: CalendarBuild | null, days: string[]): Map<string, number> {
  const order = new Map<string, number>()
  if (build?.phase !== 'ready' || build.revealAfter === null) return order
  const after = build.revealAfter
  for (const day of days.filter((d) => d > after).slice(0, REVEAL_DAYS)) order.set(day, order.size)
  return order
}

// The draft blocks, each in the column of its study day: the local date of its start, or the day before
// when that is the draft's day and the start is not (a block just after midnight hangs under its day).
export function draftItems(build: CalendarBuild | null, exams: Exam[], tz: string): DraftItem[] {
  if (build?.phase !== 'writing') return []
  const byId = new Map(exams.map((exam) => [exam.id, exam]))
  const studyDays = new Set(build.days ?? [])
  return build.blocks.map((block) => {
    const local = dateIn(tz, new Date(block.starts_at))
    const before = addDays(local, -1)
    const exam = byId.get(block.exam_id)
    return {
      block,
      date: !studyDays.has(local) && studyDays.has(before) ? before : local,
      colorIndex: exam?.color_index ?? null,
      examName: exam?.name ?? null,
    }
  })
}
