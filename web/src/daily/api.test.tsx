import { useEffect } from 'react'
import { waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { makeBlock, renderBoard, USER_ID } from '../test/boardFixtures'
import { createFakeApi, problem } from '../test/fakeApi'
import { boardKey } from '../board/api'
import { actionErrorKey, nextKey, useComplete, useDefer, useNext, useReschedule } from './api'
import type { Next, NextBlock } from './types'

const BLOCK: NextBlock = { ...makeBlock(), minutes: 60, days_to_exam: 3 }

const NEXT: Next = {
  state: 'task',
  date: '2026-12-06',
  block: BLOCK,
  then: null,
  move_to: null,
  today: { total: 1, done: 0 },
  week: { days: [{ date: '2026-12-06', done: 0 }], done: 0 },
}

interface Captured {
  seen?: Next
  actions?: { complete: ReturnType<typeof useComplete>; defer: ReturnType<typeof useDefer>; reschedule: ReturnType<typeof useReschedule> }
}
const captured: Captured = {}

function actions() {
  if (!captured.actions) throw new Error('Probe has not rendered')
  return captured.actions
}

function Probe() {
  const next = useNext().data
  const complete = useComplete()
  const defer = useDefer()
  const reschedule = useReschedule()
  useEffect(() => {
    captured.seen = next
    captured.actions = { complete, defer, reschedule }
  })
  return null
}

function setup() {
  const fake = createFakeApi()
    .on('GET /next', NEXT)
    .on({ method: 'POST', path: /^\/blocks\// }, {})
  const rendered = renderBoard(<Probe />, { api: fake.api })
  return { fake, ...rendered }
}

const OTHER_KEY = [...boardKey(USER_ID), 'today']

// A second board query that nothing observes: it only shows whether the board was invalidated.
function seedOther(queryClient: { setQueryData: (key: readonly unknown[], data: unknown) => unknown }) {
  queryClient.setQueryData(OTHER_KEY, { seeded: true })
}

describe('daily api', () => {
  it('keys next under the board', () => {
    expect(nextKey('u')).toEqual(['board', 'u', 'next'])
  })

  it('useNext reads GET /next', async () => {
    const { fake, queryClient } = setup()
    await waitFor(() => { expect(captured.seen).toEqual(NEXT) })
    expect(fake.calls('GET', '/next')).toHaveLength(1)
    expect(queryClient.getQueryData(nextKey(USER_ID))).toEqual(NEXT)
  })

  it('complete posts the exact body and refreshes the board', async () => {
    const { fake, queryClient } = setup()
    await waitFor(() => { expect(captured.seen).toBeDefined() })
    seedOther(queryClient)
    await actions().complete.mutateAsync({ blockId: 'b1', focusedMinutes: 25, completedAt: '2026-12-06T10:00:00Z' })
    expect(fake.calls('POST', '/blocks/b1/complete')[0]?.body).toEqual({ focused_minutes: 25, completed_at: '2026-12-06T10:00:00Z' })
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
    expect(queryClient.getQueryState(nextKey(USER_ID))?.isInvalidated).toBe(false)
    expect(queryClient.getQueryState(OTHER_KEY)?.isInvalidated).toBe(true)
  })

  it('complete sends an empty body when it has nothing to say', async () => {
    const { fake } = setup()
    await waitFor(() => { expect(captured.seen).toBeDefined() })
    await actions().complete.mutateAsync({ blockId: 'b1' })
    expect(fake.calls('POST', '/blocks/b1/complete')[0]?.body).toEqual({})
  })

  // W04 Task 10: the focus screen leaves on the server's answer to Done, not on the refresh after it.
  it('complete is over once the server answered, while the refresh of the board is still out', async () => {
    const { fake } = setup()
    await waitFor(() => { expect(captured.seen).toBeDefined() })
    fake.on('GET /next', () => new Promise(() => undefined))
    await expect(actions().complete.mutateAsync({ blockId: 'b1' })).resolves.toEqual({})
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
  })

  it('defer posts to next and refreshes the board', async () => {
    const { fake, queryClient } = setup()
    await waitFor(() => { expect(captured.seen).toBeDefined() })
    seedOther(queryClient)
    await actions().defer.mutateAsync({ blockId: 'b2', block: BLOCK, date: NEXT.date })
    // The block and the date stay on the device: only `to` is sent.
    expect(fake.calls('POST', '/blocks/b2/defer')[0]?.body).toEqual({ to: 'next' })
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
    expect(queryClient.getQueryState(OTHER_KEY)?.isInvalidated).toBe(true)
  })

  it('reschedule posts today_only or tomorrow and refreshes the board', async () => {
    const { fake, queryClient } = setup()
    await waitFor(() => { expect(captured.seen).toBeDefined() })
    seedOther(queryClient)
    await actions().reschedule.mutateAsync({ blockId: 'b3', when: 'today' })
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
    expect(queryClient.getQueryState(OTHER_KEY)?.isInvalidated).toBe(true)
    await actions().reschedule.mutateAsync({ blockId: 'b3', when: 'tomorrow' })
    expect(fake.calls('POST', '/blocks/b3/reschedule').map((c) => c.body)).toEqual([{ today_only: true }, { tomorrow: true }])
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(3) })
  })

  it('refreshes the board even when the write fails, and returns the error', async () => {
    const { fake } = setup()
    fake.on('POST /blocks/b4/defer', problem(409, 'placement_failed'))
    await waitFor(() => { expect(captured.seen).toBeDefined() })
    await expect(actions().defer.mutateAsync({ blockId: 'b4', block: BLOCK, date: NEXT.date })).rejects.toBeInstanceOf(ApiError)
    await waitFor(() => { expect(fake.calls('GET', '/next')).toHaveLength(2) })
  })

  it('maps placement_failed to noRoom and everything else to actionError', () => {
    expect(actionErrorKey(problem(409, 'placement_failed'))).toBe('noRoom')
    expect(actionErrorKey(problem(500, 'boom'))).toBe('actionError')
    expect(actionErrorKey(new Error('x'))).toBe('actionError')
  })
})
