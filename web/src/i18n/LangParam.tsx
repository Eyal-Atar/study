import { useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useMe, useUserId } from '../api/me'
import { useAuth } from '../auth/AuthContext'
import { isLocale } from './locales'
import { useChangeLocale } from './LocaleSync'

// `?lang=he` or `?lang=en` on any address switches the language (before the language screen of W05
// exists), then leaves the address without it. Another value is only removed. Renders nothing.
export function LangParam() {
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const changeLocale = useChangeLocale()
  // Signed in, the profile is read first (the same query as OnboardingGate's, so no extra request):
  // switching before it arrives would let LocaleSync take the old profile language back. While the
  // session is still being found, nothing runs either, so the switch is not taken for a signed-out one.
  const auth = useAuth()
  const me = useMe()
  const userId = useUserId()
  const ready = auth.status !== 'loading' && (userId === null || !me.isPending)
  // The address already acted on, so a repeated effect (StrictMode) does not switch and PATCH twice.
  const handled = useRef<string | null>(null)
  useEffect(() => {
    const params = new URLSearchParams(search)
    const value = params.get('lang')
    if (value === null) {
      handled.current = null
      return
    }
    if (!ready) return
    if (handled.current === search) return
    handled.current = search
    params.delete('lang')
    if (isLocale(value)) changeLocale(value)
    const rest = params.toString()
    void navigate({ pathname, search: rest === '' ? '' : `?${rest}`, hash }, { replace: true })
  }, [pathname, search, hash, navigate, changeLocale, ready])
  return null
}

// The root route's layout (app/routes.tsx): the switch above the screens.
export function LangRoot() {
  return (
    <>
      <LangParam />
      <Outlet />
    </>
  )
}
