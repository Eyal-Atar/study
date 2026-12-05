// The judging of what collectPageFacts saw: pure functions, so the rules are tested without a browser.
import type { AxeFinding } from './axe.ts'
import type { PageFacts, Size, TargetFact, TextFact } from './inPage.ts'

export interface SmallTarget extends Size {
  desc: string
  disabled: boolean
}

// A small target the design language documents (section 12, touch-target exceptions): the name it carries.
export interface DocumentedTarget extends SmallTarget {
  name: string
}

export interface OffScaleSize {
  size: number
  count: number
  examples: string[]
  // Only on a documented exception: the name in data-scale-exception.
  name?: string
}

export interface Overflow {
  scroll: boolean
  px: number
  elements: string[]
}

// The touch-target exceptions of design-language section 12, by the name an element carries in
// data-touch-exception (or that collectPageFacts gives the library's hidden Dismiss button). Each entry mirrors
// a row of that table and holds the minimum the row justifies, like DOCUMENTED for text: a marked target below
// its floor on an axis is a small target. A name not listed here counts as a small target.
export const DOCUMENTED_TARGETS: Record<string, { w?: number; h?: number }> = {
  // commitments/WeekPainter.tsx: a cell on a phone narrower than 390
  'week-painter-cell': { h: 44, w: 32 },
  // calendar/CalendarBlock.tsx: the Done of a short block between two neighbours
  'block-check-reach': { h: 18 },
  // calendar/CalendarBlock.tsx: the body of a block shorter than 44px (a back-to-back 20 minute block is 17px on a phone and 13px on a computer: TimeGrid raises a block to MIN_BLOCK_PX, 24, only as far as the next item)
  'short-block': { h: 13 },
  // ui/DatePicker.tsx, ui/TimeField.tsx: a date or time segment; the field is 44px
  'date-segment': { h: 24 },
  // React Aria: the hidden 1x1 Dismiss button of a dialog
  'dialog-dismiss': {},
}

const meetsFloor = (name: string, w: number, h: number): boolean => {
  const floor = DOCUMENTED_TARGETS[name]
  return floor !== undefined && w >= (floor.w ?? 0) && h >= (floor.h ?? 0)
}

// The effective size is the largest of the element, its absolute pseudo-elements and its label, on each axis.
export function smallTargets(
  targets: readonly TargetFact[],
  min = 44,
): { small: SmallTarget[]; inline: SmallTarget[]; documented: DocumentedTarget[] } {
  const small: SmallTarget[] = []
  const inline: SmallTarget[] = []
  const documented: DocumentedTarget[] = []
  for (const t of targets) {
    const parts: Size[] = [t, ...t.pseudo, ...(t.label === null ? [] : [t.label])]
    const w = Math.max(...parts.map((p) => p.w))
    const h = Math.max(...parts.map((p) => p.h))
    if (w >= min && h >= min) continue
    const entry = { desc: t.desc, w, h, disabled: t.disabled }
    // A link inside a sentence is a WCAG exception: listed apart, never small.
    if (t.inline) inline.push(entry)
    else if (t.exception !== null && Object.hasOwn(DOCUMENTED_TARGETS, t.exception) && meetsFloor(t.exception, w, h)) documented.push({ ...entry, name: t.exception })
    else small.push(entry)
  }
  return { small, inline, documented }
}

// The old five sizes, and beside them the sixteen of the WhatsNext kit (src/wn/wn.css: thirteen of W03, and
// 28, 36 and 88 of W04), so the report names real misses alone. W04 removes the old screens, and with them
// 26 and the Amatic SC exceptions below.
const OLD_SCALE = [12, 14, 16, 20, 26]
const WN_SCALE = [12, 13, 14, 15, 16, 17, 18, 19, 20, 28, 36, 44, 52, 64, 88, 112]
const SCALE = [...new Set([...OLD_SCALE, ...WN_SCALE])]

// The documented exceptions: the name an element carries in data-scale-exception, and the one size it may have.
export const DOCUMENTED: Record<string, number> = { timer: 44, stepper: 36 }

// An element marked with a known name at its documented size.
const documented = (t: TextFact) => t.exception !== null && DOCUMENTED[t.exception] === Math.round(t.size * 10) / 10

// Sizes outside the text scale (design-language section 3). Exceptions: the 30px logo and Amatic SC from 24px, which are Amatic SC.
export function offScaleText(texts: readonly TextFact[]): OffScaleSize[] {
  const bySize = new Map<number, OffScaleSize>()
  for (const t of texts) {
    if (documented(t)) continue
    const size = Math.round(t.size * 10) / 10
    if (SCALE.includes(size)) continue
    const amatic = t.family === 'Amatic SC'
    if (amatic && (size === 30 || size >= 24)) continue
    const entry = bySize.get(size) ?? { size, count: 0, examples: [] }
    entry.count++
    if (entry.examples.length < 3) entry.examples.push(t.desc)
    bySize.set(size, entry)
  }
  return [...bySize.values()].sort((a, b) => a.size - b.size)
}

// The texts that sit outside the scale on purpose: marked data-scale-exception, listed in design-language section 12.
export function documentedExceptions(texts: readonly TextFact[]): OffScaleSize[] {
  const bySize = new Map<number, OffScaleSize>()
  for (const t of texts) {
    if (!documented(t)) continue
    const size = Math.round(t.size * 10) / 10
    const entry = bySize.get(size) ?? { size, count: 0, examples: [], name: t.exception ?? '' }
    entry.count++
    if (entry.examples.length < 3) entry.examples.push(t.desc)
    bySize.set(size, entry)
  }
  return [...bySize.values()].sort((a, b) => a.size - b.size)
}

export function overflowOf(facts: Pick<PageFacts, 'scrollWidth' | 'clientWidth' | 'offscreen'>): Overflow {
  const px = Math.max(0, facts.scrollWidth - facts.clientWidth)
  return { scroll: px > 0, px, elements: facts.offscreen }
}

export function consoleVerdict(errors: readonly string[], allow: readonly { pattern: string; why: string }[] | undefined): { allowed: string[]; failing: string[] } {
  const patterns = (allow ?? []).map((a) => new RegExp(a.pattern))
  const allowed: string[] = []
  const failing: string[] = []
  for (const message of errors) (patterns.some((p) => p.test(message)) ? allowed : failing).push(message)
  return { allowed, failing }
}

// axe findings against the scene's allow list: the rule must match exactly, and an entry with a target only covers
// the elements whose selector holds it as a whole token: on its bounds, so '.px-1' is not '.px-10' or '.px-1\:x'
// (an escaped colon is part of a class name) and 'header' is not 'theader'. With exact, only a selector that is
// the target itself. A finding that is only partly allowed is split in two.
const NAME_CHAR = /[\w\-\\]/

export function selectorHolds(selector: string, target: string, exact = false): boolean {
  if (exact) return selector === target
  if (target === '') return false
  const first = target.charAt(0)
  const last = target.charAt(target.length - 1)
  for (let at = selector.indexOf(target); at !== -1; at = selector.indexOf(target, at + 1)) {
    const before = selector.charAt(at - 1)
    const after = selector.charAt(at + target.length)
    // A target that starts with a name (a tag) needs a bound before it; one that starts with . # [ brings its own.
    const boundBefore = at === 0 || !NAME_CHAR.test(first) || !NAME_CHAR.test(before)
    // A target that ends in a name needs a bound after it; one that ends in ] or ) brings its own.
    const boundAfter = after === '' || !NAME_CHAR.test(last) || !NAME_CHAR.test(after)
    if (boundBefore && boundAfter) return true
  }
  return false
}

export function axeVerdict(
  findings: readonly AxeFinding[],
  allow: readonly { rule: string; why: string; target?: string; exact?: boolean }[] | undefined,
): { failing: AxeFinding[]; allowed: AxeFinding[] } {
  const failing: AxeFinding[] = []
  const allowed: AxeFinding[] = []
  for (const f of findings) {
    const rules = (allow ?? []).filter((a) => a.rule === f.rule)
    const reasonOf = (selector: string) => rules.find((a) => a.target === undefined || selectorHolds(selector, a.target, a.exact))?.why
    const ok: string[] = []
    const bad: string[] = []
    let why = ''
    for (const t of f.targets) {
      const reason = reasonOf(t)
      if (reason === undefined) bad.push(t)
      else {
        ok.push(t)
        why = why === '' ? reason : why
      }
    }
    if (ok.length > 0) allowed.push({ ...f, count: ok.length, targets: ok, why })
    if (bad.length > 0) failing.push({ ...f, count: bad.length, targets: bad })
  }
  return { failing, allowed }
}
