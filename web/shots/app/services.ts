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

function isNoHandler(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 404 && (error as { code?: unknown }).code === 'not_found'
}

// The auth, API and storage of a scene. The API is the scene's fake server, wrapped so that a loading
// scene keeps every GET but /me pending, an error scene fails them, and a call the server has no handler
// for is reported in the console (the runner fails a shot on console errors) before it is rethrown.
// /me stays: OnboardingGate needs it to reach the screen at all.
export function createShotServices(scene: Scene): ShotServices {
  const session = fakeSession({ id: 'user-a', email: 'noa.levi@example.com' })
  session.user.user_metadata = { full_name: 'Noa Levi' }
  const auth = createFakeAuth(scene.user === 'signed-out' ? null : session)
  const server = createShotServer(scene).api

  async function call(method: Method, path: string, send: () => Promise<unknown>): Promise<unknown> {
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
