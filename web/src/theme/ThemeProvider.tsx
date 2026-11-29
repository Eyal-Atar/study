import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { prefersReducedMotion } from '../ui/reducedMotion'
import {
  DARK_QUERY,
  THEME_COLOR,
  THEME_STORAGE_KEY,
  deviceStorage,
  readChoice,
  resolveTheme,
  writeChoice,
  type Theme,
  type ThemeChoice,
} from './theme'

// Dusk mode (S43) while the app is open. The <head> script (themeBoot.ts) has already put the right
// data-theme on <html> before the first paint; this keeps it right afterwards: when the device
// changes its dark mode under Auto, when the student picks another choice, and when another tab does.

// How long <html> carries data-theme-switching, so the colours fade. Equal to --duration-theme in
// index.css.
export const THEME_SWITCH_MS = 400

// The device's dark-mode query, or null where there is no matchMedia.
type DarkMedia = Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>
function deviceMedia(): DarkMedia | null {
  try {
    return window.matchMedia(DARK_QUERY)
  } catch {
    return null
  }
}

export interface ThemeState {
  choice: ThemeChoice
  theme: Theme
  setChoice: (choice: ThemeChoice) => void
}

const ThemeContext = createContext<ThemeState | null>(null)

export function ThemeProvider({
  children,
  media: mediaProp,
  storage: storageProp,
}: {
  children: ReactNode
  media?: DarkMedia | null
  storage?: Storage | null
}) {
  // Read once: undefined means the device's own storage, null means none.
  const [storage] = useState(() => (storageProp === undefined ? deviceStorage() : storageProp))
  // Read once: undefined means the device's own query, null means none.
  const [media] = useState(() => (mediaProp === undefined ? deviceMedia() : mediaProp))

  const [choice, setChoiceState] = useState<ThemeChoice>(() => readChoice(storage))
  const [theme, setTheme] = useState<Theme>(() => resolveTheme(choice, media?.matches ?? false))

  const apply = useCallback(
    (next: ThemeChoice) => {
      setChoiceState(next)
      setTheme(resolveTheme(next, media?.matches ?? false))
    },
    [media],
  )

  const setChoice = useCallback(
    (next: ThemeChoice) => {
      // A choice that cannot be kept (private browsing) still applies to this visit.
      writeChoice(storage, next)
      apply(next)
    },
    [storage, apply],
  )

  // Another tab changed the choice, or cleared the storage (key null), which brings back Auto.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === THEME_STORAGE_KEY) apply(readChoice(storage))
    }
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
    }
  }, [storage, apply])

  // The device, only under Auto: its dark mode changing works the theme out again. A sleeping
  // computer or a hidden tab may have missed the change, so coming back (visible, focus) reads it
  // again too.
  useEffect(() => {
    if (choice !== 'auto') return
    const sync = () => {
      setTheme(resolveTheme('auto', media?.matches ?? false))
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync()
    }
    sync()
    media?.addEventListener('change', sync)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', sync)
    return () => {
      media?.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', sync)
    }
  }, [choice, media])

  // Put the theme on the document. The first time (the boot script's theme) without a fade; after
  // that a change fades for THEME_SWITCH_MS, unless the student asked for reduced motion.
  const appliedRef = useRef<Theme | null>(null)
  const fadeRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useLayoutEffect(() => {
    const root = document.documentElement
    const previous = appliedRef.current
    appliedRef.current = theme
    root.dataset.theme = theme
    document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
    if (previous === null || previous === theme || prefersReducedMotion()) return
    clearTimeout(fadeRef.current)
    root.setAttribute('data-theme-switching', '')
    fadeRef.current = setTimeout(() => {
      fadeRef.current = undefined
      root.removeAttribute('data-theme-switching')
    }, THEME_SWITCH_MS)
  }, [theme])

  // On unmount the fade stops; data-theme stays, so the page is never left without a theme.
  useEffect(
    () => () => {
      clearTimeout(fadeRef.current)
      fadeRef.current = undefined
      document.documentElement.removeAttribute('data-theme-switching')
    },
    [],
  )

  const value = useMemo<ThemeState>(() => ({ choice, theme, setChoice }), [choice, theme, setChoice])
  return <ThemeContext value={value}>{children}</ThemeContext>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeState {
  const state = useContext(ThemeContext)
  if (state === null) throw new Error('useTheme must be used inside ThemeProvider')
  return state
}
