import { useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useMe, useUserId } from '../api/me'
import { useAuth } from '../auth/AuthContext'
import { isLocale } from './locales'
import { useChangeLocale } from './LocaleSync'

// `?lang=he` or `?lang=en` on any address switches the language (before the language screen of W05
// exists), then leaves the address without it. Another value is only removed. Renders nothing.
// The switch lives in its own component, mounted only while the address has `lang`: the profile query
// it reads would otherwise make every signed-in route (/terms, /login, 404) fetch /me, which LocaleSync
// is built not to do.
export function LangParam() {
  const { search } = useLocation()
  return new URLSearchParams(search).has('lang') ? <LangSwitch /> : null
}

function LangSwitch() {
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
    if (!ready) return
    if (handled.current === search) return
    handled.current = search
    const params = new URLSearchParams(search)
    const value = params.get('lang')
    params.delete('lang')
    // Signed in with no network (the session is read only, S38) changeLocale refuses: the parameter is
    // still removed and the language stays as it was. The address is not kept until the network is
    // back, because a link that switches the language some minutes later would surprise more than help.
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
