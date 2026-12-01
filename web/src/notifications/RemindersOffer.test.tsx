import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { AppProviders } from '../app/AppProviders'
import { en } from '../i18n/en'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { ToastRegion } from '../ui/toast'
import { VAPID_KEY, installFakePush, pushServer, type FakePush, type FakePushOptions } from './fakePush'
import { RemindersOffer } from './RemindersOffer'

let push: FakePush | null = null

afterEach(() => {
  push?.restore()
  push = null
})

function open(options: FakePushOptions = {}, { vapidPublicKey = VAPID_KEY }: { vapidPublicKey?: string | null } = {}) {
  push = installFakePush(options)
  const server = pushServer()
  const result = render(
    <AppProviders
      auth={createFakeAuth(fakeSession()).client}
      api={server.api}
      storage={createFakeStorage().client}
      queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      vapidPublicKey={vapidPublicKey}
    >
      <div data-testid="host">
        <RemindersOffer />
      </div>
      <ToastRegion />
    </AppProviders>,
  )
  return { ...result, server, push }
}

// The offer checks the browser's subscription first; a settled check leaves the host empty or not.
async function settle() {
  await waitFor(() => {
    expect(push?.getSubscription).toHaveBeenCalled()
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('RemindersOffer', () => {
  it('without a VAPID key there is nothing to offer, and no empty space', async () => {
    open({}, { vapidPublicKey: null })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByTestId('host')).toBeEmptyDOMElement()
  })

  it('a browser without the Push API gets no offer', async () => {
    open({ supported: false })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByTestId('host')).toBeEmptyDOMElement()
  })

  it('iPhone Safari outside the Home Screen app gets no offer', async () => {
    open({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', supported: false })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByTestId('host')).toBeEmptyDOMElement()
  })

  it('reminders already on in this browser: no offer', async () => {
    open({ permission: 'granted', subscribedWith: VAPID_KEY })
    await settle()
    expect(screen.getByTestId('host')).toBeEmptyDOMElement()
  })

  it('notifications blocked in this browser: no offer', async () => {
    open({ permission: 'denied' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByTestId('host')).toBeEmptyDOMElement()
  })

  it('otherwise the sentence and the settings button, and after turning on, a status line', async () => {
    const user = userEvent.setup()
    const { server } = open()
    expect(await screen.findByText(en.building.remindWhileWaiting)).toBeInTheDocument()
    const button = await screen.findByRole('button', { name: en.notifications.enable })

    await user.click(button)

    const status = await screen.findByText(en.building.remindersOn)
    expect(status).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('button', { name: en.notifications.enable })).not.toBeInTheDocument()
    expect(screen.queryByText(en.building.remindWhileWaiting)).not.toBeInTheDocument()
    expect(server.calls('POST', '/push/subscriptions')).toHaveLength(1)
  })

  it('turning on from the offer shows the status line and no success toast', async () => {
    const user = userEvent.setup()
    open()
    await user.click(await screen.findByRole('button', { name: en.notifications.enable }))
    expect(await screen.findByText(en.building.remindersOn)).toHaveAttribute('role', 'status')
    expect(screen.queryByText(en.notifications.enabled)).not.toBeInTheDocument()
  })

  it('denying at the browser prompt: the offer goes, with no unblocking instructions left behind', async () => {
    const user = userEvent.setup()
    open({ requestResult: 'denied' })
    await user.click(await screen.findByRole('button', { name: en.notifications.enable }))

    await waitFor(() => {
      expect(screen.getByTestId('host')).toBeEmptyDOMElement()
    })
    expect(screen.queryByText(en.notifications.blockedTitle)).not.toBeInTheDocument()
  })
})
