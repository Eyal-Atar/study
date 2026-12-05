import { EVENING_ISO, NOW_ISO } from './clock.ts'

// The manifest of the screenshot machine: every scene is one screen in one state, shot in each theme and
// viewport. Data only (no DOM, no Node): the browser harness (shots/app) and the runner (shots/run) both read it.

export type Viewport = 'phone' | 'desktop'
export type Theme = 'day'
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
  // More localStorage, set before any script.
  storage?: Record<string, string>
  // prefers-reduced-motion: reduce.
  reduced?: boolean
  // The name of an interaction in shots/run/acts.ts, with an argument after the first ':' ('pressBlock:b7').
  act?: string
  // 'snapshot': the page opens offline from the device snapshot that a visit to another scene wrote (snapshotSourceId, shoot.ts).
  prepare?: 'snapshot'
  // With prepare: the id of the scene whose visit writes that snapshot, when it is not the one of the route (snapshotSourceId).
  snapshotFrom?: string
  // A selector that says the page is ready; default: the page's text stopped changing.
  ready?: string
  // State offline: a selector that says the page went offline; default: the shell's [data-offline-notice].
  offlineReady?: string
  // Also a shot of the whole page height.
  full?: boolean
  // A console error that is expected, with the reason.
  allowConsole?: { pattern: string; why: string }[]
  // An axe rule that is expected on this scene, with the reason. With a target, only for elements whose selector holds
  // it as a whole token (checks.ts selectorHolds); with exact too, only for a selector that is the target itself.
  allowAxe?: { rule: string; why: string; target?: string; exact?: boolean }[]
  // --zoom (run/zoom.ts): a scene that cannot keep its overflow and its sheets inside the window at 200%, with the
  // reason. With a target, only when every element past the window holds it as a whole token (checks.ts selectorHolds).
  allowZoom?: { why: string; target?: string }
  // --keys (run/keys.ts): findings of the Tab walk that are expected, with the reason. Without a target the whole scene;
  // with one, only the stops (and unreached elements) whose description holds it as a whole token.
  allowKeys?: { why: string; target?: string }[]
  // One line: what this shot shows.
  note: string
}

export const VIEWPORTS = {
  phone: { width: 390, height: 844, mobile: true },
  desktop: { width: 1280, height: 800, mobile: false },
} as const

export const THEMES: readonly Theme[] = ['day']

// The URL parameter that names the scene; the app itself reads view, date, from, job, code and error.
export const SHOT_PARAM = '__shot'

// The states that every route must have a scene for; checked in scenes.test.ts. A screen that has no such
// state in its code is left out here with the reason (a finding for Phase B), never given an invented one.
export const REQUIRED_STATES: Record<string, readonly StateKind[]> = {
  '/exams': ['data', 'empty', 'loading', 'error', 'offline'],
  '/exams/:examId': ['data', 'loading', 'error', 'offline'],
  '/settings': ['data', 'loading', 'error', 'offline'],
  '/onboarding/exams': ['data', 'empty', 'loading', 'error', 'offline'],
  '/onboarding/materials': ['data', 'empty', 'loading', 'error'],
  // W04: the daily screens. The main screen's empty state is the day that is done; the calendar's is a day
  // with nothing on it.
  '/': ['data', 'empty', 'loading', 'error', 'offline'],
  '/focus/:blockId': ['data', 'loading', 'error', 'offline'],
  '/calendar': ['data', 'empty', 'loading', 'error', 'offline'],
}

// A scene with the defaults of this task: the path is the route, and a screen that can scroll also gets a shot of
// its whole height.
function scene(id: string, route: string, state: StateKind, user: User, note: string, extra: Partial<Scene> = {}): Scene {
  return { id, route, path: route, state, user, full: true, note, ...extra }
}

const EVENING = EVENING_ISO

// A scene of the main screen of the daily screens (W04). It fills the window and does not scroll. With the flag 'he' the
// profile is Hebrew, and so is the device (LocaleSync would put a Hebrew device with an English profile back in English).
function next(id: string, state: StateKind, note: string, extra: Partial<Scene> = {}): Scene {
  const hebrew = extra.data?.includes('he') === true
  return scene(id, '/', state, 'onboarded', note, { storage: { 'whatsnext.locale': hebrew ? 'he' : 'en' }, full: false, ...extra })
}

// A scene of the focus screen (W04 Task 10), of n1, the next block of server/next.ts. The clock of the machine
// stands still, so the screen shows the whole time of the block.
function focus(id: string, state: StateKind, note: string, extra: Partial<Scene> = {}): Scene {
  return { ...next(id, state, note, extra), route: '/focus/:blockId', path: '/focus/n1' }
}

// A scene of the day calendar (W04 Task 12): Tuesday 24 Nov on its hours (server/next.ts). The day is longer than the
// window, so it also gets a shot of its whole height.
function calendar(id: string, state: StateKind, note: string, extra: Partial<Scene> = {}): Scene {
  return { ...next(id, state, note, extra), route: '/calendar', path: extra.path ?? '/calendar', full: true }
}

const LIST_PATH = '/calendar?view=list'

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
    // The screen has no alert: the list of problems says it is there.
    ready: 'ul[dir=ltr] li',
    full: false,
  }),
  // W03: the gallery of the new kit, the gate of the scope. It is in this build alone (vite.config.ts defines
  // VITE_GALLERY), and the language is the device's: whatsnext.locale, as a visitor's choice would leave it.
  scene('gallery-en', '/dev/gallery', 'data', 'signed-out', 'Every component of the new kit, in English, left to right.', {
    storage: { 'whatsnext.locale': 'en' },
    act: 'burstSettled',
  }),
  scene('gallery-he', '/dev/gallery', 'data', 'signed-out', 'Every component of the new kit, in Hebrew, right to left.', {
    storage: { 'whatsnext.locale': 'he' },
    act: 'burstSettled',
  }),
  scene('gallery-switch', '/dev/gallery', 'data', 'signed-out', 'The gallery after its language switch was pressed: opened in English, now in Hebrew.', {
    storage: { 'whatsnext.locale': 'en' },
    act: 'switchLanguage',
  }),

  // ---- Onboarding ----
  scene('onboarding-exams-empty', '/onboarding/exams', 'empty', 'onboarding', 'Step 1 with no exam yet.'),
  scene('onboarding-exams-data', '/onboarding/exams', 'data', 'onboarding', 'Step 1 with two exams added.'),
  scene('onboarding-exams-very-hard', '/onboarding/exams', 'empty', 'onboarding', 'Step 1 with "Very hard" picked: the selected caption of the five-column row.', { act: 'pickVeryHard' }),
  // S48: the optional start time typed, so the X that takes it back is in the box.
  scene('onboarding-exams-time', '/onboarding/exams', 'empty', 'onboarding', 'Step 1 with a start time typed: the time field holds 09:00 and its remove button.', { act: 'typeExamTime:0900' }),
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
  // S58 (O1): the reminders offer under the stages. The harness gives the app a made-up VAPID key ('push'); the page
  // never asks for permission or subscribes. With no service worker, the check of this browser's subscription gives
  // up after 3 seconds, so the shot waits for the button.
  scene('onboarding-building-reminders', '/onboarding/building', 'data', 'onboarding', 'The build while the job is running, with the reminders offer.', {
    path: '/onboarding/building?job=j1',
    data: ['push'],
    ready: '[data-part="reminders-offer"] button',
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
  // W04: an old screen stays English and left to right when the profile says Hebrew: pixel-identical to exams-data.
  scene('exams-data-he-profile', '/exams', 'data', 'onboarded', 'The exams list of a user whose profile and device are Hebrew: still English, left to right, same as exams-data.', {
    storage: { 'whatsnext.locale': 'he' },
    data: ['he'],
  }),
  scene('exams-empty', '/exams', 'empty', 'onboarded', 'The exams list with no exam.'),
  scene('exams-archive-only', '/exams', 'data', 'onboarded', 'The exams list when every exam is closed: only the archive.', { data: ['archive-only'] }),
  // S48: the form of a new exam: name, date, the optional start time with its hint, difficulty.
  scene('exams-new-exam', '/exams', 'data', 'onboarded', 'The exams list with the "New exam" form open: the start time is empty, with its hint.', { act: 'newExam' }),
  scene('exams-loading', '/exams', 'loading', 'onboarded', 'The exams list while it loads.', { full: false }),
  scene('exams-error', '/exams', 'error', 'onboarded', 'The exams list when it could not load.', { full: false }),
  scene('exams-offline', '/exams', 'offline', 'onboarded', 'The exams list after the browser went offline.'),
  scene('exam-edit-recall', '/exams/:examId', 'data', 'onboarded', 'The edit form of a recall: its kind is shown as text, not chosen.', {
    path: '/exams/e4',
    act: 'editTask:Collisions and triggers',
  }),
  scene('exam-active', '/exams/:examId', 'data', 'onboarded', 'One exam that is still ahead, with a start time in its header: timeline, topics, tasks and the folded sections.', { path: '/exams/e4' }),
  // S48: the details form of an exam that has a start time: 09:00 in the time field, and the X that removes it.
  scene('exam-edit-details', '/exams/:examId', 'data', 'onboarded', 'One exam with its details form open: the saved start time and its remove button.', { path: '/exams/e4', act: 'editExam' }),
  // S48 fix round: a half-typed time (09:--) stops the save, with the error on the field.
  scene('exam-edit-time-incomplete', '/exams/:examId', 'data', 'onboarded', 'The details form saved with a half-typed start time: the error under the time field, and nothing sent.', {
    path: '/exams/e4',
    act: 'editExamHalfTime',
  }),
  // S48: 3 hours of this exam's plan are past the student's measured pace: the note in "Until the exam".
  scene('exam-over-pace', '/exams/:examId', 'data', 'onboarded', 'One exam with more planned than the student’s usual pace covers: the note under the timeline.', {
    path: '/exams/e4',
    data: ['pace', 'over-pace'],
  }),
  scene('exam-materials-open', '/exams/:examId', 'data', 'onboarded', 'One exam with its files section open.', { path: '/exams/e4', act: 'openMaterials' }),
  // S29 Task 5: a React Aria menu open, for the Tab walk (it closes when the focus leaves it).
  scene('exam-task-menu', '/exams/:examId', 'data', 'onboarded', 'One exam with the actions menu of its first task open.', {
    path: '/exams/e4',
    act: 'openTaskMenu',
    full: false,
  }),
  scene('exam-pending', '/exams/:examId', 'data', 'onboarded', 'An exam that was sat today, waiting for the student to say how it went.', {
    path: '/exams/e1',
    clock: EVENING,
    data: ['closure'],
  }),
  scene('exam-waiting-retake', '/exams/:examId', 'data', 'onboarded', 'An exam waiting for its retake (Moed B).', { path: '/exams/e3', data: ['closure'] }),
  scene('exam-retake-active', '/exams/:examId', 'data', 'onboarded', 'An exam in its retake, active again.', { path: '/exams/e5', data: ['closure'] }),
  scene('exam-done', '/exams/:examId', 'data', 'onboarded', 'A closed exam in the archive.', { path: '/exams/e6', data: ['closure'] }),
  scene('exam-analysis-preview', '/exams/:examId', 'data', 'onboarded', 'One exam with a reanalysis draft waiting and its preview open: what it replaces, keeps and adds, in flat rows.', {
    path: '/exams/e4',
    data: ['analysis-draft'],
    act: 'openAnalysisPreview',
  }),
  scene('exam-loading', '/exams/:examId', 'loading', 'onboarded', 'One exam while it loads.', { path: '/exams/e4', full: false }),
  scene('exam-error', '/exams/:examId', 'error', 'onboarded', 'One exam when it could not load.', { path: '/exams/e4', full: false }),
  scene('exam-missing', '/exams/:examId', 'data', 'onboarded', 'An address of an exam that does not exist.', {
    path: '/exams/nope',
    full: false,
  }),
  scene('exam-offline', '/exams/:examId', 'offline', 'onboarded', 'One exam after the browser went offline.', { path: '/exams/e4' }),

  // ---- Settings ----
  // S58: Study preferences is a card; Busy time and Reminders fold (Busy time open at
  // first), and the account is two rows with a chevron. The page has no loading or error of its own
  // for GET /me (OnboardingGate holds them), so the loading and error scenes show the state inside
  // the Busy time section, and in its summary ("Loading…", "Couldn’t load").
  scene('settings-data', '/settings', 'data', 'onboarded', 'The settings: the preferences, Busy time open, Reminders folded with its summary, and the account rows.'),
  scene('settings-open', '/settings', 'data', 'onboarded', 'The settings with Reminders and the export row opened.', { act: 'openSettings' }),
  scene('settings-hours-open', '/settings', 'data', 'onboarded', 'The settings with the "Hours a day" preference row opened: the Stepper inside the card.', { act: 'openHours' }),
  // S48: the last preference row, "How much you finish", opened: with a measured pace, and before one.
  scene('settings-pace-measured', '/settings', 'data', 'onboarded', 'The settings with the pace row opened: a measured pace of 70% and the evening as the best time of day.', {
    data: ['pace'],
    act: 'openPace',
  }),
  scene('settings-pace-none', '/settings', 'data', 'onboarded', 'The settings with the pace row opened before there is a measurement: no number.', { act: 'openPace' }),
  scene('settings-commitment-dialog', '/settings', 'data', 'onboarded', 'The settings with the "add a busy time" dialog open.', { act: 'addCommitment' }),
  scene('settings-loading', '/settings', 'loading', 'onboarded', 'The settings while the busy times load: the skeleton inside Busy time, and "Loading…" as its summary.', { full: false }),
  scene('settings-error', '/settings', 'error', 'onboarded', 'The settings when the busy times could not load: the error with Try again inside Busy time, which stays open, and "Couldn’t load" as its summary.'),
  scene('settings-offline', '/settings', 'offline', 'onboarded', 'The settings after the browser went offline.'),
  scene('delete-account-data', '/settings/delete-account', 'data', 'onboarded', 'The page that asks to delete the account.'),
  scene('delete-account-offline', '/settings/delete-account', 'offline', 'onboarded', 'The delete-account page after the browser went offline.'),

  // ---- The daily screens (W04, server/next.ts) ----
  next('next-data-en', 'data', 'The main screen: the next thing on its lime card, in English.'),
  next('next-data-he', 'data', 'The main screen in Hebrew, right to left: the circles and the arrow change sides.', { data: ['he'] }),
  // W04 Task 15 review: a Done kept on the device without a network is sent when the page opens, and the "sent" toast of
  // the daily frame shows in Hebrew, in the kit's font, where the region of the frame puts it.
  next('next-sent-toast-he', 'data', 'The main screen in Hebrew with the toast that says the Done kept offline was sent.', {
    data: ['he'],
    storage: { 'whatsnext.locale': 'he', 'archi.pendingDone.user-a': JSON.stringify({ v: 2, items: [{ blockId: 'n0', at: Date.parse(NOW_ISO) }] }) },
    ready: '[data-placement] [role=alertdialog]',
  }),
  next('next-long-title-he', 'data', 'A long title, a size down: it stays inside the card and above the button.', { data: ['he', 'long-title'] }),
  next('next-many-en', 'data', 'Ten blocks today: the count is written in words instead of dots.', { data: ['many'] }),
  next('next-simulation-en', 'data', 'A full practice exam as the next thing: the same lime card until W07.', { data: ['simulation'] }),
  // Final review I1: the last block of the day stays the next thing after "Not now"; the line says where it went.
  next('next-moved-en', 'data', '"Not now" on the last block of the day: the same card, and the line "Moved to 12:45." under it.', {
    data: ['last-block'],
    act: 'pressNotNow',
  }),
  next('next-missed-en', 'data', 'A missed block on its coral card: do it now, move it to 18:00, or tomorrow.', { data: ['missed'] }),
  next('next-missed-he', 'data', 'The missed card in Hebrew, right to left.', { data: ['he', 'missed'] }),
  next('next-missed-full-en', 'data', 'A missed block with no room left today: no move button, the card keeps its shape.', { data: ['missed-full'] }),
  next('next-day-done-en', 'empty', 'Nothing left today: the quiet grey card with the week, and the calendar alone under it.', { data: ['day-done'] }),
  next('next-day-done-he', 'empty', 'The day that is done, in Hebrew: Sunday is on the right.', { data: ['he', 'day-done'] }),
  next('next-loading', 'loading', 'The main screen while it loads: the top bar alone.'),
  next('next-error', 'error', 'The main screen when it could not load.'),
  next('next-offline', 'offline', 'The main screen opened with no network, from the snapshot on the device.', { prepare: 'snapshot', ready: 'h1' }),

  // The focus screen of the next block (W04 Task 10): black, the clock in lime.
  focus('focus-en', 'data', 'The focus screen: 45:00 in lime on black, the title, and Done on a lime button.'),
  focus('focus-he', 'data', 'The focus screen in Hebrew: the top row changes sides, the clock stays left to right.', { data: ['he'] }),
  focus('focus-paused-en', 'data', 'The focus screen after Pause: the button under Done reads Continue.', { act: 'pressPause' }),
  focus('focus-long-en', 'data', 'A block of 90 minutes: 1:30:00, a size down, inside the column.', { data: ['long-block'] }),
  focus('focus-loading', 'loading', 'The focus screen while it loads: the black screen alone.'),
  // Nothing to focus on could be loaded, so the screen sends back to the main screen, which says so and offers to try again.
  focus('focus-error', 'error', 'The focus screen when nothing could be loaded: back on the main screen, with its error.'),
  // The loading state has an h1 too, so the scene waits for the words of the clock. Nothing on this screen changes
  // without a network (Done is kept on the device), so it has no offline line to wait for either: the clock is the mark.
  focus('focus-offline', 'offline', 'The focus screen opened with no network, from the snapshot: the clock runs and Done is kept on the device.', {
    prepare: 'snapshot',
    ready: '[role=timer]',
    offlineReady: '[role=timer]',
  }),

  // The view after Done (W04 Task 11), on the address of the focus screen: lilac, shot once its motion is over.
  focus('done-en', 'data', 'After Done: the lime mark, "Done.", two left today, the week with today marked, the block after it and Keep going.', { act: 'pressDone' }),
  focus('done-he', 'data', 'The done view in Hebrew, right to left: Sunday is on the right.', { data: ['he'], act: 'pressDone' }),
  focus('done-last-en', 'data', 'After the last block of the day: nothing left, and one button.', { data: ['last-block'], act: 'pressDone' }),
  focus('done-reduced-en', 'data', 'The done view with reduced motion: the same last frame, at once.', { act: 'pressDone', reduced: true }),

  // The day calendar (W04 Task 12): one day on its hours, under the days of the week.
  calendar('calendar-en', 'data', 'The day calendar: today chosen in the week, a done block, busy time, the next block in lime, two planned in lilac, and the line of now.'),
  calendar('calendar-he', 'data', 'The day calendar in Hebrew, right to left: Sunday and the hours are on the right, the hours read left to right.', { data: ['he'] }),
  calendar('calendar-missed-en', 'data', 'A day with a block that ended with no mark: coral, with the return mark.', { data: ['missed'] }),
  calendar('calendar-empty-en', 'empty', 'A day with nothing on it: the days of the week, and one grey line.'),
  calendar('calendar-loading', 'loading', 'The day calendar while the week loads: the top row, the date and the days.'),
  calendar('calendar-error', 'error', 'The day calendar when the week could not load.'),
  // Opened with no network, from the snapshot of a visit to the calendar itself: the week it saved comes back.
  calendar('calendar-offline', 'offline', 'The day calendar opened with no network, from the snapshot on the device: the saved week, and a line that says so.', {
    prepare: 'snapshot',
    ready: '[data-day-view]',
  }),
  // The snapshot of a visit to the main screen: it holds no week, as on a phone that did not open the calendar this week.
  calendar('calendar-offline-unsaved', 'offline', 'The day calendar opened with no network and no saved week: the days, and one line that says so.', {
    prepare: 'snapshot',
    snapshotFrom: 'next-data-en',
    ready: 'h1',
  }),
  // Wednesday, the day after TODAY (clock.ts): today keeps its ring in the days of the week.
  calendar('calendar-other-day-en', 'data', 'The day calendar with another day chosen: Wednesday on ink, and today with a ring in ink.', {
    path: '/calendar?date=2026-11-25',
  }),
  // 20:10 in Jerusalem. Not EVENING_ISO: that is the hour of the closure states of the exam pages.
  calendar('calendar-evening-en', 'data', 'The day calendar at 20:10: the page opens on now, an hour under the top, with the next block and a block of 20 minutes.', {
    data: ['evening'],
    clock: '2026-11-24T18:10:00Z',
  }),
  calendar('calendar-evening-he', 'data', 'The day calendar at 20:10 in Hebrew, right to left: the page opens on now, as in English.', {
    data: ['evening', 'he'],
    clock: '2026-11-24T18:10:00Z',
  }),

  // The week list (W04 Task 13): ?view=list of the same route, the seven days from today.
  calendar('week-en', 'data', 'The week list: today and six more days, the next block with the lime mark, a day of rest, a long title that wraps.', { path: LIST_PATH }),
  calendar('week-he', 'data', 'The week list in Hebrew, right to left: the lines start on the right, the length is at the left end.', { path: LIST_PATH, data: ['he'] }),
  // No snapshot, as with the day calendar: the page loads, then loses the network.
  calendar('week-offline', 'offline', 'The week list after the browser went offline: the saved list, and a line that says so.', { path: LIST_PATH }),
]

export function shotUrl(scene: Scene): string {
  return `${scene.path}${scene.path.includes('?') ? '&' : '?'}${SHOT_PARAM}=${encodeURIComponent(scene.id)}`
}

// The scene whose visit leaves the device snapshot that an offline scene of this route starts from.
// The calendar starts from a visit to itself: only that saves the week it shows (and GET /next with it).
// Every other route starts from a visit to the main screen, which saves GET /next (W04 Task 15: the old
// calendar, whose visit served the rest, is gone). A scene that needs another start names it itself
// (snapshotFrom).
export function snapshotSourceId(route: string): string {
  return route === '/calendar' ? 'calendar-en' : 'next-data-en'
}

export function findScene(id: string | null): Scene | undefined {
  if (id === null) return undefined
  return SCENES.find((scene) => scene.id === id)
}
