// The addresses of the daily screens. Temporary until W04 Task 15 moves them; this is the only file
// in daily/ that writes a path as a string.
export const NEXT_PATH = '/next'
export const FOCUS_PATH = '/next/focus'
export const CALENDAR_PATH = '/next/calendar'
// Where "add something" leads until the add screen is built (W05): the exams, in the old shell.
export const ADD_PATH = '/exams'

export function focusPath(blockId: string): string {
  return `${FOCUS_PATH}/${encodeURIComponent(blockId)}`
}

export function calendarPath({ view, date }: { view?: 'list'; date?: string } = {}): string {
  const params = new URLSearchParams()
  if (view !== undefined) params.set('view', view)
  if (date !== undefined) params.set('date', date)
  const query = params.toString()
  return query === '' ? CALENDAR_PATH : `${CALENDAR_PATH}?${query}`
}
