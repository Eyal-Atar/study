// The judging of what collectPageFacts saw: pure functions, so the rules are tested without a browser.
import type { PageFacts, Size, TargetFact, TextFact } from './inPage.ts'

export interface SmallTarget extends Size {
  desc: string
  disabled: boolean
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

// The effective size is the largest of the element, its absolute pseudo-elements and its label, on each axis.
export function smallTargets(targets: readonly TargetFact[], min = 44): { small: SmallTarget[]; inline: SmallTarget[] } {
  const small: SmallTarget[] = []
  const inline: SmallTarget[] = []
  for (const t of targets) {
    const parts: Size[] = [t, ...t.pseudo, ...(t.label === null ? [] : [t.label])]
    const w = Math.max(...parts.map((p) => p.w))
    const h = Math.max(...parts.map((p) => p.h))
    if (w >= min && h >= min) continue
    const entry = { desc: t.desc, w, h, disabled: t.disabled }
    // A link inside a sentence is a WCAG exception: listed apart, never small.
    if (t.inline) inline.push(entry)
    else small.push(entry)
  }
  return { small, inline }
}

const SCALE = [12, 14, 16, 20, 26]

// The documented exceptions (design-language section 12): the name an element carries in data-scale-exception, and the one size it may have.
export const DOCUMENTED: Record<string, number> = { timer: 44 }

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
