import { onlineManager, QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { DailyFrame } from '../daily/DailyFrame'
import { addPending, readPending } from '../daily/pendingDone'
import { en } from '../i18n/dict/en'
import { en as oldEn } from '../i18n/en'
import { ReplanOfferProvider } from '../plan/ReplanOffer'
import { makeMe, USER_ID } from '../test/boardFixtures'
import { createFakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { ToastRegion } from '../ui/toast'
import { AppProviders } from './AppProviders'
import { DoneSender } from './DoneSender'

// W04 Task 9b: the queue sender sits above both frames, so a Done pressed offline reaches the server
// on a screen that has the new frame only, with no AppShell.

beforeEach(() => {
  window.localStorage.clear()
})
afterEach(() => {
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('DoneSender', () => {
  it('sends a waiting Done under DailyFrame alone, and the toast shows once, in the dictionary words', async () => {
    onlineManager.setOnline(false)
    addPending(USER_ID, 'b1', 1)
    const fake = createFakeApi()
      .on('GET /me', makeMe())
      .on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, {})
    const router = createMemoryRouter(
      [
        {
          Component: DoneSender,
          children: [
            {
              Component: DailyFrame,
              children: [{ path: '/x', element: <h1>Screen</h1> }],
            },
          ],
        },
      ],
      { initialEntries: ['/x'] },
    )
    render(
      <AppProviders
        auth={createFakeAuth(fakeSession({ id: USER_ID })).client}
        api={fake.api}
        storage={createFakeStorage().client}
        queryClient={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ReplanOfferProvider>
          <RouterProvider router={router} />
        </ReplanOfferProvider>
        <ToastRegion />
      </AppProviders>,
    )
    expect(
      await screen.findByRole('heading', { name: 'Screen' }),
    ).toBeInTheDocument()
    expect(fake.calls('POST')).toEqual([])

    act(() => {
      onlineManager.setOnline(true)
    })
    const region = within(
      await screen.findByRole('region', { name: oldEn.common.notifications }),
    )
    expect(await region.findByText(en.offline.doneSent(1))).toBeInTheDocument()
    await waitFor(() => {
      expect(fake.calls('POST', '/blocks/b1/complete')).toHaveLength(1)
    })
    expect(readPending(USER_ID)).toEqual([])
    expect(screen.getAllByText(en.offline.doneSent(1))).toHaveLength(1)
  })
})
