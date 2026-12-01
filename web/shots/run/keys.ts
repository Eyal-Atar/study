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
}

export interface KeyCandidate {
  id: number
  desc: string
  group: number | null
}

export interface KeysWalk {
  stops: KeyStop[]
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
  // One body stop of a closed walk is the browser's own window, between the end of the page and its start: the last
  // one, wherever it falls (a walk that begins after an act starts in the middle of the page). A modal dialog holds
  // the focus, so then there is no such stop, and neither is there one when the walk never came back.
  const windowAt = walk.closed && !walk.dialogOpen ? walk.stops.findLastIndex((s) => s.kind !== 'element') : -1
  walk.stops.forEach((s, i) => {
    const at = i + 1
    if (s.kind !== 'element') {
      if (i !== windowAt) found.push({ kind: 'lost', stop: at, desc: s.desc })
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
  // The ring signature: outline style, width, its colour when it is drawn, and box-shadow, of the element, its
  // ::before and ::after, and the same for its three closest ancestors; and of its first 50 descendants, with their
  // visibility and opacity too (the garden draws its ring as a child that becomes visible: garden.css .garden-ring).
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
  rests: [number, string][]
  dialogOpen: boolean
  viewport: { w: number; h: number }
}

interface StepResult {
  stop: KeyStop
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
      const boxes: Element[] = [el]
      for (let p = el.parentElement, i = 0; p !== null && i < 3; p = p.parentElement, i++) boxes.push(p)
      const parts: string[][] = []
      for (const box of boxes) {
        for (const which of [null, '::before', '::after']) {
          const cs = getComputedStyle(box, which)
          const drawn = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
          parts.push([cs.outlineStyle, cs.outlineWidth, drawn ? cs.outlineColor : '', cs.boxShadow])
        }
      }
      for (const d of [...el.querySelectorAll('*')].slice(0, 50)) {
        const cs = getComputedStyle(d)
        const drawn = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
        parts.push([cs.outlineStyle, cs.outlineWidth, drawn ? cs.outlineColor : '', cs.boxShadow, cs.visibility, cs.opacity])
      }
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
  const hidesOutside = (d: Element) => [...document.body.children].some((c) => !c.contains(d) && (c.getAttribute('aria-hidden') === 'true' || c.hasAttribute('inert')))
  const dialogOpen = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].some((d) => d.getBoundingClientRect().height > 0 && hidesOutside(d))
  return { candidates, rests, dialogOpen, viewport: { w: document.documentElement.clientWidth, h: document.documentElement.clientHeight } }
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
  if (active === null) return { stop: { id: 0, kind: 'none', desc: '(none)', rect: blank, inDialog: false, group: null, focused: '', rest: null }, rests }
  if (active === document.body || active === document.documentElement) {
    return { stop: { id: 0, kind: 'body', desc: 'body', rect: blank, inDialog: false, group: null, focused: '', rest: null }, rests }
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
    rests,
  }
}

// The walk itself: Tab until the focus is back on the first stop, or MAX_PRESSES.
export async function walkKeys(page: Page): Promise<KeysWalk> {
  const prep = await runInPage(page, keysPrepare, { focusable: FOCUSABLE, groups: GROUPS })
  const rests = new Map<number, string>(prep.rests)
  const stops: KeyStop[] = []
  let closed = false
  for (let i = 0; i < MAX_PRESSES; i++) {
    await page.keyboard.press('Tab')
    const step = await runInPage(page, keysStep, { groups: GROUPS })
    for (const [id, sig] of step.rests) rests.set(id, sig)
    const first = stops[0]
    if (first !== undefined && step.stop.kind === first.kind && step.stop.id === first.id) {
      closed = true
      break
    }
    stops.push(step.stop)
  }
  // The last stop's style at rest is read when the focus comes back to the first one.
  for (const s of stops) if (s.kind === 'element') s.rest = rests.get(s.id) ?? null
  return { stops, closed, dialogOpen: prep.dialogOpen, viewport: prep.viewport, candidates: prep.candidates }
}
