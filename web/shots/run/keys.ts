// `npm run shots -- --keys` (S29 Task 5, decision 9): each scene, once it is ready and its act has run, is walked with
// Tab until the focus comes back to its first stop (up to 200 presses). Each stop is read in the page (keysStep); the
// judging is a pure function (keysVerdict), tested without a browser.
//
// The ring is found by comparison, never by blur(): the style of the stop while it has the focus against the same
// element without it. The ring may be drawn on the element, on its ::before or ::after (ListRow) or on an ancestor
// (has-[:focus-visible] on the timeline), so the signature reads all of them. blur() would close a React Aria
// popover or menu (they close when the focus leaves), and the walk would go on over another page than the scene's;
// so the style at rest is read before the walk for every element the walk could reach, and for a stop that was not
// among them, after the focus has gone on from it.
import type { Page } from 'playwright-core'
import { selectorHolds } from './checks.ts'
import { runInPage, type Describe } from './inPage.ts'

export const MAX_PRESSES = 200

// What a keyboard user should be able to reach. A member of one of GROUPS is reached when any member of its group is a
// stop (roving tabindex: the arrows move inside the group, Tab moves past it).
export const FOCUSABLE = 'a[href], button, input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])'
export const GROUPS = '[role=radiogroup], [role=tablist], [role=listbox], [role=menu], [role=grid], [role=toolbar]'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface KeyStop {
  // The element's id for this walk (0 for body or no element).
  id: number
  kind: 'element' | 'body' | 'none'
  // describeElement and up to 30 characters of its text, as a target of the usual report.
  desc: string
  rect: Rect
  // Inside [role=dialog] or [role=alertdialog].
  inDialog: boolean
  // The id of its closest GROUPS element, or null.
  group: number | null
  // The ring signature with the focus, and without it (null when the walk never saw it at rest).
  focused: string
  rest: string | null
  // A menu item reached with ArrowDown after the Tab cycle (walkKeys); absent for a Tab stop.
  via?: 'arrow'
}

export interface KeyCandidate {
  id: number
  desc: string
  group: number | null
}

export interface KeysWalk {
  stops: KeyStop[]
  // The id of the first element of the page's own Tab order (positive tabindex first, then the document's order), or
  // null when it has none: the stop that follows the browser's window.
  firstTab: number | null
  // The focus came back to the first stop (false: MAX_PRESSES ran out).
  closed: boolean
  // A modal dialog was open when the walk began: a dialog with something outside it aria-hidden or inert (React Aria's
  // ModalOverlay hides the rest of the page). A toast is an alertdialog that hides nothing.
  dialogOpen: boolean
  viewport: { w: number; h: number }
  // Every visible, enabled element of FOCUSABLE when the walk began.
  candidates: KeyCandidate[]
}

export type KeysKind = 'lost' | 'hidden' | 'noRing' | 'escaped' | 'unreached'

export interface KeysFinding {
  kind: KeysKind
  // 1-based, in the order of the stops; null for an element that was never a stop.
  stop: number | null
  desc: string
  // On an allowed finding: the scene's reason.
  why?: string
}

export type AllowKeys = readonly { why: string; target?: string }[] | undefined

export interface KeysVerdict {
  // lost, hidden, noRing and escaped that no allowKeys covers: a strict run fails on them.
  failing: KeysFinding[]
  // Reported only (decision 9).
  unreached: KeysFinding[]
  allowed: KeysFinding[]
  // Stops whose style at rest the walk never read: not judged.
  ringUnknown: number
}

const outside = (r: Rect, view: { w: number; h: number }) => r.x + r.w <= 0 || r.y + r.h <= 0 || r.x >= view.w || r.y >= view.h

export function keysVerdict(walk: KeysWalk, allow?: AllowKeys): KeysVerdict {
  const found: KeysFinding[] = []
  let ringUnknown = 0
  // A body stop of a closed walk is the browser's own window when the stop after it (the first stop, after the last)
  // is the first of the page's Tab order: the focus went past the end of the page and came back to its start. It may
  // fall anywhere in the list (a walk that begins after an act starts in the middle of the page); on a page with
  // nothing to focus it is the only stop. A modal dialog holds
  // the focus, so then there is no such stop, and neither is there one when the walk never came back.
  const isWindow = (i: number) => {
    if (!walk.closed || walk.dialogOpen) return false
    // A page with nothing to focus: Tab goes from the window to the window, one body stop.
    if (walk.firstTab === null) return walk.stops.length === 1
    const after = walk.stops[(i + 1) % walk.stops.length]
    return after !== undefined && after.kind === 'element' && after.id === walk.firstTab
  }
  walk.stops.forEach((s, i) => {
    const at = i + 1
    if (s.kind !== 'element') {
      if (!isWindow(i)) found.push({ kind: 'lost', stop: at, desc: s.desc })
      return
    }
    if (s.rect.w === 0 || s.rect.h === 0 || outside(s.rect, walk.viewport)) found.push({ kind: 'hidden', stop: at, desc: s.desc })
    if (s.rest === null) ringUnknown++
    else if (s.rest === s.focused) found.push({ kind: 'noRing', stop: at, desc: s.desc })
    if (walk.dialogOpen && !s.inDialog) found.push({ kind: 'escaped', stop: at, desc: s.desc })
  })
  const reached = new Set(walk.stops.filter((s) => s.kind === 'element').map((s) => s.id))
  const groups = new Set(walk.stops.flatMap((s) => (s.kind === 'element' && s.group !== null ? [s.group] : [])))
  for (const c of walk.candidates) {
    if (reached.has(c.id) || (c.group !== null && groups.has(c.group))) continue
    found.push({ kind: 'unreached', stop: null, desc: c.desc })
  }
  const failing: KeysFinding[] = []
  const unreached: KeysFinding[] = []
  const allowed: KeysFinding[] = []
  for (const f of found) {
    const why = (allow ?? []).find((a) => a.target === undefined || selectorHolds(f.desc, a.target))?.why
    if (why !== undefined) allowed.push({ ...f, why })
    else if (f.kind === 'unreached') unreached.push(f)
    else failing.push(f)
  }
  return { failing, unreached, allowed, ringUnknown }
}

// ---- In the page (runInPage). keysPrepare puts the state of the walk, and the helpers keysStep needs, on window:
// a function sent to the page carries nothing it closes over.

interface PageState {
  idOf: (el: Element) => number
  // The ring signature, the marks of the focus that belong to this element alone:
  // - the element, its ::before and ::after: outline style, width, its colour when it is drawn, box-shadow; and the
  //   element's background colour;
  // - each of its three closest ancestors that holds no other focusable element: the same, on it and its pseudos
  //   (has-[:focus-visible] on the timeline). An ancestor shared with a sibling lights up for the sibling as well, so
  //   its ring does not say which of them has the focus, and it does not count for either;
  // - of its first 50 descendants, the ones that draw a line (an outline, a box-shadow, an SVG stroke): that, with
  //   their visibility and opacity (the garden's ring is a child that becomes visible: garden.css .garden-ring). A
  //   child that only fades or changes colour is not a ring.
  signature: (el: Element) => string
  // The focus is on the element or inside it: its style now is not its style at rest. The focus on another element
  // inside the same ancestor counts as rest: a ring drawn on an ancestor that both of them light up does not tell
  // the keyboard user which of the two has the focus.
  focusOn: (el: Element, active: Element | null) => boolean
  // Candidates and stops whose style at rest is known, and the ones still waiting for the focus to go away.
  known: Set<number>
  pending: Map<number, Element>
}

interface PrepareResult {
  candidates: KeyCandidate[]
  firstTab: number | null
  rests: [number, string][]
  dialogOpen: boolean
  viewport: { w: number; h: number }
}

interface StepResult {
  stop: KeyStop
  // The stop is inside [role=menu]: its items move with the arrows, not with Tab.
  menu: boolean
  // Styles at rest read during this step: [id, signature].
  rests: [number, string][]
}

// Ids, the style at rest of every candidate, and what is on the page before the first Tab.
export function keysPrepare(describe: Describe, arg: { focusable: string; groups: string }): PrepareResult {
  const ids = new WeakMap<Element, number>()
  let next = 1
  const state: PageState = {
    idOf: (el) => {
      let id = ids.get(el)
      if (id === undefined) {
        id = next++
        ids.set(el, id)
      }
      return id
    },
    signature: (el) => {
      const line = (cs: CSSStyleDeclaration) => {
        const drawn = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
        return [cs.outlineStyle, cs.outlineWidth, drawn ? cs.outlineColor : '', cs.boxShadow]
      }
      const own = (p: Element) => [...p.querySelectorAll(arg.focusable)].every((f) => f === el || el.contains(f))
      const boxes: Element[] = [el]
      for (let p = el.parentElement, i = 0; p !== null && i < 3; p = p.parentElement, i++) if (own(p)) boxes.push(p)
      const parts: string[][] = [[getComputedStyle(el).backgroundColor]]
      for (const box of boxes) {
        parts.push([box === el ? 'self' : 'ancestor'])
        for (const which of [null, '::before', '::after']) parts.push(line(getComputedStyle(box, which)))
      }
      [...el.querySelectorAll('*')].slice(0, 50).forEach((d, i) => {
        const cs = getComputedStyle(d)
        const stroke = d instanceof SVGElement && cs.stroke !== 'none' && parseFloat(cs.strokeWidth) > 0
        const [style, width, color, shadow] = line(cs)
        if (style !== 'none' || shadow !== 'none' || stroke) parts.push([String(i), style ?? '', width ?? '', color ?? '', shadow ?? '', stroke ? cs.stroke : '', cs.visibility, cs.opacity])
      })
      return JSON.stringify(parts)
    },
    focusOn: (el, active) => active !== null && el.contains(active),
    known: new Set(),
    pending: new Map(),
  }
  ;(window as unknown as { __shotsKeys: PageState }).__shotsKeys = state
  // Transitions at their end first: a ring that eases in or out reads as its start for a moment.
  for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish()
  const active = document.activeElement
  const candidates: KeyCandidate[] = []
  const rests: [number, string][] = []
  for (const el of document.body.querySelectorAll(arg.focusable)) {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility !== 'visible') continue
    if (el.matches(':disabled') || el.closest('[aria-hidden="true"], [inert]') !== null) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    // Out of the order on purpose and seen by no one: React Aria's 1x1 Dismiss button of a dialog (tabIndex -1 inside
    // VisuallyHidden). A hidden input without tabindex="-1" (a React Aria checkbox's) is still expected.
    let clipped = r.width <= 1 || r.height <= 1
    for (let n: Element | null = el, i = 0; !clipped && n !== null && i < 3; n = n.parentElement, i++) clipped = getComputedStyle(n).clipPath !== 'none'
    if (clipped && el.getAttribute('tabindex') === '-1') continue
    const id = state.idOf(el)
    // A roving member of a plain group (DayStrip: one day tabindex 0, the others -1, the arrows move between them).
    const group = el.closest(arg.groups) ?? (el.getAttribute('tabindex') === '-1' ? el.closest('[role=group]') : null)
    const text = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)
    candidates.push({ id, desc: `${describe(el)}${text === '' ? '' : ` "${text}"`}`, group: group === null ? null : state.idOf(group) })
    if (state.focusOn(el, active)) state.pending.set(id, el)
    else {
      rests.push([id, state.signature(el)])
      state.known.add(id)
    }
  }
  // The first of the page's own Tab order: what the browser focuses after its window. aria-hidden does not take an
  // element out of it; inert, disabled and tabindex -1 do.
  const order = [...document.body.querySelectorAll(arg.focusable)].filter((el) => {
    if (!(el instanceof HTMLElement || el instanceof SVGElement) || el.tabIndex < 0) return false
    if (el.matches(':disabled') || el.closest('[inert]') !== null) return false
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    return cs.display !== 'none' && cs.visibility === 'visible' && (r.width > 0 || r.height > 0)
  })
  const positive = order.filter((el) => (el as HTMLElement).tabIndex > 0).sort((a, b) => (a as HTMLElement).tabIndex - (b as HTMLElement).tabIndex)
  const first = positive[0] ?? order[0]
  const firstTab = first === undefined ? null : state.idOf(first)
  const hidesOutside = (d: Element) => [...document.body.children].some((c) => !c.contains(d) && (c.getAttribute('aria-hidden') === 'true' || c.hasAttribute('inert')))
  const dialogOpen = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].some((d) => d.getBoundingClientRect().height > 0 && hidesOutside(d))
  return { candidates, firstTab, rests, dialogOpen, viewport: { w: document.documentElement.clientWidth, h: document.documentElement.clientHeight } }
}

// The stop after a Tab, and the style at rest of earlier stops the focus is now away from.
export async function keysStep(describe: Describe, arg: { groups: string }): Promise<StepResult> {
  const state = (window as unknown as { __shotsKeys: PageState }).__shotsKeys
  // React Aria sets data-focus-visible in a render: one frame for it, then every transition at its end.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => {
      resolve()
    }),
  )
  for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish()
  const active = document.activeElement
  const rests: [number, string][] = []
  for (const [id, el] of state.pending) {
    if (!el.isConnected || state.focusOn(el, active)) continue
    rests.push([id, state.signature(el)])
    state.known.add(id)
    state.pending.delete(id)
  }
  const blank = { x: 0, y: 0, w: 0, h: 0 }
  if (active === null) return { stop: { id: 0, kind: 'none', desc: '(none)', rect: blank, inDialog: false, group: null, focused: '', rest: null }, menu: false, rests }
  if (active === document.body || active === document.documentElement) {
    return { stop: { id: 0, kind: 'body', desc: 'body', rect: blank, inDialog: false, group: null, focused: '', rest: null }, menu: false, rests }
  }
  const id = state.idOf(active)
  if (!state.known.has(id)) state.pending.set(id, active)
  const r = active.getBoundingClientRect()
  // A plain group counts for a stop as well: its other members are tabindex -1 and wait for the arrows.
  const group = active.closest(arg.groups) ?? active.closest('[role=group]')
  const text = active.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)
  return {
    stop: {
      id,
      kind: 'element',
      desc: `${describe(active)}${text === '' ? '' : ` "${text}"`}`,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      inDialog: active.closest('[role=dialog], [role=alertdialog]') !== null,
      group: group === null ? null : state.idOf(group),
      focused: state.signature(active),
      rest: null,
    },
    menu: active.closest('[role=menu]') !== null,
    rests,
  }
}

// The walk itself: Tab until the focus is back on the first stop, or MAX_PRESSES. When the cycle closes on an item
// of a menu (React Aria's popover holds the focus there, and Tab does not move between items: the arrows do), the
// items are walked on with ArrowDown until the first comes back, so that each one is judged too.
export async function walkKeys(page: Page): Promise<KeysWalk> {
  const prep = await runInPage(page, keysPrepare, { focusable: FOCUSABLE, groups: GROUPS })
  const rests = new Map<number, string>(prep.rests)
  const stops: KeyStop[] = []
  let closed = false
  let inMenu = false
  for (let i = 0; i < MAX_PRESSES; i++) {
    await page.keyboard.press('Tab')
    const step = await runInPage(page, keysStep, { groups: GROUPS })
    for (const [id, sig] of step.rests) rests.set(id, sig)
    const first = stops[0]
    if (first !== undefined && step.stop.kind === first.kind && step.stop.id === first.id) {
      closed = true
      inMenu = step.menu
      break
    }
    stops.push(step.stop)
  }
  const first = stops[0]
  if (closed && inMenu && first !== undefined) {
    for (let i = 0; i < MAX_PRESSES; i++) {
      await page.keyboard.press('ArrowDown')
      const step = await runInPage(page, keysStep, { groups: GROUPS })
      for (const [id, sig] of step.rests) rests.set(id, sig)
      if (step.stop.kind === first.kind && step.stop.id === first.id) break
      if (stops.some((s) => s.kind === step.stop.kind && s.id === step.stop.id)) break
      stops.push({ ...step.stop, via: 'arrow' })
    }
  }
  // The last stop's style at rest is read when the focus comes back to the first one.
  for (const s of stops) if (s.kind === 'element') s.rest = rests.get(s.id) ?? null
  return { stops, firstTab: prep.firstTab, closed, dialogOpen: prep.dialogOpen, viewport: prep.viewport, candidates: prep.candidates }
}
