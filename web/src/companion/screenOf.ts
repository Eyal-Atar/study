import type { en } from '../i18n/en'

export type ScreenKey = keyof typeof en.companion.screens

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
