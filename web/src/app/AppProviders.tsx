import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { I18nProvider } from 'react-aria-components'
import { ApiContext } from '../api/ApiContext'
import type { ApiClient } from '../api/client'
import { AuthProvider } from '../auth/AuthProvider'
import { LocaleProvider, useAppLocale, useLegacyLock } from '../i18n/LocaleProvider'
import { LocaleSync } from '../i18n/LocaleSync'
import { DEFAULT_LOCALE, INTL_LOCALE } from '../i18n/locales'
import { StorageContext, type StorageClient } from '../auth/storage'
import type { AuthClient } from '../auth/supabase'
import { PushProvider } from '../notifications/PushProvider'
import { ThemeProvider } from '../theme/ThemeProvider'
import { ToastProvider } from '../ui/toast'

// React Aria's dates, times and direction follow the app's language.
function AriaLocale({ children }: { children: ReactNode }) {
  const { locale } = useAppLocale()
  // An old screen (LegacyEnglish) is English and LTR whatever the app's language is.
  const { locked } = useLegacyLock()
  return <I18nProvider locale={INTL_LOCALE[locked ? DEFAULT_LOCALE : locale]}>{children}</I18nProvider>
}

// The services are created once by the caller (main.tsx, or a test) and passed in.
// AuthProvider sits inside QueryClientProvider, because it clears the cache when the user changes.
// LocaleProvider wraps everything else (W03), so <html lang dir> and the words are right before sign-in;
// LocaleSync sits where auth, the API and the query client all are, to line it up with the profile.
// vapidPublicKey: from the environment (null when reminders are not set up); tests may leave it out.
export function AppProviders({
  auth,
  api,
  storage,
  queryClient,
  vapidPublicKey = null,
  children,
}: {
  auth: AuthClient
  api: ApiClient
  storage: StorageClient
  queryClient: QueryClient
  vapidPublicKey?: string | null
  children: ReactNode
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <AriaLocale>
          {/* Outside everything else, so sign-in, onboarding and the screenshot harness follow the theme too.
              Under Auto it keeps one timer armed to the next 06:00 or 19:00: a test with fake timers
              inside AppProviders should advance time, not vi.runAllTimers(), which would loop. */}
          <ThemeProvider>
            <ApiContext value={api}>
              <StorageContext value={storage}>
                <AuthProvider auth={auth}>
                  <ToastProvider>
                    <PushProvider vapidPublicKey={vapidPublicKey}>
                      <LocaleSync />
                      {children}
                    </PushProvider>
                  </ToastProvider>
                </AuthProvider>
              </StorageContext>
            </ApiContext>
          </ThemeProvider>
        </AriaLocale>
      </LocaleProvider>
    </QueryClientProvider>
  )
}
