import { EVENING_ISO } from './clock.ts'

// The manifest of the screenshot machine: every scene is one screen in one state, shot in each theme and
// viewport. Data only (no DOM, no Node): the browser harness (shots/app) and the runner (shots/run) both read it.

export type Viewport = 'phone' | 'desktop'
export type Theme = 'day' | 'dusk'
export type StateKind = 'data' | 'empty' | 'loading' | 'error' | 'offline'
export type User = 'signed-out' | 'onboarding' | 'onboarded'

export interface Scene {
  // Unique, kebab-case: 'exams-data', 'exam-pending'.
  id: string
  // The pattern from routes.tsx it covers: '/exams/:examId'; '*' for the 404; '(boot)' for a screen that is no route.
  route: string
  // The URL that is opened, with the app's own query if any: '/onboarding/building?job=j1'.
  path: string
  state: StateKind
  user: User
  // Flags for the fake server, such as ['closure', 'one'].
  data?: string[]
  // Default: both.
  viewports?: Viewport[]
  // ISO; default NOW_ISO.
  clock?: string
  // More localStorage, set before any script (besides archi.theme).
  storage?: Record<string, string>
  // prefers-reduced-motion: reduce.
  reduced?: boolean
  // The name of an interaction in shots/run/acts.ts.
  act?: string
  // A selector that says the page is ready; default: the page's text stopped changing.
  ready?: string
  // Also a shot of the whole page height.
  full?: boolean
  // A console error that is expected, with the reason.
  allowConsole?: { pattern: string; why: string }[]
  // One line: what this shot shows.
  note: string
}

export const VIEWPORTS = {
  phone: { width: 390, height: 844, mobile: true },
  desktop: { width: 1280, height: 800, mobile: false },
} as const

export const THEMES: readonly Theme[] = ['day', 'dusk']

// The URL parameter that names the scene; the app itself reads view, date, from, job, code and error.
export const SHOT_PARAM = '__shot'

// What this device already celebrated, so that a celebration sheet does not open by itself on the progress board
// (the shape of celebrate/seen.ts): the day of the clock, level 2, and the three badges the demo student earned.
const CELEBRATED = {
  'archi.celebrated.user-a': JSON.stringify({ day: '2026-11-24', level: 2, badges: ['first_task', 'task_master_10', 'xp_1000'] }),
}

// The states that every route must have a scene for; checked in scenes.test.ts. A screen that has no such
// state in its code is left out here with the reason (a finding for Phase B), never given an invented one.
export const REQUIRED_STATES: Record<string, readonly StateKind[]> = {
  '/exams': ['data', 'empty', 'loading', 'error', 'offline'],
  '/exams/:examId': ['data', 'loading', 'error', 'offline'],
  '/progress': ['data', 'empty', 'loading', 'error', 'offline'],
  '/settings': ['data', 'loading', 'error', 'offline'],
  '/onboarding/exams': ['data', 'empty', 'loading', 'error', 'offline'],
  '/onboarding/materials': ['data', 'empty', 'loading', 'error'],
}

// A scene with the defaults of this task: the path is the route, and a screen that can scroll also gets a shot of
// its whole height.
function scene(id: string, route: string, state: StateKind, user: User, note: string, extra: Partial<Scene> = {}): Scene {
  return { id, route, path: route, state, user, full: true, note, ...extra }
}

const EVENING = EVENING_ISO

export const SCENES: readonly Scene[] = [
  // ---- Signed out ----
  scene('login-data', '/login', 'data', 'signed-out', 'The sign-in screen of a signed-out visitor.'),
  scene('login-offline', '/login', 'offline', 'signed-out', 'The sign-in screen after the browser went offline.'),
  scene('terms-data', '/terms', 'data', 'signed-out', 'The terms of use.'),
  scene('privacy-data', '/privacy', 'data', 'signed-out', 'The privacy policy.'),
  scene('auth-callback-loading', '/auth/callback', 'loading', 'signed-out', 'The sign-in callback while the session is still being read.', {
    data: ['auth-loading'],
    full: false,
  }),
  scene('auth-callback-error', '/auth/callback', 'error', 'signed-out', 'The sign-in callback when the provider returned an error.', {
    path: '/auth/callback?error=access_denied',
    full: false,
  }),
  scene('goodbye-data', '/goodbye', 'data', 'signed-out', 'The page a deleted account lands on.', { full: false }),
  scene('not-found-data', '*', 'data', 'signed-out', 'The page for an address that does not exist.', { path: '/no-such-page', full: false }),
  scene('config-error', '(boot)', 'error', 'signed-out', 'The screen of a build that has no Supabase or API address.', {
    path: '/',
    data: ['config-error'],
    full: false,
  }),

  // ---- Onboarding ----
  scene('onboarding-exams-empty', '/onboarding/exams', 'empty', 'onboarding', 'Step 1 with no exam yet.'),
  scene('onboarding-exams-data', '/onboarding/exams', 'data', 'onboarding', 'Step 1 with two exams added.'),
  scene('onboarding-exams-loading', '/onboarding/exams', 'loading', 'onboarding', 'Step 1 while the exams load.', { full: false }),
  scene('onboarding-exams-error', '/onboarding/exams', 'error', 'onboarding', 'Step 1 when the exams could not load.', { full: false }),
  scene('onboarding-exams-offline', '/onboarding/exams', 'offline', 'onboarding', 'Step 1 after the browser went offline.'),
  scene('onboarding-materials-data', '/onboarding/materials', 'data', 'onboarding', 'Step 2 with a ready file, a file being read and a failed file.'),
  scene('onboarding-materials-empty', '/onboarding/materials', 'empty', 'onboarding', 'Step 2 with no file yet.'),
  scene('onboarding-materials-loading', '/onboarding/materials', 'loading', 'onboarding', 'Step 2 while the files load.', { full: false }),
  scene('onboarding-materials-error', '/onboarding/materials', 'error', 'onboarding', 'Step 2 when the files could not load.', { full: false }),
  scene('onboarding-schedule-data', '/onboarding/schedule', 'data', 'onboarding', 'Step 3 with the live feasibility note, roomy.'),
  scene('onboarding-schedule-tight', '/onboarding/schedule', 'data', 'onboarding', 'Step 3 when the time before the first exam is tight: the note in the warning tone.', {
    data: ['tight'],
  }),
  scene('onboarding-schedule-loading', '/onboarding/schedule', 'loading', 'onboarding', 'Step 3 while the profile loads.', { data: ['me-loading'], full: false }),
  scene('onboarding-schedule-error', '/onboarding/schedule', 'error', 'onboarding', 'Step 3 when the profile could not load.', { data: ['me-error'], full: false }),
  scene('onboarding-fixed-hours-data', '/onboarding/fixed-hours', 'data', 'onboarding', 'Step 4, the question about fixed hours.'),
  scene('onboarding-fixed-hours-yes', '/onboarding/fixed-hours', 'data', 'onboarding', 'Step 4 after "Yes, I do": the small week.', { act: 'answerYes' }),
  scene('onboarding-fixed-hours-saved', '/onboarding/fixed-hours', 'data', 'onboarding', 'Step 4 coming back with busy times already saved.', {
    data: ['commitments'],
  }),
  scene('onboarding-fixed-hours-error', '/onboarding/fixed-hours', 'error', 'onboarding', 'Step 4 when the busy times could not load.', { full: false }),
  scene('onboarding-building-data', '/onboarding/building', 'data', 'onboarding', 'The build while the job is running.', {
    path: '/onboarding/building?job=j1',
  }),
  scene('onboarding-building-error', '/onboarding/building', 'error', 'onboarding', 'The build after the job failed.', {
    path: '/onboarding/building?job=j1',
    data: ['job-failed'],
  }),
  scene('onboarding-ready', '/onboarding/building', 'data', 'onboarding', 'The plan is ready, with the 50 XP of the first plan.', {
    path: '/onboarding/building?job=j1',
    data: ['job-done'],
  }),
  scene('onboarding-ready-xp0', '/onboarding/building', 'data', 'onboarding', 'The plan is ready, without XP.', {
    path: '/onboarding/building?job=j1',
    data: ['job-done-xp0'],
  }),

  // ---- Exams ----
  scene('exams-data', '/exams', 'data', 'onboarded', 'The exams list of an onboarded user with four exams.'),
  scene('exams-empty', '/exams', 'empty', 'onboarded', 'The exams list with no exam.'),
  scene('exams-archive-only', '/exams', 'data', 'onboarded', 'The exams list when every exam is closed: only the archive.', { data: ['archive-only'] }),
  scene('exams-loading', '/exams', 'loading', 'onboarded', 'The exams list while it loads.', { full: false }),
  scene('exams-error', '/exams', 'error', 'onboarded', 'The exams list when it could not load.', { full: false }),
  scene('exams-offline', '/exams', 'offline', 'onboarded', 'The exams list after the browser went offline.'),
  scene('exam-active', '/exams/:examId', 'data', 'onboarded', 'One exam that is still ahead: timeline, topics, tasks and the folded sections.', { path: '/exams/e4' }),
  scene('exam-materials-open', '/exams/:examId', 'data', 'onboarded', 'One exam with its files section open.', { path: '/exams/e4', act: 'openMaterials' }),
  scene('exam-pending', '/exams/:examId', 'data', 'onboarded', 'An exam that was sat today, waiting for the student to say how it went.', {
    path: '/exams/e1',
    clock: EVENING,
    data: ['closure'],
  }),
  scene('exam-waiting-retake', '/exams/:examId', 'data', 'onboarded', 'An exam waiting for its retake (Moed B).', { path: '/exams/e3', data: ['closure'] }),
  scene('exam-retake-active', '/exams/:examId', 'data', 'onboarded', 'An exam in its retake, active again.', { path: '/exams/e5', data: ['closure'] }),
  scene('exam-done', '/exams/:examId', 'data', 'onboarded', 'A closed exam in the archive.', { path: '/exams/e6', data: ['closure'] }),
  scene('exam-loading', '/exams/:examId', 'loading', 'onboarded', 'One exam while it loads.', { path: '/exams/e4', full: false }),
  scene('exam-error', '/exams/:examId', 'error', 'onboarded', 'One exam when it could not load.', { path: '/exams/e4', full: false }),
  scene('exam-missing', '/exams/:examId', 'data', 'onboarded', 'An address of an exam that does not exist.', {
    path: '/exams/nope',
    full: false,
  }),
  scene('exam-offline', '/exams/:examId', 'offline', 'onboarded', 'One exam after the browser went offline.', { path: '/exams/e4' }),

  // ---- Progress ----
  scene('progress-data', '/progress', 'data', 'onboarded', 'The progress board of a student on level 2 with some badges.', { storage: CELEBRATED }),
  scene('progress-empty', '/progress', 'empty', 'onboarded', 'The progress board of a student who has not studied yet.', { storage: CELEBRATED }),
  scene('progress-loading', '/progress', 'loading', 'onboarded', 'The progress board while it loads.', { full: false }),
  scene('progress-error', '/progress', 'error', 'onboarded', 'The progress board when it could not load.', { full: false }),
  scene('progress-offline', '/progress', 'offline', 'onboarded', 'The progress board after the browser went offline.', { storage: CELEBRATED }),

  // ---- Settings ----
  scene('settings-data', '/settings', 'data', 'onboarded', 'The settings with the profile, the busy times, the theme and the export.'),
  scene('settings-commitment-dialog', '/settings', 'data', 'onboarded', 'The settings with the "add a busy time" dialog open.', { act: 'addCommitment' }),
  scene('settings-loading', '/settings', 'loading', 'onboarded', 'The settings while the busy times load.', { full: false }),
  scene('settings-error', '/settings', 'error', 'onboarded', 'The settings when the busy times could not load.'),
  scene('settings-offline', '/settings', 'offline', 'onboarded', 'The settings after the browser went offline.'),
  scene('delete-account-data', '/settings/delete-account', 'data', 'onboarded', 'The page that asks to delete the account.'),
  scene('delete-account-offline', '/settings/delete-account', 'offline', 'onboarded', 'The delete-account page after the browser went offline.'),
]

export function shotUrl(scene: Scene): string {
  return `${scene.path}${scene.path.includes('?') ? '&' : '?'}${SHOT_PARAM}=${encodeURIComponent(scene.id)}`
}

export function findScene(id: string | null): Scene | undefined {
  if (id === null) return undefined
  return SCENES.find((scene) => scene.id === id)
}
