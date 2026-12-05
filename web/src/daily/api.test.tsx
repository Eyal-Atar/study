import { waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { makeBlock, renderBoard, USER_ID } from '../test/boardFixtures'
import { createFakeApi, problem } from '../test/fakeApi'
import { actionErrorKey, nextKey, useComplete, useDefer, useNext, useReschedule } from './api'
import type { Next } from './types'

const NEXT: Next = {
  state: 'task',
  date: '2026-12-06',
  block: { ...makeBlock(), minutes: 60, days_to_exam: 3 },
  then: null,
  move_to: null,
  today: { total: 1, done: 0 },
  week: { days: [{ date: '2026-12-06', done: 0 }], done: 0 },
}

let actions: { complete: ReturnType<typeof useComplete>; defer: ReturnType<typeof useDefer>; reschedule: ReturnType<typeof useReschedule> }
let seen: Next | undefined

function Probe() {
  seen = useNext().data
  actions = { complete: useComplete(), defer: useDefer(), reschedule: useReschedule() }
  return null
}

function setup() {
  const fake = createFakeApi()
    .on('GET /next', NEXT)
    .on({ method: 'POST', path: /^\/blocks\// }, {})
  const rendered = renderBoard(<Probe />, { api: fake.api })
  return { fake, ...rendered }
}

describe('daily api', () => {
  it('keys next under the board', () => {
    expect(nextKey('u')).toEqual(['board', 'u', 'next'])
  })

  it('useNext reads GET /next', async () => {
    const { fake, queryClient } = setup()
    await waitFor(() => { expect(seen).toEqual(NEXT) })
    expect(fake.calls('GET', '/next')).toHaveLength(1)
    expect(queryClient.getQueryData(nextKey(USER_ID))).toEqual(NEXT)
  })

  it('complete posts the exact body and refreshes the board', async () => {
    const { fake, queryClient } = setup()
    await waitFor(() => { expect(seen).toBeDefined() })
    await actions.complete.mutateAsync({ blockId: 'b1', focusedMinutes: 25, completedAt: '2026-12-06T10:00:00Z' })
    expect(fake.calls('POST', '/blocks/b1/complete')[0]?.body).toEqual({ focused_minutes: 25, completed_at: '2026-12-06T10:00:00Z' })
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
    expect(queryClient.getQueryState(nextKey(USER_ID))?.isInvalidated).toBe(false)
  })

  it('complete sends an empty body when it has nothing to say', async () => {
    const { fake } = setup()
    await waitFor(() => { expect(seen).toBeDefined() })
    await actions.complete.mutateAsync({ blockId: 'b1' })
    expect(fake.calls('POST', '/blocks/b1/complete')[0]?.body).toEqual({})
  })

  it('defer posts to next and refreshes the board', async () => {
    const { fake } = setup()
    await waitFor(() => { expect(seen).toBeDefined() })
    await actions.defer.mutateAsync({ blockId: 'b2' })
    expect(fake.calls('POST', '/blocks/b2/defer')[0]?.body).toEqual({ to: 'next' })
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
  })

  it('reschedule posts today_only or tomorrow', async () => {
    const { fake } = setup()
    await waitFor(() => { expect(seen).toBeDefined() })
    await actions.reschedule.mutateAsync({ blockId: 'b3', when: 'today' })
    await actions.reschedule.mutateAsync({ blockId: 'b3', when: 'tomorrow' })
    expect(fake.calls('POST', '/blocks/b3/reschedule').map((c) => c.body)).toEqual([{ today_only: true }, { tomorrow: true }])
  })

  it('refreshes the board even when the write fails, and returns the error', async () => {
    const { fake } = setup()
    fake.on('POST /blocks/b4/defer', problem(409, 'placement_failed'))
    await waitFor(() => { expect(seen).toBeDefined() })
    await expect(actions.defer.mutateAsync({ blockId: 'b4' })).rejects.toBeInstanceOf(ApiError)
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
  })

  it('maps placement_failed to noRoom and everything else to actionError', () => {
    expect(actionErrorKey(problem(409, 'placement_failed'))).toBe('noRoom')
    expect(actionErrorKey(problem(500, 'boom'))).toBe('actionError')
    expect(actionErrorKey(new Error('x'))).toBe('actionError')
  })
})
