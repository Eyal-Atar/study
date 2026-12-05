// What the runner asks the page, in one call: runInPage(page, collectPageFacts). It runs inside the browser, so it is
// a single self-contained function (no closure, no import of values) that returns plain data; the judging is in checks.ts.
import type { Page } from 'playwright-core'

export type Describe = (el: Element) => string

// The name of an element in every report of the runner: 'tag.class1.class2 [aria-label="..."]' (up to four classes,
// 30 characters of the label). One function for shoot.ts and keys.ts, so a stop of the Tab walk and a small target
// are the same words. It runs in the page, so it is self-contained, and runInPage hands it over as source.
export function describeElement(el: Element): string {
  const tag = el.tagName.toLowerCase()
  const label = el.getAttribute('aria-label')
  const cls = (el.getAttribute('class') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join('.')
  return `${tag}${cls === '' ? '' : '.' + cls}${label === null ? '' : ` [aria-label="${label.slice(0, 30)}"]`}`
}

// Calls `fn` in the page with describeElement and `arg`. page.evaluate sends a function as its source, without what
// it closes over, so describeElement goes along as source too, as the first argument.
export async function runInPage<A, R>(page: Page, fn: (describe: Describe, arg: A) => R, arg: A): Promise<Awaited<R>> {
  const call = `(${fn.toString()})(${describeElement.toString()}, ${arg === undefined ? 'undefined' : JSON.stringify(arg)})`
  return await page.evaluate<Awaited<R>>(call)
}

export interface Size {
  w: number
  h: number
}

export interface TargetFact extends Size {
  // 'tag.class1.class2 [aria-label="..."] "text"'.
  desc: string
  // The sizes of an absolute ::before / ::after, and of the label of a 1px checkbox or radio.
  pseudo: Size[]
  label: Size | null
  // A link inside a sentence (WCAG 2.5.8 exception).
  inline: boolean
  disabled: boolean
  // A documented touch-target exception (DOCUMENTED_TARGETS in checks.ts): data-touch-exception on the element, or the
  // name given to a library's hidden element recognised by its structure (null otherwise).
  exception: string | null
}

export interface TextFact {
  desc: string
  size: number
  family: string
  weight: number
  // The value of data-scale-exception on the element itself (null when unmarked): a size documented in checks.ts (DOCUMENTED).
  exception: string | null
}

export interface ContrastRow {
  text: string
  el: string
  fg: string
  bg: string
  ratio: number
  need: number
  size: string
  note: string
}

export interface ContrastScan {
  checked: number
  ok: number
  fail: ContrastRow[]
  ariaHidden: number
  ariaHiddenLow: ContrastRow[]
  disabled: number
  disabledLow: ContrastRow[]
  min: number
}

export interface PageFacts {
  scrollWidth: number
  clientWidth: number
  // Up to 5 elements outside the viewport width, described with their rect.
  offscreen: string[]
  targets: TargetFact[]
  texts: TextFact[]
  contrast: ContrastScan
}

export function collectPageFacts(describe: Describe): PageFacts {
  const root = document.documentElement
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TITLE', 'HEAD', 'META', 'LINK'])
  const round1 = (n: number) => Math.round(n * 10) / 10

  const ownText = (el: Element): string =>
    [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.nodeValue ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  const visible = (el: Element): boolean => {
    const cs = getComputedStyle(el)
    return cs.display !== 'none' && cs.visibility === 'visible'
  }

  // ---- horizontal overflow: any element past the viewport width that nothing clips and that is not fixed
  const clientWidth = root.clientWidth
  const memo = new Map<Element, boolean>()
  const clippedOrFixed = (el: Element | null): boolean => {
    if (el === null || el === document.body || el === root) return false
    const hit = memo.get(el)
    if (hit !== undefined) return hit
    const cs = getComputedStyle(el)
    const own = cs.position === 'fixed' || /^(auto|scroll|hidden|clip)$/.test(cs.overflowX)
    const result = own || clippedOrFixed(el.parentElement)
    memo.set(el, result)
    return result
  }
  const offscreen: string[] = []
  for (const el of document.body.querySelectorAll('*')) {
    if (offscreen.length >= 5) break
    if (SKIP.has(el.tagName)) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    if (!(r.right > clientWidth + 1 || r.left < -1)) continue
    if (getComputedStyle(el).position === 'fixed' || clippedOrFixed(el.parentElement)) continue
    offscreen.push(`${describe(el)} left ${String(round1(r.left))} right ${String(round1(r.right))}`)
  }

  // ---- touch targets
  // Inside a visually hidden wrapper (React Aria's VisuallyHidden sets clip-path on it): the element or one of its two parents.
  const clippedBox = (el: Element): boolean => {
    let node: Element | null = el
    for (let i = 0; i < 3 && node !== null; i++, node = node.parentElement) {
      const cs = getComputedStyle(node)
      if (cs.clipPath !== 'none') return true
    }
    return false
  }
  const TARGETS =
    'a[href], button, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemradio], [role=checkbox], [role=radio], [role=switch], [role=option], [role=slider], [role=spinbutton], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"])'
  const targets: TargetFact[] = []
  for (const el of document.body.querySelectorAll(TARGETS)) {
    if (!visible(el) || el.closest('[aria-hidden="true"], [inert]') !== null) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) continue
    const pseudo: Size[] = []
    for (const which of ['::before', '::after']) {
      const cs = getComputedStyle(el, which)
      if (cs.position !== 'absolute' || cs.content === 'none' || cs.display === 'none') continue
      const w = parseFloat(cs.width)
      const h = parseFloat(cs.height)
      if (!Number.isNaN(w) && !Number.isNaN(h)) pseudo.push({ w, h })
    }
    let label: Size | null = null
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio') && (r.width <= 1 || r.height <= 1 || clippedBox(el))) {
      // A visually hidden native input (React Aria's is 13x13) is never the target: its label is, whatever the input's own size.
      const found = el.closest('label') ?? (el.id === '' ? null : document.querySelector(`label[for="${CSS.escape(el.id)}"]`))
      if (found !== null) {
        const lr = found.getBoundingClientRect()
        label = { w: lr.width, h: lr.height }
      }
    }
    const parent = el.parentElement
    // React Aria's hidden elements cannot carry a mark, so they are recognised by their structure: a dialog's
    // 1x1 Dismiss button.
    let exception = el.getAttribute('data-touch-exception')
    if (exception === null && el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Dismiss' && r.width <= 1 && r.height <= 1) exception = 'dialog-dismiss'
    const inline = el.tagName === 'A' && parent !== null && ownText(parent) !== ''
    const text = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 30)
    targets.push({
      desc: `${describe(el)}${text === '' ? '' : ` "${text}"`}`,
      w: round1(r.width),
      h: round1(r.height),
      pseudo,
      label,
      inline,
      disabled: el.matches(':disabled') || el.closest('[aria-disabled="true"]') !== null,
      exception,
    })
  }

  // ---- text sizes
  const texts: TextFact[] = []
  for (const el of document.body.querySelectorAll('*')) {
    if (SKIP.has(el.tagName) || el.closest('svg') !== null) continue
    const own = ownText(el)
    if (own === '' || !visible(el)) continue
    const cs = getComputedStyle(el)
    texts.push({
      desc: `${describe(el)} "${own.slice(0, 30)}"`,
      size: parseFloat(cs.fontSize),
      family: (cs.fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, ''),
      weight: Number(cs.fontWeight),
      exception: el.getAttribute('data-scale-exception'),
    })
  }

  // ---- contrast: color against the layers behind it (translucent ones blended over the first opaque one, or over
  // --color-canvas), WCAG 2; 4.5, and 3 for text of 24px+ or 18.66px+ at weight 700. aria-hidden and disabled are
  // counted apart and never fail. Inputs: their value, or their placeholder.
  type Rgba = [number, number, number, number]
  type Rgb = [number, number, number]
  const cvs = document.createElement('canvas')
  cvs.width = cvs.height = 1
  const ctx = cvs.getContext('2d', { willReadFrequently: true })
  const cache = new Map<string, Rgba>()
  const alphaOf = (t: string) => (t.endsWith('%') ? Number(t.slice(0, -1)) / 100 : Number(t))
  const parse = (str: string): Rgba => {
    const hit = cache.get(str)
    if (hit !== undefined) return hit
    let out: Rgba
    let m = /^rgba?\(([^)]+)\)$/.exec(str)
    if (m !== null) {
      const p = (m[1] ?? '').split(/[\s,/]+/).filter(Boolean)
      out = [Number(p[0]), Number(p[1]), Number(p[2]), p.length > 3 ? alphaOf(p[3] ?? '1') : 1]
    } else if ((m = /^color\(srgb ([^)]+)\)$/.exec(str)) !== null) {
      const p = (m[1] ?? '').split(/[\s/]+/).filter(Boolean)
      out = [Number(p[0]) * 255, Number(p[1]) * 255, Number(p[2]) * 255, p.length > 3 ? alphaOf(p[3] ?? '1') : 1]
    } else if (ctx === null) {
      out = [0, 0, 0, 1]
    } else {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = '#000'
      ctx.fillStyle = str
      ctx.fillRect(0, 0, 1, 1)
      const d = ctx.getImageData(0, 0, 1, 1).data
      out = [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, (d[3] ?? 255) / 255]
    }
    cache.set(str, out)
    return out
  }
  const over = (fg: Rgba | Rgb, bg: Rgb, a: number): Rgb => [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)]
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const lum = (c: Rgb) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
  const ratioOf = (a: Rgb, b: Rgb) => {
    const [hi, lo] = lum(a) > lum(b) ? [a, b] : [b, a]
    return (lum(hi) + 0.05) / (lum(lo) + 0.05)
  }
  const hex = (c: Rgb) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
  const canvasValue = getComputedStyle(root).getPropertyValue('--color-canvas').trim()
  const canvasColor: Rgb = canvasValue === '' ? [255, 255, 255] : (parse(canvasValue).slice(0, 3) as Rgb)

  const backgroundOf = (el: Element): { bg: Rgb; image: boolean } => {
    const layers: Rgba[] = []
    let image = false
    let base: Rgb | null = null
    for (let n: Element | null = el; n !== null && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n)
      if (cs.backgroundImage !== 'none' && n !== document.body && n !== root) image = true
      const c = parse(cs.backgroundColor)
      if (c[3] > 0) {
        if (c[3] >= 0.999) {
          base = [c[0], c[1], c[2]]
          break
        }
        layers.push(c)
      }
    }
    let bg: Rgb = base ?? canvasColor
    for (const c of layers.reverse()) bg = over(c, bg, c[3])
    return { bg, image }
  }
  const opacityOf = (el: Element): number => {
    let o = 1
    for (let n: Element | null = el; n !== null && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity)
    return o
  }
  const dw = root.scrollWidth
  const dh = root.scrollHeight
  const shown = (el: Element, rect: DOMRect): boolean => {
    const cs = getComputedStyle(el)
    if (cs.visibility !== 'visible' || cs.display === 'none') return false
    if (rect.width <= 1 && rect.height <= 1) return false // sr-only
    if (rect.right <= 0 || rect.left >= dw || rect.bottom + window.scrollY <= 0 || rect.top + window.scrollY >= dh) return false
    for (let p = el.parentElement; p !== null && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (s.display === 'none') return false
      if (/(hidden|auto|scroll|clip)/.test(s.overflowX + s.overflowY)) {
        const r = p.getBoundingClientRect()
        if (rect.right <= r.left || rect.left >= r.right || rect.bottom <= r.top || rect.top >= r.bottom) return false
      }
    }
    return true
  }

  const contrast: ContrastScan = { checked: 0, ok: 0, fail: [], ariaHidden: 0, ariaHiddenLow: [], disabled: 0, disabledLow: [], min: 99 }
  for (const el of document.body.querySelectorAll('*')) {
    if (SKIP.has(el.tagName) || el.closest('svg') !== null) continue
    let text: string
    let colorValue: string
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const type = el.getAttribute('type') ?? 'text'
      if (['checkbox', 'radio', 'hidden', 'file', 'range', 'button', 'submit'].includes(type)) continue
      if (el.value !== '') {
        text = el.value
        colorValue = getComputedStyle(el).color
      } else if ((el.getAttribute('placeholder') ?? '') !== '') {
        text = el.getAttribute('placeholder') ?? ''
        colorValue = getComputedStyle(el, '::placeholder').color
      } else continue
    } else {
      if (ownText(el) === '') continue
      text = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.nodeValue ?? '')
        .join(' ')
      colorValue = getComputedStyle(el).color
    }
    const rect = el.getBoundingClientRect()
    if (!shown(el, rect)) continue
    const cs = getComputedStyle(el)
    const { bg, image } = backgroundOf(el)
    const fg = parse(colorValue)
    const op = opacityOf(el)
    const solid = over(fg, bg, fg[3] * op)
    const r = ratioOf(solid, bg)
    const px = parseFloat(cs.fontSize)
    const weight = Number(cs.fontWeight)
    const large = px >= 24 || (px >= 18.66 && weight >= 700)
    const need = large ? 3 : 4.5
    const row: ContrastRow = {
      text: text.replace(/\s+/g, ' ').trim().slice(0, 48),
      el: describe(el),
      fg: hex(solid),
      bg: hex(bg),
      ratio: Math.round(r * 100) / 100,
      need,
      size: `${String(Math.round(px * 10) / 10)}px/${String(weight)}`,
      note: [image ? 'over-image' : '', op < 0.99 ? `opacity ${op.toFixed(2)}` : '', fg[3] < 1 ? `alpha ${fg[3].toFixed(2)}` : ''].filter(Boolean).join(' '),
    }
    if (el.closest('[aria-hidden="true"]') !== null) {
      contrast.ariaHidden++
      if (r < need) contrast.ariaHiddenLow.push(row)
      continue
    }
    if (el.matches(':disabled') || el.closest('[disabled],[aria-disabled="true"]') !== null) {
      contrast.disabled++
      if (r < need) contrast.disabledLow.push(row)
      continue
    }
    contrast.checked++
    contrast.min = Math.min(contrast.min, r)
    if (r < need) contrast.fail.push(row)
    else contrast.ok++
  }
  contrast.min = Math.round(contrast.min * 100) / 100

  return { scrollWidth: root.scrollWidth, clientWidth, offscreen, targets, texts, contrast }
}
