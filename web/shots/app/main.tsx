import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { App } from '../../src/app/App'
import { AppErrorBoundary } from '../../src/app/AppErrorBoundary'
import { ConfigErrorScreen } from '../../src/pages/ConfigErrorScreen'
import { AppProviders } from '../../src/app/AppProviders'
import { createQueryClient } from '../../src/app/queryClient'
import { routes } from '../../src/app/routes'
import { initOnline } from '../../src/offline/online'
import { restoreSnapshot } from '../../src/offline/snapshot'
import { SCENES, SHOT_PARAM, findScene, type Scene } from '../scenes.ts'
import { createShotServices } from './services.ts'
import './shots.css'

// A made-up VAPID public key (65 bytes, base64url) for the scenes with 'push': reminders count as set up on this
// site, so the reminders offer can show. Nothing is ever subscribed with it in a shot.
const SHOT_VAPID_KEY = 'BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A'

// The browser entry of the screenshot machine: src/main.tsx's wiring, in the same order, with the scene's
// fake services, and without readEnv and the service worker. The scene comes from ?__shot=<id>.
function createApp(scene: Scene): () => ReactNode {
  return () => {
    // The screen src/main.tsx returns when readEnv finds the build's addresses wrong (it comes before initOnline).
    if (scene.data?.includes('config-error') === true) {
      return <ConfigErrorScreen problems={['VITE_SUPABASE_URL is missing', 'VITE_API_URL must be an absolute URL (got "api")']} />
    }
    initOnline()
    const { auth, api, storage } = createShotServices(scene)
    const queryClient = createQueryClient()
    restoreSnapshot(queryClient)
    const router = createBrowserRouter(routes)
    return (
      <AppProviders auth={auth} api={api} storage={storage} queryClient={queryClient} vapidPublicKey={scene.data?.includes('push') === true ? SHOT_VAPID_KEY : null}>
        <RouterProvider router={router} />
      </AppProviders>
    )
  }
}

const root = document.getElementById('root')
if (root === null) throw new Error('index.html has no #root element')

const id = new URLSearchParams(window.location.search).get(SHOT_PARAM)
const scene = findScene(id)
if (scene === undefined) {
  // A message for the developer only, never shown in a shot.
  const message = `unknown scene "${id ?? ''}"; known: ${SCENES.map((s) => s.id).join(', ')}`
  console.error(message)
  createRoot(root).render(<pre>{message}</pre>)
} else {
  createRoot(root).render(
    <StrictMode>
      <AppErrorBoundary>
        <App create={createApp(scene)} />
      </AppErrorBoundary>
    </StrictMode>,
  )
}
