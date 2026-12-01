import { QueryClient } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import type { ApiClient } from '../api/client'
import type { StorageClient } from '../auth/storage'
import { AppProviders } from '../app/AppProviders'
import { routes } from '../app/routes'
import type { FakeAuth } from './fakeAuth'
import { silentApi } from './fakeApi'
import { createFakeStorage } from './fakeStorage'

interface RouteOptions {
  auth: FakeAuth
  api?: ApiClient
  storage?: StorageClient
  queryClient?: QueryClient
  // null: reminders are not set up, as without VITE_VAPID_PUBLIC_KEY.
  vapidPublicKey?: string | null
}

// The real routes at `path`, inside the real providers, with a fake auth client.
function routeTree(path: string, { auth, api, storage, queryClient, vapidPublicKey = null }: RouteOptions) {
  const client = queryClient ?? new QueryClient({ defaultOptions: { queries: { retry: false } } })
  // Tests that do not care about the API get one that never answers.
  const apiClient = api ?? silentApi()
  // Tests that do not care about Storage get one where every upload succeeds.
  const storageClient = storage ?? createFakeStorage().client
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const element = (
    <StrictMode>
      <AppProviders auth={auth.client} api={apiClient} storage={storageClient} queryClient={client} vapidPublicKey={vapidPublicKey}>
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>
  )
  return { element, router }
}

// Renders the real routes at `path`, inside the real providers, with a fake auth client.
export function renderRoute(path: string, options: RouteOptions) {
  const { element, router } = routeTree(path, options)
  return { ...render(element), router }
}

// The same tree, mounted outside Testing Library, so the cleanup after each test (src/test/setup.ts) leaves
// it in place: a file whose tests only read one large page renders it once in beforeAll and unmounts it in
// afterAll, instead of once per test. A test that clicks or changes the page renders its own.
export async function mountRoute(path: string, options: RouteOptions) {
  const { element, router } = routeTree(path, options)
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  await act(async () => {
    root.render(element)
    await Promise.resolve()
  })
  return {
    router,
    unmount: async () => {
      await act(async () => {
        root.unmount()
        await Promise.resolve()
      })
      container.remove()
    },
  }
}
