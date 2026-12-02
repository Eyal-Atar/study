import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { App } from './app/App'
import { AppErrorBoundary } from './app/AppErrorBoundary'
import { AppProviders } from './app/AppProviders'
import { createAppApi } from './app/createAppApi'
import { createQueryClient } from './app/queryClient'
import { routes } from './app/routes'
import { createStorage } from './auth/storage'
import { createSupabase } from './auth/supabase'
import { EnvError, readEnv, type WebEnv } from './config/env'
import { ConfigErrorScreen } from './pages/ConfigErrorScreen'
import { initSentry, trackSentryUser } from './observability/sentry'
import { initOnline } from './offline/online'
import { restoreSnapshot } from './offline/snapshot'
import { registerServiceWorker } from './pwa/register'
import './index.css'

// The environment is read once, before the first render, so Sentry is started (when its DSN is set)
// before React can fail. A broken environment starts nothing: createApp shows ConfigErrorScreen, and
// any other error is thrown inside createApp, where AppErrorBoundary catches it.
type LoadedEnv = { env: WebEnv; sentry: boolean } | { error: unknown }

function loadEnv(): LoadedEnv {
  let env: WebEnv
  try {
    env = readEnv(import.meta.env)
  } catch (error) {
    return { error }
  }
  return { env, sentry: initSentry(env) }
}

const loaded = loadEnv()

// Creates each service once, and wires them into the providers and the router.
function createApp(): ReactNode {
  if ('error' in loaded) {
    if (loaded.error instanceof EnvError) return <ConfigErrorScreen problems={loaded.error.problems} />
    throw loaded.error
  }
  const { env } = loaded
  initOnline()
  const supabase = createSupabase(env)
  if (loaded.sentry) trackSentryUser(supabase.auth)
  const api = createAppApi(env.apiUrl, supabase.auth)
  const storage = createStorage(supabase)
  const queryClient = createQueryClient()
  // Synchronous, so the first render already shows the last calendar. startSnapshot runs in AuthProvider.
  restoreSnapshot(queryClient)
  const router = createBrowserRouter(routes)
  return (
    <AppProviders auth={supabase.auth} api={api} storage={storage} queryClient={queryClient} vapidPublicKey={env.vapidPublicKey}>
      <RouterProvider router={router} />
    </AppProviders>
  )
}

const root = document.getElementById('root')
if (root === null) {
  throw new Error('index.html has no #root element')
}

// AppErrorBoundary above every provider: an error while rendering shows an English message with a
// reload button, not a white page. The boot fallback in index.html covers a failure before this runs.
createRoot(root).render(
  <StrictMode>
    <AppErrorBoundary>
      <App create={createApp} />
    </AppErrorBoundary>
  </StrictMode>,
)
registerServiceWorker()
