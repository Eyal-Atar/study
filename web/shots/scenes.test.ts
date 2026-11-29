import { describe, expect, it } from 'vitest'
import { NOW_ISO, ZONE } from './clock.ts'
import { SCENES, findScene, shotUrl, type Scene } from './scenes.ts'

function scene(path: string, id = 'probe'): Scene {
  return { id, route: path, path, state: 'data', user: 'signed-out', note: 'probe' }
}

describe('the scene manifest', () => {
  it('gives every scene a unique kebab-case id', () => {
    const ids = SCENES.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it('holds the two scenes of the first task', () => {
    expect(SCENES.map((s) => s.id)).toEqual(['login-data', 'exams-data'])
    expect(findScene('login-data')).toMatchObject({ route: '/login', path: '/login', state: 'data', user: 'signed-out', full: true })
    expect(findScene('exams-data')).toMatchObject({ route: '/exams', path: '/exams', state: 'data', user: 'onboarded', full: true })
  })

  it('adds the scene parameter with ? or &', () => {
    expect(shotUrl(scene('/login', 'login-data'))).toBe('/login?__shot=login-data')
    expect(shotUrl(scene('/onboarding/building?job=j1', 'building-running'))).toBe('/onboarding/building?job=j1&__shot=building-running')
  })

  it('finds no scene for an unknown id or none', () => {
    expect(findScene('nope')).toBeUndefined()
    expect(findScene(null)).toBeUndefined()
  })

  it('gives every clock as an ISO instant', () => {
    for (const s of SCENES) {
      if (s.clock !== undefined) expect(Number.isNaN(Date.parse(s.clock))).toBe(false)
    }
  })

  it('sets the clock to 11:25 in Jerusalem', () => {
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' }).format(new Date(NOW_ISO))
    expect(time).toBe('11:25')
  })
})
