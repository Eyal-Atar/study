import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiContext } from '../api/ApiContext'
import { ApiError } from '../api/client'
import { AuthContext, type AuthState } from '../auth/AuthContext'
import { boardKey, planKey, todayKey } from '../board/api'
import type { Plan, Today } from '../board/types'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { fakeSession } from '../test/fakeAuth'
import { makeBlock, makePlan, makeToday } from '../test/boardFixtures'
import { addPending, readPending } from './pendingDone'
import { PendingDoneSync } from './PendingDoneSync'

// The sender of the Done presses kept on the device without a network (S56 Task 11).

const UID = 'user-a'
const COMPLETE = /^\/blocks\/[^/]+\/complete$/

function harness(fake: FakeApi, state: AuthState = { status: 'signed_in', session: fakeSession({ id: UID }) }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const tree = (auth: AuthState) => (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <ApiContext value={fake.api}>
          <AuthContext
            value={{
              ...auth,
              signInWithGoogle: () => Promise.resolve(),
              signOut: () => Promise.resolve(),
            }}
          >
            <PendingDoneSync onSent={onSent} />
          </AuthContext>
        </ApiContext>
      </QueryClientProvider>
    </StrictMode>
  )
  const rendered = render(tree(state))
  return {
    ...rendered,
    queryClient,
    invalidate,
    setAuth: (next: AuthState) => {
      rendered.rerender(tree(next))
    },
  }
}

function fakeServer() {
  return createFakeApi().on({ method: 'POST', path: COMPLETE }, {})
}

function setOnline(online: boolean) {
  act(() => {
    onlineManager.setOnline(online)
  })
}

const onSent = vi.fn()

beforeEach(() => {
  onSent.mockClear()
  window.localStorage.clear()
})
afterEach(() => {
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('PendingDoneSync', () => {
  it('sends a waiting Done once the network is back: one POST, the queue empty, the board fresh', async () => {
    onlineManager.setOnline(false)
    addPending(UID, 'b1', 1)
    const fake = fakeServer()
    const { invalidate } = harness(fake)
    expect(fake.calls('POST')).toEqual([])

    setOnline(true)
    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST', '/blocks/b1/complete')).toHaveLength(1)
    expect(fake.calls('POST')).toHaveLength(1)
    expect(readPending(UID)).toEqual([])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: boardKey(UID) })
  })

  it('sends the press time and the focused minutes; an old v 1 item sends the time only', async () => {
    window.localStorage.setItem(
      `archi.pendingDone.${UID}`,
      JSON.stringify({ v: 1, items: [{ blockId: 'old', at: 1700000000000 }] }),
    )
    const at = Date.now() - 60_000
    addPending(UID, 'b1', at, 42)
    const fake = fakeServer()
    harness(fake)

    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(2)
    })
    expect(fake.calls('POST', '/blocks/old/complete')[0]?.body).toEqual({ completed_at: new Date(1700000000000).toISOString() })
    expect(fake.calls('POST', '/blocks/b1/complete')[0]?.body).toEqual({ completed_at: new Date(at).toISOString(), focused_minutes: 42 })
  })

  it('a 422 sends the same item once more without completed_at (its minutes stay), then goes on to the next', async () => {
    addPending(UID, 'b1', Date.now() + 3_600_000, 30)
    addPending(UID, 'b2', Date.now() - 1000, 20)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, (call: { path: string; body: unknown }) =>
      call.path === '/blocks/b1/complete' && typeof call.body === 'object' && call.body !== null && 'completed_at' in call.body
        ? problem(422, 'validation_error')
        : {},
    )
    harness(fake)

    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(2)
    })
    expect(fake.calls('POST', '/blocks/b1/complete').map((c) => c.body)).toEqual([
      { completed_at: expect.any(String) as unknown, focused_minutes: 30 },
      { focused_minutes: 30 },
    ])
    expect(fake.calls('POST', '/blocks/b2/complete')).toHaveLength(1)
    expect(readPending(UID)).toEqual([])
  })

  it('a 422 on an item with no minutes is sent once more with no body', async () => {
    addPending(UID, 'b1', Date.now() + 3_600_000)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, (call: { body: unknown }) =>
      call.body === undefined ? {} : problem(422, 'validation_error'),
    )
    harness(fake)

    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST', '/blocks/b1/complete').map((c) => c.body === undefined)).toEqual([false, true])
  })

  it('a 422 also with no body stops the queue and keeps the item', async () => {
    addPending(UID, 'b1', 1, 30)
    addPending(UID, 'b2', 2)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, problem(422, 'validation_error'))
    harness(fake)

    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(2)
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(fake.calls('POST').map((c) => c.path)).toEqual(['/blocks/b1/complete', '/blocks/b1/complete'])
    expect(readPending(UID).map((i) => i.blockId)).toEqual(['b1', 'b2'])
  })

  it('a 500 is not tried again with no body', async () => {
    addPending(UID, 'b1', 1, 30)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, problem(500, 'internal'))
    harness(fake)

    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(1)
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(fake.calls('POST')).toHaveLength(1)
    expect(readPending(UID).map((i) => i.blockId)).toEqual(['b1'])
  })

  it('an at that is no date is sent with no completed_at, and does not throw', async () => {
    addPending(UID, 'b1', 1e20, 5)
    const fake = fakeServer()
    harness(fake)

    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST', '/blocks/b1/complete')[0]?.body).toEqual({ focused_minutes: 5 })
    expect(readPending(UID)).toEqual([])
  })

  it('sends at once when it mounts online with a waiting Done (a refresh after the network is back)', async () => {
    addPending(UID, 'b1', 1)
    const fake = fakeServer()
    harness(fake)

    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST')).toHaveLength(1)
  })

  it('a block the server no longer has (404) leaves the queue, with no toast', async () => {
    addPending(UID, 'gone', 1)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, problem(404, 'not_found'))
    const { invalidate } = harness(fake)

    await waitFor(() => {
      expect(readPending(UID)).toEqual([])
    })
    expect(fake.calls('POST')).toHaveLength(1)
    expect(invalidate).not.toHaveBeenCalled()
    expect(onSent).not.toHaveBeenCalled()
  })

  it('a network error keeps it and stops; the next time the network is back it is sent', async () => {
    addPending(UID, 'b1', 1)
    addPending(UID, 'b2', 2)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, new ApiError(0, 'network', null))
    harness(fake)

    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(1)
    })
    // Stopped at the first: the second was not tried.
    await act(async () => {
      await Promise.resolve()
    })
    expect(fake.calls('POST')).toHaveLength(1)
    expect(readPending(UID).map((i) => i.blockId)).toEqual(['b1', 'b2'])

    fake.on({ method: 'POST', path: COMPLETE }, {})
    setOnline(false)
    setOnline(true)
    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(2)
    })
    expect(fake.calls('POST').map((c) => c.path)).toEqual(['/blocks/b1/complete', '/blocks/b1/complete', '/blocks/b2/complete'])
    expect(readPending(UID)).toEqual([])
  })

  it('another error (a 500) also keeps it', async () => {
    addPending(UID, 'b1', 1)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, problem(500, 'internal'))
    harness(fake)

    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(1)
    })
    expect(readPending(UID).map((i) => i.blockId)).toEqual(['b1'])
  })

  // Final fix round (M1): a failure that is not the network (one 500) is tried again when the
  // window comes back to the student: on focus, or when the page is visible again.
  it('after a 500, the window coming back into focus tries it again, once', async () => {
    addPending(UID, 'b1', 1)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, problem(500, 'internal'))
    harness(fake)
    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(1)
    })
    await act(async () => {
      await Promise.resolve()
    })

    let release: () => void = () => undefined
    fake.on(
      { method: 'POST', path: COMPLETE },
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({})
          }
        }),
    )
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(2)
    })
    // Focus again while the run is still going: no second run.
    act(() => {
      window.dispatchEvent(new Event('focus'))
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => {
      release()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST')).toHaveLength(2)
    expect(readPending(UID)).toEqual([])
  })

  it('after a 500, the page becoming visible tries it again; a hidden page does not', async () => {
    addPending(UID, 'b1', 1)
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, problem(500, 'internal'))
    harness(fake)
    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(1)
    })
    await act(async () => {
      await Promise.resolve()
    })
    fake.on({ method: 'POST', path: COMPLETE }, {})

    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(fake.calls('POST')).toHaveLength(1)

    visibility.mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST')).toHaveLength(2)
    expect(readPending(UID)).toEqual([])
    visibility.mockRestore()
  })

  it('does not send while auth is offline, even with a network, and sends once signed in', async () => {
    addPending(UID, 'b1', 1)
    const fake = fakeServer()
    const { setAuth } = harness(fake, { status: 'offline', userId: UID })
    await act(async () => {
      await Promise.resolve()
    })
    expect(onlineManager.isOnline()).toBe(true)
    expect(fake.calls('POST')).toEqual([])

    setAuth({ status: 'signed_in', session: fakeSession({ id: UID }) })
    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST')).toHaveLength(1)
  })

  it('two waiting: in order, one after the other, and one toast for both', async () => {
    onlineManager.setOnline(false)
    addPending(UID, 'b1', 1)
    addPending(UID, 'b2', 2)
    let inFlight = 0
    let most = 0
    const fake = createFakeApi().on({ method: 'POST', path: COMPLETE }, async () => {
      inFlight += 1
      most = Math.max(most, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight -= 1
      return {}
    })
    harness(fake)

    setOnline(true)
    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(2)
    })
    expect(fake.calls('POST').map((c) => c.path)).toEqual(['/blocks/b1/complete', '/blocks/b2/complete'])
    expect(most).toBe(1)
    expect(onSent).toHaveBeenCalledTimes(1)
  })

  it('under StrictMode, and with the network flapping during the run, each item is sent once', async () => {
    onlineManager.setOnline(false)
    addPending(UID, 'b1', 1)
    let release: () => void = () => undefined
    const fake = createFakeApi().on(
      { method: 'POST', path: COMPLETE },
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({})
          }
        }),
    )
    harness(fake)

    setOnline(true)
    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(1)
    })
    setOnline(false)
    setOnline(true)
    await act(async () => {
      release()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(onSent).toHaveBeenCalledWith(1)
    })
    expect(fake.calls('POST')).toHaveLength(1)
    expect(readPending(UID)).toEqual([])
  })

  it('stops when the user changes during a run: nothing more is sent, no toast, the rest stays in the queue', async () => {
    onlineManager.setOnline(false)
    addPending(UID, 'b1', 1)
    addPending(UID, 'b2', 2)
    let release: () => void = () => undefined
    const fake = createFakeApi().on(
      { method: 'POST', path: COMPLETE },
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({})
          }
        }),
    )
    const { setAuth } = harness(fake)
    setOnline(true)
    await waitFor(() => {
      expect(fake.calls('POST')).toHaveLength(1)
    })

    setAuth({ status: 'signed_in', session: fakeSession({ id: 'user-b' }) })
    await act(async () => {
      release()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(fake.calls('POST')).toHaveLength(1)
    expect(readPending(UID).map((i) => i.blockId)).toEqual(['b2'])
    expect(onSent).not.toHaveBeenCalled()
  })
})

describe('PendingDoneSync, the board while a Done waits (fix round 1)', () => {
  const B1 = makeBlock({ id: 'b1', status: 'planned', state: 'upcoming' })
  const B2 = makeBlock({ id: 'b2', status: 'planned', state: 'upcoming' })

  it('marks the waiting block done in what the cache already holds (a restored snapshot)', () => {
    onlineManager.setOnline(false)
    addPending(UID, 'b1', 1)
    const fake = fakeServer()
    const queryClient = new QueryClient()
    queryClient.setQueryData(todayKey(UID), makeToday([B1, B2], { planned_minutes: 120, done_minutes: 0 }))
    render(
      <QueryClientProvider client={queryClient}>
        <ApiContext value={fake.api}>
          <AuthContext value={{ status: 'offline', userId: UID, signInWithGoogle: () => Promise.resolve(), signOut: () => Promise.resolve() }}>
            <PendingDoneSync onSent={onSent} />
          </AuthContext>
        </ApiContext>
      </QueryClientProvider>,
    )

    const today = queryClient.getQueryData<Today>(todayKey(UID))
    expect(today?.blocks.find((b) => b.id === 'b1')).toMatchObject({ status: 'done', state: 'done' })
    expect(today?.blocks.find((b) => b.id === 'b2')).toMatchObject({ status: 'planned' })
    expect(today?.done_minutes).toBe(60)
    expect(today?.planned_minutes).toBe(60)
  })

  it('marks it done in a today or plan answer that comes before the queue is sent (no flash back to planned)', () => {
    onlineManager.setOnline(false)
    addPending(UID, 'b1', 1)
    const { queryClient } = harness(fakeServer())

    act(() => {
      queryClient.setQueryData(todayKey(UID), makeToday([B1, B2]))
      queryClient.setQueryData(planKey(UID, '2026-11-24', '2026-11-30'), makePlan([B1, B2]))
    })
    expect(queryClient.getQueryData<Today>(todayKey(UID))?.blocks.find((b) => b.id === 'b1')?.status).toBe('done')
    expect(queryClient.getQueryData<Plan>(planKey(UID, '2026-11-24', '2026-11-30'))?.blocks.find((b) => b.id === 'b1')?.status).toBe(
      'done',
    )
    expect(queryClient.getQueryData<Plan>(planKey(UID, '2026-11-24', '2026-11-30'))?.blocks.find((b) => b.id === 'b2')?.status).toBe(
      'planned',
    )
  })

  it('leaves the board alone once nothing waits', () => {
    const { queryClient } = harness(createFakeApi())
    act(() => {
      queryClient.setQueryData(todayKey(UID), makeToday([B1]))
    })
    expect(queryClient.getQueryData<Today>(todayKey(UID))?.blocks[0]?.status).toBe('planned')
  })
})
