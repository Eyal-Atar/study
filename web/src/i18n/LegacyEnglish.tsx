import { useLayoutEffect, type ReactNode } from 'react'
import { useLegacyLock } from './LocaleProvider'

// An old screen that stays until W05 and has no Hebrew (W04). While it is mounted <html> is English and
// LTR, and React Aria gets en-IL; the app's language, its choice and useT() are untouched, so LocaleSync
// sends nothing and the new screens, when they come back, are in the user's language.
// `active` false makes it a plain wrapper (the old replan dialog, which locks only while it is open).
export function LegacyEnglish({ children, active = true }: { children?: ReactNode; active?: boolean }) {
  const { enter } = useLegacyLock()
  useLayoutEffect(() => (active ? enter() : undefined), [active, enter])
  return <>{children}</>
}
