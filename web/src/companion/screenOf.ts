import type { en } from '../i18n/en'

// calendarOffline is not a screen: it is what the sheet says about either calendar read only.
export type ScreenKey = Exclude<keyof typeof en.companion.screens, 'calendarOffline'>

// The screens inside the shell where Archi has no anchor. Deleting the account: a smiling figure
// beside that form is joy in the wrong place (archi-voice.md, principle 4). A literal, as the
// paths below: app/routes.tsx imports the shell, which renders the companion.
const NO_ANCHOR = ['/settings/delete-account']

export function hasAnchor(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname
  return !NO_ANCHOR.includes(path)
}

// Which screen Archi's sheet explains, from the path. Screens without an explanation are null.
export function screenOf(pathname: string, desktop: boolean): ScreenKey | null {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname
  if (path === '/calendar') return desktop ? 'calendarDesktop' : 'calendarPhone'
  if (path === '/exams') return 'exams'
  if (/^\/exams\/[^/]+$/.test(path)) return 'exam'
  if (path === '/progress') return 'progress'
  if (path === '/settings') return 'settings'
  return null
}
