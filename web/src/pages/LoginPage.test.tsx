import { screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { expectNoAxeViolations } from '../test/axe'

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

describe('LoginPage', () => {
  it('starts Google sign-in, with the account chooser and a redirect to the callback route', async () => {
    const user = userEvent.setup()
    const auth = createFakeAuth(null)
    renderRoute('/login', { auth })

    await user.click(await screen.findByRole('button', { name: en.login.google }))
    expect(auth.signInWithOAuth).toHaveBeenCalledExactlyOnceWith({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: { prompt: 'select_account' },
      },
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows an error when sign-in cannot start', async () => {
    const user = userEvent.setup()
    const auth = createFakeAuth(null)
    auth.signInWithOAuth.mockResolvedValueOnce({ error: new Error('x') })
    renderRoute('/login', { auth })

    await user.click(await screen.findByRole('button', { name: en.login.google }))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.login.failed)
  })

  // The first impression: the name as the only h1, one sentence, and one button.
  it('shows the name as the h1, the tagline, and a single button', async () => {
    renderRoute('/login', { auth: createFakeAuth(null) })

    expect(await screen.findByRole('heading', { level: 1, name: en.appName })).toBeInTheDocument()
    expect(screen.getAllByRole('heading')).toHaveLength(1)
    expect(screen.getByText(en.tagline)).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('main')).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('shows Archi, and the agreement line with the two documents as links', async () => {
    renderRoute('/login', { auth: createFakeAuth(null) })

    expect(await screen.findByRole('img', { name: en.archie.alt.joy })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.entry.login.terms })).toHaveAttribute('href', '/terms')
    expect(screen.getByRole('link', { name: en.entry.login.privacy })).toHaveAttribute('href', '/privacy')
    const line = screen.getByRole('link', { name: en.entry.login.terms }).parentElement
    expect(line).toHaveTextContent(`${en.entry.login.agreeBefore}${en.entry.login.terms}${en.entry.login.agreeAnd}${en.entry.login.privacy}${en.entry.login.agreeAfter}`)
  })

  // Prototype s1: on a phone the text is start-aligned, the button sits at the bottom, in reach of the thumb.
  it('is start-aligned, with the tagline in ink, the button group at the bottom on a phone and the terms centred', async () => {
    renderRoute('/login', { auth: createFakeAuth(null) })

    const heading = await screen.findByRole('heading', { level: 1, name: en.appName })
    const column = heading.parentElement?.parentElement
    expect(column).not.toHaveClass('text-center')
    expect(column).toHaveClass('flex-1')
    expect(screen.getByText(en.tagline)).toHaveClass('text-title', 'font-medium', 'text-ink')
    expect(screen.getByText(en.tagline)).not.toHaveClass('text-ink-muted')
    const group = screen.getByRole('button', { name: en.login.google }).parentElement
    expect(group).toHaveClass('mt-auto', 'lg:mt-0')
    const terms = screen.getByRole('link', { name: en.entry.login.terms }).parentElement
    expect(terms).toHaveClass('text-center', 'lg:text-start')
  })

  it('keeps the glow of Archi inside the screen width (S58 L1): the container clips the x axis', async () => {
    renderRoute('/login', { auth: createFakeAuth(null) })

    const art = (await screen.findByRole('img', { name: en.archie.alt.joy })).closest('.archie-frame')
    expect(art?.parentElement).toHaveClass('overflow-x-clip')
  })

  it('is pending while the request is on its way, sends it once, and comes back when it fails', async () => {
    const user = userEvent.setup()
    const auth = createFakeAuth(null)
    let fail: (error: Error) => void = () => {}
    auth.signInWithOAuth.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject
      }),
    )
    renderRoute('/login', { auth })

    const button = await screen.findByRole('button', { name: en.login.google })
    await user.click(button)
    // React Aria: a pending button keeps its name and its focus, and ignores presses.
    expect(button).toHaveAttribute('data-pending', 'true')
    await user.click(button)
    expect(auth.signInWithOAuth).toHaveBeenCalledOnce()

    fail(new Error('x'))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.login.failed)
    expect(button).not.toHaveAttribute('data-pending')

    await user.click(button)
    expect(auth.signInWithOAuth).toHaveBeenCalledTimes(2)
  })

  it('sends a signed-in user home', async () => {
    const { router } = renderRoute('/login', { auth: createFakeAuth(fakeSession()) })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/')
    })
  })

  it('Archi waves as the screen comes up, and stands still for someone who asked for less motion', async () => {
    mockReducedMotion(false)
    const { unmount } = renderRoute('/login', { auth: createFakeAuth(null) })
    const frame = (await screen.findByRole('img', { name: en.archie.alt.joy })).closest('.archie-frame')
    expect(frame).toHaveClass('archie-wave')
    unmount()

    mockReducedMotion(true)
    renderRoute('/login', { auth: createFakeAuth(null) })
    const calm = (await screen.findByRole('img', { name: en.archie.alt.joy })).closest('.archie-frame')
    expect(calm).not.toBeNull()
    expect(calm).not.toHaveClass('archie-wave')
  })
})
