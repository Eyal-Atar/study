import { createFakeApi, type FakeApi } from '../../../src/test/fakeApi'
import type { Scene } from '../../scenes.ts'
import { examsRoutes } from './exams.ts'
import { meOf } from './me.ts'
import { progressRoutes } from './progress.ts'

// The fake server of a scene, put together from one module per area. A signed-out visitor gets no data.
export function createShotServer(scene: Scene): FakeApi {
  const fake = createFakeApi()
  if (scene.user === 'signed-out') return fake
  fake.on('GET /me', meOf(scene.user))
  examsRoutes(fake)
  progressRoutes(fake)
  return fake
}
