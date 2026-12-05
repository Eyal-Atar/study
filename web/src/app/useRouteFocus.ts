import { useContext, useEffect, useRef, useState, type RefObject } from 'react'
import { NavigationType, useLocation, useNavigationType } from 'react-router'
import { createRouteFocusMemory, RouteFocusMemoryContext } from './routeFocusMemory'

// In a single-page app a move between screens loads no page: a screen reader announces nothing,
// and the focus stays on the link that was pressed, in the navigation. After a navigation the user
// started, this moves the focus to the h1 of the new screen (to <main> while the screen has none
// yet), so the title is read and the next Tab starts in the content. A screen that is still loading
// has a title of its own (the main screen's sr-only "Loading", marked data-route-focus="loading"); when the loaded screen replaces it and
// the focus, gone with it, has fallen to <body>, the focus goes once to the new title.
//
// The focus does not move:
// - on the first render, where nothing was pressed;
// - on a redirect (REPLACE, like / to /today or the onboarding gate), which the user did not ask for,
//   unless it carries state { focusTitle: true }: a replace the user's own action caused, away from a
//   screen that is gone with the pressed button (S45b: the screen of a deleted exam);
// - when only the search params changed (?from= of the week): it is the same screen;
// - on a push that carries state { keepFocus: true }: one that opens a screen for a sheet that
//   takes the focus there and must give it back to what opened it (S29, bug 19: Archi's card opens
//   the calendar and the free-time sheet in it, and closing the sheet returns to his anchor).
export function useRouteFocus(main: RefObject<HTMLElement | null>): void {
  const location = useLocation()
  const { pathname } = location
  const state: unknown = location.state
  const focusTitle = isRecord(state) && state.focusTitle === true
  const keepFocus = isRecord(state) && state.keepFocus === true
  const navigationType = useNavigationType()
  // The pathname the focus was last decided for: the scope's, shared by both frames, or (a frame
  // rendered alone, in a test) one of its own. It starts as the first one, so the first render (and
  // the second run of the effect under StrictMode) does nothing.
  const [own] = useState(() => createRouteFocusMemory(pathname))
  const memory = useContext(RouteFocusMemoryContext) ?? own
  // The watch for the loading title of the last navigation, stopped by the next one.
  const follow = useRef<MutationObserver | null>(null)

  useEffect(() => {
    if (!memory.claim(pathname)) return
    follow.current?.disconnect()
    follow.current = null
    // Only on the push that asked for it: Back or Forward to that entry is the user's own move, and
    // its state is still there.
    if (keepFocus && navigationType === NavigationType.Push) return
    if (navigationType === NavigationType.Replace && !focusTitle) return
    const container = main.current
    if (container === null) return
    const heading = container.querySelector('h1')
    // Back and forward (POP): the browser restores the scroll position of the screen, and a focus
    // that scrolls to the title would throw it away.
    const options = { preventScroll: navigationType === NavigationType.Pop }
    if (heading === null) {
      container.focus(options)
      return
    }
    focusHeading(heading, options)
    // Not stopped by the effect's cleanup: under StrictMode a frame that mounts with this navigation runs
    // the effect twice, and the second run returns above. It ends by itself after one move, or with the
    // next navigation, or with its container.
    // Only a loading title (data-route-focus="loading") is followed: a loaded screen that swaps its card
    // later (a refresh) must not pull the focus, or scroll the page, to the new title.
    if (heading.getAttribute('data-route-focus') !== 'loading' || typeof MutationObserver === 'undefined') return
    const observer = new MutationObserver(() => {
      if (heading.isConnected) return
      observer.disconnect()
      // The user moved the focus on in the meantime: it stays where they put it.
      if (document.activeElement !== null && document.activeElement !== document.body) return
      const next = container.querySelector('h1')
      if (next !== null) focusHeading(next, options)
    })
    observer.observe(container, { childList: true, subtree: true })
    follow.current = observer
    // focusTitle and keepFocus change only with a navigation, and the effect decides once per
    // pathname anyway.
  }, [pathname, navigationType, focusTitle, keepFocus, main, memory])
}

// An h1 is not a control: focusable from code, never a Tab stop.
function focusHeading(heading: HTMLElement, options: FocusOptions): void {
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
  heading.focus(options)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
