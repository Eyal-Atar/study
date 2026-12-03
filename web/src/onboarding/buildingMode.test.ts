import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { jobFixture, jobPreviewFixture } from '../test/onboardingFixtures'
import { useJobPreviewState } from './buildingMode'
import type { GenerateResult, Job } from './types'

const draft = jobPreviewFixture()
const draft2 = jobPreviewFixture({ written_at: '2026-11-16T08:02:00Z' })

// Feeds the hook one read of the job after another, like the poll does.
function feed(first: Job<GenerateResult> | undefined) {
  return renderHook(({ job }: { job: Job<GenerateResult> | undefined }) => useJobPreviewState(job), { initialProps: { job: first } })
}

describe('useJobPreviewState', () => {
  it('a job from an older API (no preview, no preview_expected) is not expected and has no draft', () => {
    const { result } = feed(jobFixture())
    expect(result.current).toEqual({ expected: false, preview: null })
  })

  it('null and false show the usual progress and promise nothing', () => {
    const { result, rerender } = feed(jobFixture({ preview: null, preview_expected: null }))
    expect(result.current.expected).toBe(false)
    rerender({ job: jobFixture({ preview: null, preview_expected: false }) })
    expect(result.current.expected).toBe(false)
  })

  it('true is locked to the job: a later null does not take it back', () => {
    const { result, rerender } = feed(jobFixture({ preview_expected: true }))
    expect(result.current.expected).toBe(true)
    rerender({ job: jobFixture({ preview_expected: null }) })
    expect(result.current.expected).toBe(true)
  })

  it('a requeue keeps the draft that was shown: true, draft, null, null, true, new draft, with no flicker', () => {
    const seen: (boolean | string | null)[] = []
    const { result, rerender } = feed(jobFixture({ preview_expected: true }))
    seen.push(result.current.expected)
    const steps: Partial<Job<GenerateResult>>[] = [
      { preview_expected: true, preview: draft },
      { status: 'queued', preview_expected: null, preview: null },
      { status: 'running', preview_expected: null, preview: null },
      { preview_expected: true, preview: null },
      { preview_expected: true, preview: draft2 },
    ]
    for (const step of steps) {
      rerender({ job: jobFixture(step) })
      seen.push(result.current.expected, result.current.preview?.written_at ?? null)
    }
    expect(seen).toEqual([
      true,
      true, draft.written_at,
      true, draft.written_at,
      true, draft.written_at,
      true, draft.written_at,
      true, draft2.written_at,
    ])
  })

  it('false after true, before any draft was shown, means no draft will come', () => {
    const { result, rerender } = feed(jobFixture({ preview_expected: true }))
    rerender({ job: jobFixture({ preview_expected: false }) })
    expect(result.current).toEqual({ expected: false, preview: null })
  })

  it('false after a draft was shown does not take it away', () => {
    const { result, rerender } = feed(jobFixture({ preview_expected: true, preview: draft }))
    rerender({ job: jobFixture({ preview_expected: false, preview: null }) })
    expect(result.current.expected).toBe(true)
    expect(result.current.preview).toEqual(draft)
  })

  it('the last draft stays when the job is done, until another job comes', () => {
    const { result, rerender } = feed(jobFixture({ preview_expected: true, preview: draft }))
    rerender({ job: jobFixture({ status: 'done', preview_expected: true, preview: null }) })
    expect(result.current.preview).toEqual(draft)
    rerender({ job: jobFixture({ id: 'j2', preview_expected: null }) })
    expect(result.current).toEqual({ expected: false, preview: null })
  })

  it('a draft alone (no preview_expected from the server) counts as expected', () => {
    const { result } = feed(jobFixture({ preview: draft }))
    expect(result.current.expected).toBe(true)
  })
})
