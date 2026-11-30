import { screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { createFakeAuth } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'

const t = en.settings.goodbye

// prefers-reduced-motion as the system answers it; every other query is false.
function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('shows the title as the h1, the sentence, and one link to the login screen', async () => {
  renderRoute('/goodbye', { auth: createFakeAuth(null) })

  expect(await screen.findByRole('heading', { level: 1, name: t.title })).toBeInTheDocument()
  expect(screen.getByRole('img', { name: en.archie.alt.joy })).toBeInTheDocument()
  expect(screen.getByText(t.body)).toBeInTheDocument()
  expect(screen.getAllByRole('link')).toHaveLength(1)
  expect(screen.getByRole('link', { name: t.login })).toHaveAttribute('href', '/login')
  // A link and not a button: nothing is sent from this screen.
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('keeps the glow of Archi inside the screen width (S58 L1): the container clips the x axis', async () => {
  renderRoute('/goodbye', { auth: createFakeAuth(null) })

  const art = (await screen.findByRole('img', { name: en.archie.alt.joy })).closest('.archie-frame')
  expect(art?.parentElement).toHaveClass('overflow-x-clip')
})

it('Archi waves as the screen comes up, and stands still for someone who asked for less motion', async () => {
  mockReducedMotion(false)
  const { unmount } = renderRoute('/goodbye', { auth: createFakeAuth(null) })
  const frame = (await screen.findByRole('img', { name: en.archie.alt.joy })).closest('.archie-frame')
  expect(frame).toHaveClass('archie-wave')
  unmount()

  mockReducedMotion(true)
  renderRoute('/goodbye', { auth: createFakeAuth(null) })
  const calm = (await screen.findByRole('img', { name: en.archie.alt.joy })).closest('.archie-frame')
  expect(calm).not.toBeNull()
  expect(calm).not.toHaveClass('archie-wave')
})
