import { createFakeApi, type FakeApi } from '../../../src/test/fakeApi'
import type { Scene } from '../../scenes.ts'
import { closureRoutes } from './closure.ts'
import { examsRoutes } from './exams.ts'
import { MEASURED_PACE, meOf } from './me.ts'
import { nextRoutes } from './next.ts'
import { onboardingRoutes } from './onboarding.ts'
import { progressRoutes } from './progress.ts'
import { settingsRoutes } from './settings.ts'

// What a module of the server knows about the scene it serves.
export interface ShotContext {
  fake: FakeApi
  scene: Scene
  // scene.data as a lookup: has('closure').
  has: (flag: string) => boolean
}

// The fake server of a scene, put together from one module per area; later modules override earlier ones. A
// signed-out visitor gets no data.
export function createShotServer(scene: Scene): FakeApi {
  const fake = createFakeApi()
  if (scene.user === 'signed-out') return fake
  const flags = new Set(scene.data ?? [])
  const ctx: ShotContext = { fake, scene, has: (flag) => flags.has(flag) }
  // `pace` (S48): the student has a measured pace, which the settings say in words.
  // `he` (W04): the profile's language is Hebrew.
  const me = meOf(scene.user, flags.has('he'))
  fake.on('GET /me', flags.has('pace') ? { ...me, pace: MEASURED_PACE } : me)
  examsRoutes(ctx)
  onboardingRoutes(ctx)
  settingsRoutes(ctx)
  closureRoutes(ctx)
  progressRoutes(ctx)
  nextRoutes(ctx)
  return fake
}
