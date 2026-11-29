import { act, cleanup, render } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { THEME_STORAGE_KEY, type ThemeChoice } from './theme'
import { THEME_SWITCH_MS, ThemeProvider, useTheme, type ThemeState } from './ThemeProvider'

// A fake dark-mode query: matches can be changed, and change listeners are called by hand.
function fakeMedia(initial: boolean) {
  const listeners = new Set<EventListener>()
  const media = {
    matches: initial,
    addEventListener: (_type: string, fn: EventListener) => {
      listeners.add(fn)
    },
    removeEventListener: (_type: string, fn: EventListener) => {
      listeners.delete(fn)
    },
  }
  const set = (matches: boolean, notify = true) => {
    media.matches = matches
    if (notify) for (const fn of [...listeners]) fn(new Event('change'))
  }
  return { media, set, count: () => listeners.size }
}

// A device storage behind getItem / setItem, as the provider uses it.
function memoryStorage(initial?: ThemeChoice, { throwOnWrite = false } = {}) {
  const map = new Map<string, string>()
  if (initial !== undefined) map.set(THEME_STORAGE_KEY, initial)
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (throwOnWrite) throw new Error('QuotaExceededError')
      map.set(key, value)
    },
    removeItem: (key: string) => map.delete(key),
    clear: () => {
      map.clear()
    },
    key: () => null,
    get length() {
      return map.size
    },
  } as unknown as Storage
  return { storage, map }
}

function setup(storage: Storage | null, media: ReturnType<typeof fakeMedia>['media'] | null = null) {
  const holder: { state?: ThemeState } = {}
  function Grab() {
    holder.state = useTheme()
    return null
  }
  const result = render(
    <StrictMode>
      <ThemeProvider storage={storage} media={media}>
        <Grab />
      </ThemeProvider>
    </StrictMode>,
  )
  const state = () => {
    if (holder.state === undefined) throw new Error('no theme state')
    return holder.state
  }
  return { ...result, state }
}

const html = () => document.documentElement
const meta = () => document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
const switching = () => html().hasAttribute('data-theme-switching')

let visibility: DocumentVisibilityState = 'visible'

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' && reduce,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  const tag = document.createElement('meta')
  tag.name = 'theme-color'
  // A neutral start, so a test that reads the bar's colour proves the provider set it.
  tag.content = '#000000'
  document.head.append(tag)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  meta()?.remove()
  html().removeAttribute('data-theme')
  html().removeAttribute('data-theme-switching')
})

describe('ThemeProvider', () => {
  it('with nothing stored the choice is auto, and a light device gives day', () => {
    const { media } = fakeMedia(false)
    const { state } = setup(memoryStorage().storage, media)
    expect(state().choice).toBe('auto')
    expect(state().theme).toBe('day')
    expect(html().dataset.theme).toBe('day')
    expect(meta()?.content).toBe('#4f7a3a')
  })

  it('auto on a dark device is dusk, and so is the browser bar, with no switching on load', () => {
    const { media } = fakeMedia(true)
    const { state } = setup(memoryStorage('auto').storage, media)
    expect(state().theme).toBe('dusk')
    expect(html().dataset.theme).toBe('dusk')
    expect(meta()?.content).toBe('#1b1612')
    expect(switching()).toBe(false)
  })

  it('without a meta theme-color it still sets data-theme', () => {
    meta()?.remove()
    const { media } = fakeMedia(true)
    setup(memoryStorage().storage, media)
    expect(html().dataset.theme).toBe('dusk')
  })

  it('media null (no matchMedia) is day', () => {
    const { state } = setup(memoryStorage().storage, null)
    expect(state().theme).toBe('day')
  })

  it('undefined media reads window.matchMedia for the dark query', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-color-scheme: dark)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    const holder: { state?: ThemeState } = {}
    function Grab() {
      holder.state = useTheme()
      return null
    }
    render(
      <ThemeProvider storage={null}>
        <Grab />
      </ThemeProvider>,
    )
    expect(holder.state?.theme).toBe('dusk')
  })

  it('a change of the device to light turns auto to day, with a 400ms fade', () => {
    const fake = fakeMedia(true)
    const { state } = setup(memoryStorage().storage, fake.media)
    expect(state().theme).toBe('dusk')
    expect(switching()).toBe(false)

    act(() => {
      fake.set(false)
    })
    expect(state().theme).toBe('day')
    expect(html().dataset.theme).toBe('day')
    expect(meta()?.content).toBe('#4f7a3a')
    expect(switching()).toBe(true)

    act(() => {
      vi.advanceTimersByTime(THEME_SWITCH_MS - 1)
    })
    expect(switching()).toBe(true)
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(switching()).toBe(false)

    act(() => {
      fake.set(true)
    })
    expect(html().dataset.theme).toBe('dusk')
  })

  it('with reduced motion the same change never sets data-theme-switching', () => {
    stubReducedMotion(true)
    const fake = fakeMedia(true)
    const observed: boolean[] = []
    const observer = new MutationObserver(() => {
      observed.push(switching())
    })
    observer.observe(html(), { attributes: true })
    setup(memoryStorage().storage, fake.media)
    act(() => {
      fake.set(false)
    })
    expect(html().dataset.theme).toBe('day')
    expect(switching()).toBe(false)
    act(() => {
      vi.advanceTimersByTime(THEME_SWITCH_MS)
    })
    observer.disconnect()
    expect(observed).not.toContain(true)
  })

  it('without reduced motion the stubbed media query lets the fade run', () => {
    stubReducedMotion(false)
    const { state } = setup(memoryStorage().storage, fakeMedia(false).media)
    act(() => {
      state().setChoice('dusk')
    })
    expect(switching()).toBe(true)
  })

  it('a second switch during the fade restarts its 400ms', () => {
    const { state } = setup(memoryStorage().storage, fakeMedia(false).media)
    act(() => {
      state().setChoice('dusk')
    })
    act(() => {
      vi.advanceTimersByTime(300)
    })
    act(() => {
      state().setChoice('day')
    })
    expect(html().dataset.theme).toBe('day')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(switching()).toBe(true)
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(switching()).toBe(false)
  })

  it('setChoice stores the choice and applies it at once; auto goes back to the device', () => {
    const { storage, map } = memoryStorage()
    const { state } = setup(storage, fakeMedia(false).media)
    act(() => {
      state().setChoice('dusk')
    })
    expect(state().choice).toBe('dusk')
    expect(state().theme).toBe('dusk')
    expect(html().dataset.theme).toBe('dusk')
    expect(map.get(THEME_STORAGE_KEY)).toBe('dusk')

    act(() => {
      state().setChoice('auto')
    })
    expect(state().choice).toBe('auto')
    expect(state().theme).toBe('day')
    expect(map.get(THEME_STORAGE_KEY)).toBe('auto')
  })

  it('choosing day on a light device, when it is already day, does not fade', () => {
    const { state } = setup(memoryStorage().storage, fakeMedia(false).media)
    act(() => {
      state().setChoice('day')
    })
    expect(state().choice).toBe('day')
    expect(html().dataset.theme).toBe('day')
    expect(switching()).toBe(false)
  })

  it('a fixed dusk does not answer the device: no listener, no timer', () => {
    const fake = fakeMedia(false)
    setup(memoryStorage('dusk').storage, fake.media)
    expect(fake.count()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    act(() => {
      fake.set(true)
      fake.set(false)
    })
    expect(html().dataset.theme).toBe('dusk')
  })

  it('a fixed day does not answer the device either', () => {
    const fake = fakeMedia(true)
    setup(memoryStorage('day').storage, fake.media)
    act(() => {
      fake.set(false)
      fake.set(true)
    })
    expect(html().dataset.theme).toBe('day')
  })

  it('choosing auto after day listens to the device again', () => {
    const fake = fakeMedia(false)
    const { state } = setup(memoryStorage('day').storage, fake.media)
    act(() => {
      state().setChoice('auto')
    })
    expect(fake.count()).toBe(1)
    act(() => {
      fake.set(true)
    })
    expect(html().dataset.theme).toBe('dusk')
  })

  it('a choice made in another tab applies here; another key changes nothing', () => {
    const { storage, map } = memoryStorage()
    const { state } = setup(storage, fakeMedia(false).media)

    map.set('archi.lastInterrupt', 'x')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'archi.lastInterrupt', newValue: 'x' }))
    })
    expect(html().dataset.theme).toBe('day')

    map.set(THEME_STORAGE_KEY, 'dusk')
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dusk' }))
    })
    expect(state().choice).toBe('dusk')
    expect(html().dataset.theme).toBe('dusk')
  })

  // localStorage.clear() in another tab sends a storage event with key null: the choice is gone,
  // so this tab goes back to Auto too.
  it('storage cleared in another tab brings this one back to auto', () => {
    const { storage, map } = memoryStorage()
    const { state } = setup(storage, fakeMedia(false).media)
    act(() => {
      state().setChoice('dusk')
    })
    expect(html().dataset.theme).toBe('dusk')

    map.clear()
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })
    expect(state().choice).toBe('auto')
    expect(html().dataset.theme).toBe('day')
  })

  it('setChoice works pulled out of the state, as a plain function', () => {
    const { state } = setup(memoryStorage().storage, fakeMedia(false).media)
    const { setChoice } = state()
    act(() => {
      setChoice('dusk')
    })
    expect(html().dataset.theme).toBe('dusk')
  })

  it('a tab shown again, or focused, works the theme out from media.matches', () => {
    const fake = fakeMedia(false)
    setup(memoryStorage().storage, fake.media)
    visibility = 'hidden'
    // The device changed while no change event reached the tab.
    fake.set(true, false)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(html().dataset.theme).toBe('day')

    visibility = 'visible'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(html().dataset.theme).toBe('dusk')

    fake.set(false, false)
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(html().dataset.theme).toBe('day')
  })

  it('when storage throws on write, setChoice still switches the theme', () => {
    const { state } = setup(memoryStorage(undefined, { throwOnWrite: true }).storage, fakeMedia(false).media)
    expect(() => {
      act(() => {
        state().setChoice('dusk')
      })
    }).not.toThrow()
    expect(state().choice).toBe('dusk')
    expect(html().dataset.theme).toBe('dusk')
  })

  it('works with no storage at all', () => {
    const { state } = setup(null, fakeMedia(false).media)
    expect(state().choice).toBe('auto')
    act(() => {
      state().setChoice('dusk')
    })
    expect(html().dataset.theme).toBe('dusk')
  })

  it('unmount leaves no timer and no listener, and keeps data-theme', () => {
    const fake = fakeMedia(true)
    const { storage, map } = memoryStorage()
    const { state, unmount } = setup(storage, fake.media)
    act(() => {
      state().setChoice('day')
    })
    act(() => {
      state().setChoice('auto')
    })
    // The device listener and the fade are both pending.
    expect(fake.count()).toBe(1)
    expect(vi.getTimerCount()).toBe(1)

    unmount()
    expect(fake.count()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(html().dataset.theme).toBe('dusk')
    expect(switching()).toBe(false)

    map.set(THEME_STORAGE_KEY, 'day')
    window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'day' }))
    fake.set(false, false)
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    expect(html().dataset.theme).toBe('dusk')
  })

  it('useTheme throws outside ThemeProvider', () => {
    function Lost() {
      useTheme()
      return null
    }
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(() => render(<Lost />)).toThrow()
  })
})
