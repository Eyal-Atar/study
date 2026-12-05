import { describe, expect, it } from 'vitest'
import { EVENING_ISO, NOW_ISO, ZONE } from './clock.ts'
import type { RouteObject } from 'react-router'
import { routes } from '../src/app/routes'
import { ACTS, parseAct } from './run/acts.ts'
import { REQUIRED_STATES, SCENES, findScene, shotUrl, snapshotSourceId, type Scene } from './scenes.ts'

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
  '/today': 'redirect',
  '/week': 'redirect',
  '/progress': 'redirect',
  '/onboarding': 'redirect to /onboarding/exams',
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

  // W04 Task 15: the daily screens hold the final addresses.
  it('requires the states of the three daily screens, and of no old daily screen', () => {
    expect(REQUIRED_STATES['/']).toEqual(['data', 'empty', 'loading', 'error', 'offline'])
    expect(REQUIRED_STATES['/focus/:blockId']).toEqual(['data', 'loading', 'error', 'offline'])
    expect(REQUIRED_STATES['/calendar']).toEqual(['data', 'empty', 'loading', 'error', 'offline'])
    expect(REQUIRED_STATES['/progress']).toBeUndefined()
    for (const route of Object.keys(REQUIRED_STATES)) expect(route.startsWith('/next'), route).toBe(false)
  })

  it('names no temporary address of the daily screens', () => {
    for (const s of SCENES) {
      expect(s.route.startsWith('/next'), s.id).toBe(false)
      expect(s.path.startsWith('/next'), s.id).toBe(false)
    }
  })

  it('keeps no scene of the old calendar, focus screen or progress board, nor of the draft on the calendar (S59)', () => {
    for (const id of ['calendar-data', 'calendar-review', 'calendar-block-actions', 'focus-data', 'focus-missing', 'progress-data', 'onboarding-building-draft', 'onboarding-building-expected']) {
      expect(findScene(id), id).toBeUndefined()
    }
    for (const s of SCENES) expect(s.route, s.id).not.toBe('/progress')
  })

  it('requires the states of the main screen, in both languages, with the day that is done as its empty state', () => {
    for (const id of ['next-data-en', 'next-data-he', 'next-long-title-he', 'next-many-en', 'next-simulation-en', 'next-loading', 'next-error', 'next-offline']) {
      expect(findScene(id), id).toMatchObject({ route: '/', path: '/', user: 'onboarded' })
    }
    expect(findScene('next-day-done-en')).toMatchObject({ route: '/', state: 'empty' })
    expect(findScene('next-offline')).toMatchObject({ state: 'offline', prepare: 'snapshot' })
  })

  it('requires the states of the focus screen, in both languages, paused and with a long block', () => {
    const route = '/focus/:blockId'
    for (const id of ['focus-en', 'focus-he', 'focus-paused-en', 'focus-long-en', 'focus-loading', 'focus-error', 'focus-offline']) {
      expect(findScene(id), id).toMatchObject({ route, path: '/focus/n1', user: 'onboarded', full: false })
    }
    expect(findScene('focus-he')?.data).toContain('he')
    expect(findScene('focus-paused-en')).toMatchObject({ act: 'pressPause' })
    expect(findScene('focus-long-en')?.data).toContain('long-block')
    expect(findScene('focus-offline')).toMatchObject({ state: 'offline', prepare: 'snapshot' })
  })

  // Final review I1: "Not now" on the last block of the day, which stays the next thing, and the line that says where it went.
  it('requires the main screen after "Not now", with the line of where the block went', () => {
    expect(findScene('next-moved-en')).toMatchObject({ route: '/', state: 'data', user: 'onboarded', act: 'pressNotNow', full: false })
    expect(findScene('next-moved-en')?.data).toContain('last-block')
  })

  // W04 Task 11: the view after Done, on the address of the focus screen, shot once its motion is over.
  it('requires the done view: in both languages, with nothing after it, and with reduced motion', () => {
    for (const id of ['done-en', 'done-he', 'done-last-en', 'done-reduced-en']) {
      expect(findScene(id), id).toMatchObject({ route: '/focus/:blockId', path: '/focus/n1', state: 'data', user: 'onboarded', act: 'pressDone', full: false })
    }
    expect(findScene('done-he')?.data).toContain('he')
    expect(findScene('done-last-en')?.data).toContain('last-block')
    expect(findScene('done-reduced-en')).toMatchObject({ reduced: true })
    expect(findScene('done-en')?.reduced).not.toBe(true)
  })

  it('requires the states of the day calendar, in both languages, and a day with a missed block', () => {
    const route = '/calendar'
    for (const id of ['calendar-en', 'calendar-he', 'calendar-missed-en', 'calendar-empty-en', 'calendar-loading', 'calendar-error', 'calendar-offline']) {
      expect(findScene(id), id).toMatchObject({ route, path: route, user: 'onboarded', full: true })
    }
    expect(findScene('calendar-he')?.data).toContain('he')
    expect(findScene('calendar-he')?.storage).toMatchObject({ 'whatsnext.locale': 'he' })
    expect(findScene('calendar-missed-en')?.data).toContain('missed')
    expect(findScene('calendar-empty-en')).toMatchObject({ state: 'empty' })
    // Opened with no network, from the snapshot that a visit to the calendar itself left: the saved week comes back.
    expect(findScene('calendar-offline')).toMatchObject({ state: 'offline', prepare: 'snapshot', ready: '[data-day-view]' })
    expect(findScene('calendar-offline')?.snapshotFrom).toBeUndefined()
  })

  it('has the day calendar with another day chosen, in the evening, and with no saved week', () => {
    const route = '/calendar'
    // Wednesday 25 Nov, the day after TODAY: today is not the chosen day.
    expect(findScene('calendar-other-day-en')).toMatchObject({ route, path: '/calendar?date=2026-11-25', state: 'data', user: 'onboarded', full: true })
    // 20:10 in Jerusalem: the page opens on now, and the day has a block of 20 minutes.
    expect(findScene('calendar-evening-en')).toMatchObject({ route, path: route, state: 'data', clock: '2026-11-24T18:10:00Z', full: true })
    expect(findScene('calendar-evening-en')?.data).toContain('evening')
    // The snapshot of a visit to the main screen holds no week.
    expect(findScene('calendar-offline-unsaved')).toMatchObject({ route, path: route, state: 'offline', prepare: 'snapshot', snapshotFrom: 'next-data-en' })
  })

  it('names a scene that exists wherever a scene says whose snapshot it starts from', () => {
    for (const s of SCENES.filter((x) => x.snapshotFrom !== undefined)) {
      expect(s.prepare, s.id).toBe('snapshot')
      expect(findScene(s.snapshotFrom ?? ''), s.id).toMatchObject({ state: 'data' })
    }
  })

  it('has the three scenes of the week list, on the calendar route with ?view=list', () => {
    for (const id of ['week-en', 'week-he', 'week-offline']) {
      expect(findScene(id), id).toMatchObject({ route: '/calendar', path: '/calendar?view=list', user: 'onboarded' })
    }
    expect(findScene('week-he')?.data).toContain('he')
    expect(findScene('week-he')?.storage).toMatchObject({ 'whatsnext.locale': 'he' })
    expect(findScene('week-offline')).toMatchObject({ state: 'offline' })
    expect(findScene('week-offline')?.prepare).toBeUndefined()
  })

  // LocaleSync follows the profile: a Hebrew device with an English profile is put back to English.
  it('gives a signed-in Hebrew scene both the device language and the Hebrew profile', () => {
    const hebrew = SCENES.filter((s) => s.user !== 'signed-out' && (s.storage?.['whatsnext.locale'] === 'he' || s.data?.includes('he') === true))
    expect(hebrew.length).toBeGreaterThan(0)
    for (const s of hebrew) {
      expect(s.storage?.['whatsnext.locale'], s.id).toBe('he')
      expect(s.data ?? [], s.id).toContain('he')
    }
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
    const outside = new Set(['/login', '/terms', '/privacy', '/auth/callback', '/goodbye', '/dev/gallery', '*', '(boot)'])
    for (const s of SCENES.filter((x) => x.user === 'signed-out')) expect(outside.has(s.route), s.id).toBe(true)
  })

  // The deferred progress findings are closed: no allowance waits for it any more, and a bare class as a
  // target would cover every element that has it, so it is exact or it is not a target.
  it('keeps no axe allowance that waits for the progress task', () => {
    for (const scene of SCENES) {
      for (const allow of scene.allowAxe ?? []) {
        expect(allow.why, scene.id).not.toMatch(/Task 16/)
        if (allow.target !== undefined && /^\.[\w\\:-]+$/.test(allow.target)) expect(allow.exact, `${scene.id} ${allow.target}`).toBe(true)
      }
    }
  })

  it('writes every note as a sentence', () => {
    for (const s of SCENES) expect(s.note, s.id).toMatch(/\S.*\.$/)
  })
})

describe('the scene that writes the snapshot of an offline scene', () => {
  // The old calendar, whose visit wrote the snapshot of every other route, is gone (W04 Task 15).
  it('is the day calendar for the calendar, and the main screen for every other route', () => {
    // The week is saved only by a visit to the calendar itself (it asks GET /next too).
    expect(snapshotSourceId('/calendar')).toBe('calendar-en')
    expect(snapshotSourceId('/')).toBe('next-data-en')
    expect(snapshotSourceId('/focus/:blockId')).toBe('next-data-en')
    expect(snapshotSourceId('/exams')).toBe('next-data-en')
  })

  it('names scenes that exist, in the data state', () => {
    for (const route of ['/', '/calendar', '/focus/:blockId']) expect(findScene(snapshotSourceId(route)), route).toMatchObject({ state: 'data' })
  })
})
