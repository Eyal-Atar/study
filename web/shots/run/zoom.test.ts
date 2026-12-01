import { describe, expect, it } from 'vitest'
import { actProblem, sheetOutsidePx, zoomVerdict, type ZoomFacts } from './zoom.ts'

// A phone at 390x844 with nothing past its edges.
const facts = (over: Partial<ZoomFacts> = {}): ZoomFacts => ({
  scrollWidth: 390,
  clientWidth: 390,
  clientHeight: 844,
  offscreen: [],
  sheets: [],
  ...over,
})
const sheet = (top: number, bottom: number, left = 0, right = 390) => ({ desc: 'div [data-sheet]', top, bottom, left, right })

describe('sheetOutsidePx', () => {
  it('is 0 for a sheet inside the window', () => {
    expect(sheetOutsidePx(sheet(300, 844), 390, 844)).toBe(0)
  })

  it('is the largest part outside on any side', () => {
    expect(sheetOutsidePx(sheet(300, 884), 390, 844)).toBe(40)
    expect(sheetOutsidePx(sheet(-12, 800, -3, 400), 390, 844)).toBe(12)
  })
})

describe('zoomVerdict', () => {
  it('passes a page with no overflow and a sheet inside the window', () => {
    expect(zoomVerdict(facts({ sheets: [sheet(300, 844)] }))).toEqual({
      overflowPx: 0,
      sheetOutsidePx: 0,
      offscreen: [],
      sheetsOutside: [],
      actError: null,
      allowed: null,
      failing: false,
    })
  })

  it('fails a scene whose act could not run at 200%, and allowZoom without a target covers it', () => {
    expect(zoomVerdict(facts(), undefined, 'the Done button is covered')).toMatchObject({ actError: 'the Done button is covered', failing: true })
    expect(zoomVerdict(facts(), { why: 'x' }, 'covered')).toMatchObject({ allowed: 'x', failing: false })
    expect(zoomVerdict(facts(), { why: 'x', target: '.grid' }, 'covered').failing).toBe(true)
  })

  it('measures a sheet 40px of which is below the window', () => {
    const verdict = zoomVerdict(facts({ sheets: [sheet(300, 884)] }))
    expect(verdict.sheetOutsidePx).toBe(40)
    expect(verdict.sheetsOutside).toEqual(['div [data-sheet] top 300 bottom 884'])
    expect(verdict.failing).toBe(true)
  })

  it('takes the worst of several sheets', () => {
    expect(zoomVerdict(facts({ sheets: [sheet(300, 850), sheet(300, 900)] })).sheetOutsidePx).toBe(56)
  })

  it('measures the horizontal overflow as overflowOf does', () => {
    const verdict = zoomVerdict(facts({ scrollWidth: 402, offscreen: ['div.row left 0 right 402'] }))
    expect(verdict).toMatchObject({ overflowPx: 12, offscreen: ['div.row left 0 right 402'], failing: true })
  })

  it('does not fail a scene with allowZoom, and records why', () => {
    const verdict = zoomVerdict(facts({ scrollWidth: 402, offscreen: ['div.row left 0 right 402'] }), { why: 'the week grid scrolls' })
    expect(verdict).toMatchObject({ overflowPx: 12, allowed: 'the week grid scrolls', failing: false })
  })

  it('allows with a target only when every element outside holds it', () => {
    const one = facts({ scrollWidth: 402, offscreen: ['div.week-grid.flex left 0 right 402'] })
    expect(zoomVerdict(one, { why: 'grid', target: '.week-grid' })).toMatchObject({ allowed: 'grid', failing: false })
  })

  it('still fails with a target when another element is outside too', () => {
    const two = facts({ scrollWidth: 402, offscreen: ['div.week-grid left 0 right 402', 'button.save left 300 right 400'] })
    expect(zoomVerdict(two, { why: 'grid', target: '.week-grid' })).toMatchObject({ allowed: null, failing: true })
  })

  it('matches a target as a whole token', () => {
    const near = facts({ scrollWidth: 402, offscreen: ['div.week-grid-x left 0 right 402'] })
    expect(zoomVerdict(near, { why: 'grid', target: '.week-grid' }).failing).toBe(true)
  })

  it('does not cover a sheet outside the window by a target the sheet does not hold', () => {
    const out = facts({ sheets: [sheet(300, 884)] })
    expect(zoomVerdict(out, { why: 'grid', target: '.week-grid' }).failing).toBe(true)
    expect(zoomVerdict(out, { why: 'tall sheet', target: '[data-sheet]' }).failing).toBe(false)
  })

  it('records nothing as allowed on a clean page, even with allowZoom', () => {
    expect(zoomVerdict(facts(), { why: 'x' })).toMatchObject({ allowed: null, failing: false })
  })
})

describe('actProblem', () => {
  it('keeps the first line of a Playwright error and the element that took the click', () => {
    const message = [
      'elementHandle.click: Timeout 30000ms exceeded.',
      'Call log:',
      '  - attempting click action',
      '    - <div data-date="2026-11-24" class="relative">…</div> from <div>…</div> subtree intercepts pointer events',
      '  - retrying click action',
      '    - <div data-date="2026-11-24" class="relative">…</div> from <div>…</div> subtree intercepts pointer events',
    ].join('\n')
    expect(actProblem(message)).toBe('elementHandle.click: Timeout 30000ms exceeded. <div data-date="2026-11-24" class="relative">…</div> from <div>…</div> subtree intercepts pointer events')
  })

  it('keeps a one-line error as it is', () => {
    expect(actProblem('no "Defer" in [role=dialog] button')).toBe('no "Defer" in [role=dialog] button')
  })
})
