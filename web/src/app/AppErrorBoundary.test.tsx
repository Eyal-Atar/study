import { render, screen } from '@testing-library/react'
import * as Sentry from '@sentry/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { AppErrorBoundary, RouteCrash } from './AppErrorBoundary'

// No network: only captureException is used here, and it is a mock.
vi.mock('@sentry/react', () => ({ captureException: vi.fn() }))

beforeEach(() => {
  vi.mocked(Sentry.captureException).mockClear()
})

function Boom(): never {
  throw new Error('provider exploded')
}

describe('AppErrorBoundary', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the Hebrew crash screen instead of a white page when a child throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const reload = vi.fn()
    vi.stubGlobal('location', { reload })
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    )

    expect(screen.getByRole('heading', { name: en.crash.title })).toBeInTheDocument()
    expect(screen.getByText(en.crash.body)).toBeInTheDocument()
    expect(screen.getByText('Error: provider exploded')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: en.crash.reload }))
    expect(reload).toHaveBeenCalledOnce()
  })

  it('sends the error to Sentry and still logs it to the console', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    )
    expect(Sentry.captureException).toHaveBeenCalledOnce()
    const captured = vi.mocked(Sentry.captureException).mock.calls[0]?.[0]
    expect(captured).toBeInstanceOf(Error)
    expect((captured as Error).message).toBe('provider exploded')
    expect(consoleError).toHaveBeenCalledWith('app crashed', captured, expect.any(String))
  })

  it('renders its children when nothing throws', () => {
    render(
      <AppErrorBoundary>
        <p>All good</p>
      </AppErrorBoundary>,
    )
    expect(screen.getByText('All good')).toBeInTheDocument()
  })
})

describe('RouteCrash', () => {
  it('shows the Hebrew crash screen for an error thrown inside a screen', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const router = createMemoryRouter([{ ErrorBoundary: RouteCrash, children: [{ path: '/', Component: Boom }] }])
    render(<RouterProvider router={router} />)
    expect(await screen.findByRole('heading', { name: en.crash.title })).toBeInTheDocument()
    expect(screen.getByText('Error: provider exploded')).toBeInTheDocument()
  })

  // The root route catches an error inside a screen before AppErrorBoundary sees it.
  it('sends the error to Sentry once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const router = createMemoryRouter([{ ErrorBoundary: RouteCrash, children: [{ path: '/', Component: Boom }] }])
    render(<RouterProvider router={router} />)
    await screen.findByRole('heading', { name: en.crash.title })
    expect(Sentry.captureException).toHaveBeenCalledOnce()
    expect((vi.mocked(Sentry.captureException).mock.calls[0]?.[0] as Error).message).toBe('provider exploded')
  })
})
