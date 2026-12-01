// Cutting a one-line name of the user's content at its LOGICAL end (S29, Task 13; UserText truncate).
//
// CSS `text-overflow: ellipsis` cuts the physical end of the line. In a right-to-left name with an
// English word in it, that edge can fall in the middle of the English word, which then loses its
// beginning: "…lloc" for "malloc…". So the cut is made here, on the characters in the order they
// were written: the longest prefix that fits with "…" after it. CSS stays as the fallback before
// the first measure and where there is no layout (tests).

const ELLIPSIS = '…'

let segmenter: Intl.Segmenter | undefined
function graphemes(text: string): string[] {
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  return Array.from(segmenter.segment(text), (s) => s.segment)
}

// The text as it is when it fits in maxWidth; otherwise its longest logical prefix (whole graphemes,
// so a letter keeps its pointing) whose measure with "…" fits, with no space before the "…". Only
// "…" when even one grapheme does not fit. Binary search: a few measures for a long name.
export function fitText(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (text === '' || measure(text) <= maxWidth) return text
  const parts = graphemes(text)
  const prefix = (n: number) => parts.slice(0, n).join('').trimEnd()
  let lo = 0
  let hi = parts.length - 1
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (measure(prefix(mid) + ELLIPSIS) <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return prefix(lo) + ELLIPSIS
}

// The width of a string in an element's computed font, on one shared canvas, cached by font and text.
let context: CanvasRenderingContext2D | null | undefined
const widths = new Map<string, number>()
const MAX_CACHED = 5000

export function textMeasure(el: Element): ((s: string) => number) | null {
  if (context === undefined) context = document.createElement('canvas').getContext('2d')
  const ctx = context
  if (ctx === null) return null
  const style = getComputedStyle(el)
  const font = style.font
  const spacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
  return (s: string) => {
    const key = `${font}|${spacing}|${s}`
    const known = widths.get(key)
    if (known !== undefined) return known
    ctx.font = font
    if ('letterSpacing' in ctx) ctx.letterSpacing = spacing
    const width = ctx.measureText(s).width
    if (widths.size >= MAX_CACHED) widths.clear()
    widths.set(key, width)
    return width
  }
}

// One ResizeObserver for every truncated name on the page (a week of the calendar has dozens): a map
// from element to its callback and the last width it was given. It is made with the first element
// and dropped with the last.
type OnWidth = (width: number) => void
const watched = new Map<Element, { onWidth: OnWidth; width: number | null }>()
let observer: ResizeObserver | null = null
let fontsHooked = false

// A web font that arrives after the first measure changes every width: measure again at the last width.
function remeasure() {
  widths.clear()
  for (const entry of watched.values()) if (entry.width !== null) entry.onWidth(entry.width)
}

export function observeWidth(el: Element, onWidth: OnWidth): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined
  if (observer === null) {
    observer = new ResizeObserver((entries) => {
      for (const { target, contentRect } of entries) {
        const entry = watched.get(target)
        if (entry === undefined) continue
        entry.width = contentRect.width
        entry.onWidth(contentRect.width)
      }
    })
  }
  if (!fontsHooked && typeof document !== 'undefined' && 'fonts' in document) {
    fontsHooked = true
    void document.fonts.ready.then(remeasure)
    document.fonts.addEventListener('loadingdone', remeasure)
  }
  watched.set(el, { onWidth, width: null })
  observer.observe(el)
  return () => {
    watched.delete(el)
    observer?.unobserve(el)
    if (watched.size === 0) {
      observer?.disconnect()
      observer = null
    }
  }
}
