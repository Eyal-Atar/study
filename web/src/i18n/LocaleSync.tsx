import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useApi } from '../api/ApiContext'
import { meKey, toMe, useUserId, type Me, type MePatchResponse } from '../api/me'
import { useReadOnly } from '../offline/useReadOnly'
import type { Locale } from './locales'
import { useAppLocale } from './LocaleProvider'

// The profile's locale as the `me` cache entry holds it, read passively: no query is created and
// nothing is fetched (OnboardingGate and TimezoneSync already load /me on every signed-in route), so
// old screens and their tests see no extra GET /me. It follows the entry when /me arrives, is
// refetched, or is written by a PATCH. undefined while there is no user or no entry.
function useProfileLocale(userId: string | null): Locale | null | undefined {
  const queryClient = useQueryClient()
  const cache = queryClient.getQueryCache()
  const subscribe = useCallback((onChange: () => void) => cache.subscribe(onChange), [cache])
  return useSyncExternalStore(subscribe, () =>
    userId === null ? undefined : queryClient.getQueryData<Me>(meKey(userId))?.locale,
  )
}

// Lines the app's language up with the profile (W03). Renders nothing. Two sources: the device
// (LocaleProvider, the only one before sign-in) and app.profiles.locale through GET /me.
// - A profile with a language wins: the app adopts it and keeps it on the device, with no PATCH.
// - A profile with null and a choice on the device is a first sign-in: one PATCH /me {locale} per
//   user while the app is open. Read only it waits, noting nothing, so the PATCH goes out once the
//   network is back; a failed one is not sent again until a reload.
// - A profile with null and no choice, or with no locale at all (an older server, or a device snapshot
//   from before W03), changes nothing.
export function LocaleSync() {
  const userId = useUserId()
  const readOnly = useReadOnly()
  const api = useApi()
  const queryClient = useQueryClient()
  const { locale, choice, setLocale } = useAppLocale()
  const sent = useRef(new Set<string>())
  const profileLocale = useProfileLocale(userId)
  useEffect(() => {
    if (userId === null || profileLocale === undefined) return
    if (profileLocale !== null) {
      if (profileLocale !== locale) setLocale(profileLocale)
      return
    }
    if (choice === null || readOnly || sent.current.has(userId)) return
    sent.current.add(userId)
    api.patch<MePatchResponse>('/me', { locale: choice }).then(
      (answer) => {
        queryClient.setQueryData<Me>(meKey(userId), toMe(answer))
      },
      () => undefined,
    )
  }, [userId, profileLocale, locale, choice, readOnly, setLocale, api, queryClient])

  return null
}

// The language switch a screen calls (the language screen is W05). True when the language changed.
// Signed in, the profile is updated optimistically and PATCH /me {locale} sent. If it fails, the cache
// goes back to the profile's value: with a profile that had no language (null), the chosen language stays
// and LocaleSync retries the PATCH; with a profile that had one, the profile wins and brings the previous
// language back. Signed in but read only, nothing changes and it says false.
// eslint-disable-next-line react-refresh/only-export-components
export function useChangeLocale(): (next: Locale) => boolean {
  const userId = useUserId()
  const readOnly = useReadOnly()
  const api = useApi()
  const queryClient = useQueryClient()
  const { setLocale } = useAppLocale()

  return useCallback(
    (next: Locale) => {
      if (userId === null) {
        setLocale(next)
        return true
      }
      if (readOnly) return false
      const key = meKey(userId)
      const previous = queryClient.getQueryData<Me>(key)
      // The cache first, in the same tick as the language: LocaleSync never sees the new language
      // next to the old profile, which it would take back.
      if (previous !== undefined) queryClient.setQueryData<Me>(key, { ...previous, locale: next })
      setLocale(next)
      api.patch<MePatchResponse>('/me', { locale: next }).then(
        (answer) => {
          queryClient.setQueryData<Me>(key, toMe(answer))
        },
        () => {
          if (previous !== undefined) queryClient.setQueryData<Me>(key, previous)
        },
      )
      return true
    },
    [userId, readOnly, api, queryClient, setLocale],
  )
}
