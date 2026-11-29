import type { ApiClient } from '../../src/api/client'
import type { StorageClient } from '../../src/auth/storage'
import type { AuthClient } from '../../src/auth/supabase'
import { problem } from '../../src/test/fakeApi'
import { createFakeAuth, fakeSession } from '../../src/test/fakeAuth'
import { createFakeStorage } from '../../src/test/fakeStorage'
import type { Scene } from '../scenes.ts'
import { createShotServer } from './server/index.ts'

export interface ShotServices {
  auth: AuthClient
  api: ApiClient
  storage: StorageClient
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

// The fake API rejects a call no handler answers with a bare 404 not_found. A 404 that a scene means carries a
// detail (server/problems.ts), so only the bare one is a missing handler.
function isNoHandler(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const { status, code, details } = error as { status?: unknown; code?: unknown; details?: Record<string, unknown> }
  return status === 404 && code === 'not_found' && details?.shots !== 'intended'
}

// The auth, API and storage of a scene. The API is the scene's fake server, wrapped so that a loading
// scene keeps every GET but /me pending, an error scene fails them, and a call the server has no handler
// for is reported in the console (the runner fails a shot on console errors) before it is rethrown.
// /me stays: OnboardingGate needs it to reach the screen at all.
export function createShotServices(scene: Scene): ShotServices {
  const session = fakeSession({ id: 'user-a', email: 'noa.levi@example.com' })
  session.user.user_metadata = { full_name: 'Noa Levi' }
  const auth = createFakeAuth(scene.user === 'signed-out' ? null : session)
  const flags = new Set(scene.data ?? [])
  // The sign-in callback while the session is still being read: it never finishes.
  if (flags.has('auth-loading')) {
    auth.client.getSession = () => new Promise(() => undefined)
    auth.client.onAuthStateChange = () => ({ data: { subscription: { unsubscribe: () => undefined } } })
  }
  const server = createShotServer(scene).api

  async function call(method: Method, path: string, send: () => Promise<unknown>): Promise<unknown> {
    // The profile of the onboarding steps that read it: loading, or failing.
    if (method === 'GET' && path === '/me') {
      if (flags.has('me-loading')) return new Promise<never>(() => undefined)
      if (flags.has('me-error')) throw problem(500, 'internal_error')
    }
    if (method === 'GET' && path !== '/me') {
      if (scene.state === 'loading') return new Promise<never>(() => undefined)
      if (scene.state === 'error') throw problem(500, 'internal_error')
    }
    try {
      return await send()
    } catch (error) {
      if (isNoHandler(error)) console.error(`[fake-api] no handler for ${method} ${path}`)
      throw error
    }
  }

  const api = {
    get: (path, init) => call('GET', path, () => server.get(path, init)),
    post: (path, body, init) => call('POST', path, () => server.post(path, body, init)),
    patch: (path, body, init) => call('PATCH', path, () => server.patch(path, body, init)),
    delete: (path, init) => call('DELETE', path, () => server.delete(path, init)),
  } as ApiClient

  return { auth: auth.client, api, storage: createFakeStorage().client }
}
