import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApiError } from '../../src/api/client'
import type { Scene } from '../scenes.ts'
import { createShotServices } from './services.ts'

function scene(overrides: Partial<Scene>): Scene {
  return { id: 'probe', route: '/exams', path: '/exams', state: 'data', user: 'onboarded', note: 'probe', ...overrides }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createShotServices', () => {
  it('keeps every GET but /me pending in a loading scene', async () => {
    const { api } = createShotServices(scene({ state: 'loading' }))
    let settled = false
    void api.get('/exams').then(
      () => (settled = true),
      () => (settled = true),
    )
    await sleep(50)
    expect(settled).toBe(false)
    await expect(api.get('/me')).resolves.toMatchObject({ id: 'user-a' })
  })

  it('fails every GET but /me with a 500 in an error scene', async () => {
    const { api } = createShotServices(scene({ state: 'error' }))
    await expect(api.get('/exams')).rejects.toMatchObject({ status: 500, code: 'internal_error' } satisfies Partial<ApiError>)
    await expect(api.get('/me')).resolves.toMatchObject({ id: 'user-a' })
  })

  it('reports a call without a handler in the console and rethrows it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { api } = createShotServices(scene({}))
    await expect(api.get('/nowhere')).rejects.toMatchObject({ status: 404 })
    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0]?.[0])).toMatch(/^\[fake-api\] no handler for GET \/nowhere/)
  })

  it('signs in Noa Levi unless the scene is signed out', async () => {
    const signedIn = await createShotServices(scene({})).auth.getSession()
    expect(signedIn.data.session?.user).toMatchObject({ id: 'user-a', email: 'noa.levi@example.com', user_metadata: { full_name: 'Noa Levi' } })
    const signedOut = await createShotServices(scene({ user: 'signed-out' })).auth.getSession()
    expect(signedOut.data.session).toBeNull()
  })

  it('answers the exams of an onboarded user', async () => {
    const { api } = createShotServices(scene({}))
    const exams = await api.get<unknown[]>('/exams')
    expect(exams).toHaveLength(4)
  })
})
