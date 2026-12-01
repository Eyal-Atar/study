import { describe, expect, it } from 'vitest'
import { EVENING_ISO, NOW_ISO, ZONE } from './clock.ts'
import type { RouteObject } from 'react-router'
import { routes } from '../src/app/routes'
import { ACTS, parseAct } from './run/acts.ts'
import { REQUIRED_STATES, SCENES, findScene, shotUrl, type Scene } from './scenes.ts'

// The full pattern of every route of routes.tsx: children join their parent's path, a route without a path
// passes the parent's on, and an index route is its parent's path (or '/').
export function routePatterns(list: readonly RouteObject[], parent = ''): string[] {
  const patterns: string[] = []
  for (const route of list) {
    const own = route.index === true ? parent || '/' : route.path === undefined ? parent : route.path.startsWith('/') || route.path === '*' ? route.path : `${parent}/${route.path}`
    if (route.path !== undefined || route.index === true) patterns.push(own)
    if (route.children !== undefined) patterns.push(...routePatterns(route.children, route.path === undefined ? parent : own))
  }
  return [...new Set(patterns)]
}

// Routes that are no screen of their own, with the reason.
const SKIPPED: Record<string, string> = {
  '/': 'redirect to /calendar',
  '/today': 'redirect',
  '/week': 'redirect',
  '/onboarding': 'redirect to /onboarding/exams',
  '/dev/components': 'dev build only',
}
// Routes that have no scene yet: none.
const PENDING: string[] = []

// The path of a scene, without its query, against the pattern of its route: ':param' is one segment, and the
// 404 and the boot screen take any path.
function pathFitsRoute(route: string, path: string): boolean {
  if (route === '*' || route === '(boot)') return true
  const bare = path.split('?')[0] ?? ''
  const pattern = route.split('/').map((part) => (part.startsWith(':') ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')
  return new RegExp(`^${pattern}$`).test(bare)
}

function scene(path: string, id = 'probe'): Scene {
  return { id, route: path, path, state: 'data', user: 'signed-out', note: 'probe' }
}

describe('the scene manifest', () => {
  it('gives every scene a unique kebab-case id', () => {
    const ids = SCENES.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  it('keeps the scenes of the first task', () => {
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

  it('reads the route patterns of routes.tsx', () => {
    const patterns = routePatterns(routes)
    for (const p of ['/login', '/auth/callback', '/exams/:examId', '/onboarding/building', '/focus/:blockId', '/calendar', '*', '/']) expect(patterns).toContain(p)
  })

  it('covers every route with a scene, but the skipped and the pending ones', () => {
    const covered = new Set(SCENES.map((s) => s.route))
    const missing = routePatterns(routes).filter((p) => !(p in SKIPPED) && !PENDING.includes(p) && !covered.has(p))
    expect(missing).toEqual([])
  })

  it('names only real routes, the 404, or the boot screen', () => {
    const known = new Set([...routePatterns(routes), '*', '(boot)'])
    for (const s of SCENES) expect(known.has(s.route), `${s.id}: ${s.route}`).toBe(true)
  })

  it('keeps the pending list to routes that exist', () => {
    const patterns = routePatterns(routes)
    for (const p of PENDING) expect(patterns).toContain(p)
  })

  it('has a scene in every required state of each route', () => {
    const lacking: string[] = []
    for (const [route, states] of Object.entries(REQUIRED_STATES)) {
      for (const state of states) {
        if (!SCENES.some((s) => s.route === route && s.state === state)) lacking.push(`${route} ${state}`)
      }
    }
    expect(lacking).toEqual([])
  })

  it('requires states only for routes that have scenes', () => {
    for (const route of Object.keys(REQUIRED_STATES)) expect(SCENES.some((s) => s.route === route), route).toBe(true)
  })

  it('gives every scene an act that exists, and a path under its route', () => {
    for (const s of SCENES) {
      if (s.act !== undefined) expect(ACTS[parseAct(s.act).name], `${s.id}: ${s.act}`).toBeTypeOf('function')
      expect(pathFitsRoute(s.route, s.path), `${s.id}: ${s.path} under ${s.route}`).toBe(true)
    }
  })

  it('tells a path under its route from one that is not', () => {
    expect(pathFitsRoute('/focus/:blockId', '/focus/b7')).toBe(true)
    expect(pathFitsRoute('/calendar', '/calendar?view=day')).toBe(true)
    expect(pathFitsRoute('/focus/:blockId', '/focus')).toBe(false)
    expect(pathFitsRoute('/exams', '/exams/e1')).toBe(false)
  })

  it('requires the states of the calendar and the focus screen', () => {
    expect(REQUIRED_STATES['/calendar']).toEqual(['data', 'empty', 'loading', 'error', 'offline'])
    expect(REQUIRED_STATES['/focus/:blockId']).toEqual(['data', 'loading', 'error', 'offline'])
  })

  it('opens a scene from the snapshot only offline', () => {
    const fromSnapshot = SCENES.filter((s) => s.prepare === 'snapshot')
    expect(fromSnapshot.length).toBeGreaterThan(0)
    for (const s of fromSnapshot) expect(s.state, s.id).toBe('offline')
  })

  it('gives every evening scene the closure flag', () => {
    for (const s of SCENES.filter((x) => x.clock === EVENING_ISO)) expect(s.data ?? [], s.id).toContain('closure')
  })

  it('keeps signed-out scenes to routes outside the sign-in', () => {
    const outside = new Set(['/login', '/terms', '/privacy', '/auth/callback', '/goodbye', '*', '(boot)'])
    for (const s of SCENES.filter((x) => x.user === 'signed-out')) expect(outside.has(s.route), s.id).toBe(true)
  })

  // S29 Task 3: an axe finding waits only for S29 Task 16 (the progress parts), on its element; the progress board
  // alone, which is all Task 16's, may wait without a target.
  it('lets an axe finding wait only for S29 Task 16, and without a target only on the progress board', () => {
    for (const scene of SCENES) {
      for (const allow of scene.allowAxe ?? []) {
        expect(allow.why, scene.id).toBe('S29 Task 16')
        if (allow.target === undefined) expect(scene.route, scene.id).toBe('/progress')
        // A bare class as a token would cover every element that has it: it is exact or it is not a target.
        if (allow.target !== undefined && /^\.[\w\\:-]+$/.test(allow.target)) expect(allow.exact, `${scene.id} ${allow.target}`).toBe(true)
      }
    }
    expect(findScene('calendar-data')?.allowAxe?.map((a) => a.target)).toContain('[aria-label="4-day streak, level 2"]')
  })

  it('writes every note as a sentence', () => {
    for (const s of SCENES) expect(s.note, s.id).toMatch(/\S.*\.$/)
  })
})
