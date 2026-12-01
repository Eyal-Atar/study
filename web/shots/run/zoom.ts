// `npm run shots -- --zoom` (S29 Task 5, decision 8): each scene with its text at 200% on a phone (phone-200), and on a
// window of 640x400 at device scale 2, a 1280x800 screen zoomed to 200% (desktop-200). What is measured: the
// horizontal overflow, as in the usual shots, and how far an open sheet ([data-sheet], ui/Dialog.tsx) goes past the
// window. A scene whose act cannot run at 200% (its button covered or gone) is a finding too, with the page shot as it
// was. The judging is a pure function, tested without a browser.
import { selectorHolds } from './checks.ts'
import type { Describe } from './inPage.ts'

export type ZoomMode = 'phone-200' | 'desktop-200'

// The two modes: the scene's viewport they stand for, the window, the device scale and whether the text itself is
// made 200%. `layout` is the viewport whose layout the window gets, for the acts (acts.ts picks the side panel on a
// computer and the sheet on a phone): 640px is below md, so desktop-200 has the phone's.
export const ZOOM_MODES: Record<ZoomMode, { viewport: 'phone' | 'desktop'; layout: 'phone' | 'desktop'; width: number; height: number; scale: number; mobile: boolean; bigText: boolean }> = {
  'phone-200': { viewport: 'phone', layout: 'phone', width: 390, height: 844, scale: 1, mobile: true, bigText: true },
  'desktop-200': { viewport: 'desktop', layout: 'phone', width: 640, height: 400, scale: 2, mobile: false, bigText: false },
}

// Added after page.goto and before the page settles, in phone-200.
export const BIG_TEXT_CSS = 'html { font-size: 200% !important; }'

// The box of a sheet without its borders: below md the sheet's skirt, a 1.5rem bottom border in the surface colour,
// hangs under the edge of the screen on purpose (ui/Dialog.tsx), and a border holds nothing to read or press.
export interface SheetFact {
  // describeElement of the sheet, with ' [data-sheet]' after it.
  desc: string
  top: number
  bottom: number
  left: number
  right: number
}

export interface ZoomFacts {
  scrollWidth: number
  clientWidth: number
  clientHeight: number
  // From collectPageFacts: up to 5 elements past the viewport width (the same list as the usual report's).
  offscreen: string[]
  sheets: SheetFact[]
}

export interface ZoomVerdict {
  overflowPx: number
  // The most pixels of any visible sheet past any side of the window; 0 when every sheet is inside.
  sheetOutsidePx: number
  offscreen: string[]
  sheetsOutside: string[]
  // The act of the scene could not run at 200% (actProblem of its error), or null.
  actError: string | null
  // The scene's allowZoom.why, when it covers what went past the window (null when nothing did, or it does not cover it).
  allowed: string | null
  failing: boolean
}

export type AllowZoom = { why: string; target?: string } | undefined

const round1 = (n: number) => Math.round(n * 10) / 10

export function sheetOutsidePx(sheet: Pick<SheetFact, 'top' | 'bottom' | 'left' | 'right'>, width: number, height: number): number {
  return round1(Math.max(0, -sheet.top, -sheet.left, sheet.bottom - height, sheet.right - width))
}

const sheetLine = (s: SheetFact, width: number) =>
  `${s.desc} top ${String(round1(s.top))} bottom ${String(round1(s.bottom))}${s.left < 0 || s.right > width ? ` left ${String(round1(s.left))} right ${String(round1(s.right))}` : ''}`

// A Playwright error in one line: its first line and the element that took the click, if the call log names one.
export function actProblem(message: string): string {
  const lines = message.split('\n')
  const first = (lines[0] ?? '').trim()
  const cover = lines.find((l) => l.includes('intercepts pointer events'))
  return cover === undefined ? first : `${first} ${cover.trim().replace(/^- /, '')}`
}

// allowZoom without a target covers the scene; with one, only when every element past the window (the offscreen
// list, and each sheet that is out) holds the target as a whole token (checks.ts selectorHolds), and the act ran.
export function zoomVerdict(facts: ZoomFacts, allow?: AllowZoom, actError: string | null = null): ZoomVerdict {
  const overflowPx = Math.max(0, facts.scrollWidth - facts.clientWidth)
  const out = facts.sheets.filter((s) => sheetOutsidePx(s, facts.clientWidth, facts.clientHeight) > 0)
  const worst = Math.max(0, ...out.map((s) => sheetOutsidePx(s, facts.clientWidth, facts.clientHeight)))
  const offscreen = overflowPx > 0 ? facts.offscreen : []
  const over = overflowPx > 0 || worst > 0 || actError !== null
  let allowed: string | null = null
  if (over && allow !== undefined) {
    const target = allow.target
    const named = [...offscreen, ...out.map((s) => s.desc)]
    if (target === undefined || (actError === null && named.every((desc) => selectorHolds(desc, target)))) allowed = allow.why
  }
  return {
    overflowPx,
    sheetOutsidePx: worst,
    offscreen,
    sheetsOutside: out.map((s) => sheetLine(s, facts.clientWidth)),
    actError,
    allowed,
    failing: over && allowed === null,
  }
}

// In the page (runInPage): the window's height and the box of each visible sheet.
export function collectSheets(describe: Describe): { clientHeight: number; sheets: SheetFact[] } {
  const sheets: SheetFact[] = []
  for (const el of document.querySelectorAll('[data-sheet]')) {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility !== 'visible') continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    const px = (v: string) => parseFloat(v) || 0
    sheets.push({
      desc: `${describe(el)} [data-sheet]`,
      top: r.top + px(cs.borderTopWidth),
      bottom: r.bottom - px(cs.borderBottomWidth),
      left: r.left + px(cs.borderLeftWidth),
      right: r.right - px(cs.borderRightWidth),
    })
  }
  return { clientHeight: document.documentElement.clientHeight, sheets }
}
