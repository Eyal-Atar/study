import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { dictionaryOf, type Dictionary } from './dict'
import { DEFAULT_LOCALE, DIRECTION, readDeviceLocale, writeDeviceLocale, type Direction, type Locale } from './locales'

// The language of the app while it is open (W03). It starts from the device, read synchronously, so a
// Hebrew device never sees an English first paint; LocaleSync then lines it up with the profile.
// Three things follow it: lang and dir on <html> (which mirrors the layout), the dictionary of useT(),
// and the locale React Aria gets (AppProviders).

export interface AppLocaleState {
  locale: Locale
  dir: Direction
  // The language picked on this device, or null while none was (then locale is the default).
  // LocaleSync reads it for the first sign-in, when the profile has no language yet.
  choice: Locale | null
  // Switches the language and keeps it on the device. False when the device could not keep it
  // (private browsing, no storage): the switch still applies to this visit.
  setLocale: (next: Locale) => boolean
}

// Outside the provider: English, and nothing to switch, so a test of one component needs no wrapper.
const OUTSIDE: AppLocaleState = {
  locale: DEFAULT_LOCALE,
  dir: DIRECTION[DEFAULT_LOCALE],
  choice: null,
  setLocale: () => false,
}

const LocaleContext = createContext<AppLocaleState>(OUTSIDE)

function deviceStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function LocaleProvider({ children, storage: storageProp }: { children: ReactNode; storage?: Storage | null }) {
  // Read once: undefined means the device's own storage, null means none.
  const [storage] = useState(() => (storageProp === undefined ? deviceStorage() : storageProp))
  const [choice, setChoice] = useState<Locale | null>(() => readDeviceLocale(storage))
  const locale = choice ?? DEFAULT_LOCALE
  const dir = DIRECTION[locale]

  const setLocale = useCallback(
    (next: Locale) => {
      const kept = writeDeviceLocale(storage, next)
      setChoice(next)
      return kept
    },
    [storage],
  )

  // Before paint, so the first frame already has the right direction.
  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = locale
    root.dir = dir
  }, [locale, dir])

  const value = useMemo(() => ({ locale, dir, choice, setLocale }), [locale, dir, choice, setLocale])
  return <LocaleContext value={value}>{children}</LocaleContext>
}

// Not useLocale: that is React Aria's hook, and both are used side by side.
// eslint-disable-next-line react-refresh/only-export-components
export function useAppLocale(): AppLocaleState {
  return useContext(LocaleContext)
}

// The words of the current language.
// eslint-disable-next-line react-refresh/only-export-components
export function useT(): Dictionary {
  return dictionaryOf(useContext(LocaleContext).locale)
}
