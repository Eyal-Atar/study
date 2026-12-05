import { useMe } from '../api/me'
import { formatDay, formatTime } from '../i18n/format'
import { INTL_LOCALE, type Locale } from '../i18n/locales'

function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

// The profile's timezone from GET /me (checked, since a bad name throws in Intl), else the browser's.
export function useTimezone(): string {
  const me = useMe()
  const value = me.data?.timezone
  return typeof value === 'string' && isTimezone(value) ? value : Intl.DateTimeFormat().resolvedOptions().timeZone
}

// 'HH:MM', 24-hour, in `tz`.
export function timeOf(iso: string, locale: Locale, tz: string): string {
  return formatTime(new Date(iso), locale, tz)
}

// A calendar date 'YYYY-MM-DD' as a Date at noon UTC, so no timezone moves its day.
function noon(date: string): Date {
  return new Date(`${date}T12:00:00Z`)
}

// "Sun, 6 December": the weekday and day of a calendar date.
export function dayOf(date: string, locale: Locale): string {
  return formatDay(noon(date), locale, 'UTC')
}

// "Mon 16": the short weekday and the number of a calendar date, for the title of a day in the week list.
export function dayShort(date: string, locale: Locale): string {
  // Two parts, not one Intl pattern: Hebrew would put a "he" prefix with a hyphen before the number.
  const weekday = new Intl.DateTimeFormat(INTL_LOCALE[locale], { weekday: 'short', timeZone: 'UTC' }).format(noon(date))
  return `${weekday} ${String(Number(date.slice(8)))}`
}

export function weekdayNarrow(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { weekday: 'narrow', timeZone: 'UTC' }).format(noon(date))
}

export function weekdayLong(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { weekday: 'long', timeZone: 'UTC' }).format(noon(date))
}

// Today's calendar date 'YYYY-MM-DD' in `tz`.
export function todayIn(tz: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
