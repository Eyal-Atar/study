import { act, render, screen, waitFor } from '@testing-library/react'
import { StrictMode, useEffect, useRef, useState } from 'react'
import { createMemoryRouter, Outlet } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { describe, expect, it, vi } from 'vitest'
import { RouteFocusScope } from './RouteFocusScope'
import { useRouteFocus } from './useRouteFocus'

// W04 Task 15 review: the two frames are siblings, each with its own useRouteFocus; the memory above
// them is what lets a move from one to the other take the focus to the new title.

function Frame({ name }: { name: string }) {
  const content = useRef<HTMLDivElement>(null)
  useRouteFocus(content)
  return (
    <div ref={content} tabIndex={-1} data-frame={name}>
      <Outlet />
    </div>
  )
}

// A screen that shows its loading title until the test calls `load`, like the main screen before GET /next.
const loader: { load?: () => void } = {}
function load() {
  loader.load?.()
}
function Loading() {
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    loader.load = () => {
      setLoaded(true)
    }
  }, [])
  return loaded ? (
    <section>
      <h1>Loaded</h1>
      <button type="button">Inside</button>
    </section>
  ) : (
    <h1 data-route-focus="loading">Loading</h1>
  )
}

// A screen that is already loaded (a cache hit) and later swaps its card, with a new h1.
const swapper: { swap?: () => void } = {}
function Cached() {
  const [second, setSecond] = useState(false)
  useEffect(() => {
    swapper.swap = () => {
      setSecond(true)
    }
  }, [])
  return second ? <h1 key="second">Second card</h1> : <h1 key="first">First card</h1>
}

function open(path: string, scoped = true) {
  const frames = [
    { Component: () => <Frame name="a" />, children: [{ path: '/a', element: <h1>A</h1> }, { path: '/slow', Component: Loading }, { path: '/cached', Component: Cached }] },
    { Component: () => <Frame name="b" />, children: [{ path: '/b', element: <h1>B</h1> }] },
  ]
  const router = createMemoryRouter(scoped ? [{ Component: RouteFocusScope, children: frames }] : frames, { initialEntries: [path] })
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  )
  return router
}

describe('useRouteFocus across two sibling frames', () => {
  it('a first load moves nothing', async () => {
    open('/a')
    expect(await screen.findByRole('heading', { name: 'A' })).not.toHaveFocus()
    expect(document.body).toHaveFocus()
  })

  it('a move to the other frame takes the focus to its title, and back again', async () => {
    const router = open('/a')
    await screen.findByRole('heading', { name: 'A' })

    await act(() => router.navigate('/b'))
    expect(screen.getByRole('heading', { name: 'B' })).toHaveFocus()
    await act(() => router.navigate('/a'))
    expect(screen.getByRole('heading', { name: 'A' })).toHaveFocus()
  })

  it('without the scope, a frame rendered alone takes the destination for a first render (why the scope is needed)', async () => {
    const router = open('/a', false)
    await screen.findByRole('heading', { name: 'A' })

    await act(() => router.navigate('/b'))
    expect(screen.getByRole('heading', { name: 'B' })).not.toHaveFocus()
  })
})

describe('useRouteFocus and a screen that is still loading', () => {
  it('the focus goes from the loading title to the loaded one, once', async () => {
    const router = open('/b')
    await screen.findByRole('heading', { name: 'B' })

    await act(() => router.navigate('/slow'))
    expect(screen.getByRole('heading', { name: 'Loading' })).toHaveFocus()
    act(() => {
      load()
    })
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Loaded' })).toHaveFocus()
    })
  })

  it('a focus the user moved on in the meantime stays where they put it', async () => {
    const router = open('/b')
    await screen.findByRole('heading', { name: 'B' })
    await act(() => router.navigate('/slow'))
    expect(screen.getByRole('heading', { name: 'Loading' })).toHaveFocus()

    const elsewhere = document.body.appendChild(document.createElement('button'))
    elsewhere.focus()
    act(() => {
      load()
    })
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(elsewhere).toHaveFocus()
    elsewhere.remove()
  })

  it('a loaded title is not followed: a refresh that swaps the card does not move the focus', async () => {
    const router = open('/b')
    await screen.findByRole('heading', { name: 'B' })
    await act(() => router.navigate('/cached'))
    expect(screen.getByRole('heading', { name: 'First card' })).toHaveFocus()

    // As on a phone, where a tap on text takes no focus: it is on <body>.
    ;(document.activeElement as HTMLElement).blur()
    expect(document.body).toHaveFocus()
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    act(() => {
      swapper.swap?.()
    })
    await screen.findByRole('heading', { name: 'Second card' })
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(document.body).toHaveFocus()
    expect(focus).not.toHaveBeenCalled()
    expect(scroll).not.toHaveBeenCalled()
    focus.mockRestore()
    scroll.mockRestore()
  })
})
