import { describe, expect, it } from 'vitest'
import type { TargetFact, TextFact } from './inPage.ts'
import { axeVerdict, consoleVerdict, DOCUMENTED_TARGETS, documentedExceptions, offScaleText, overflowOf, smallTargets } from './checks.ts'

const target = (over: Partial<TargetFact>): TargetFact => ({
  desc: 'button.x "Go"',
  w: 44,
  h: 44,
  pseudo: [],
  label: null,
  inline: false,
  disabled: false,
  exception: null,
  ...over,
})
const text = (size: number, family = 'Rubik', weight = 400): TextFact => ({ desc: `p "t${String(size)}"`, size, family, weight, exception: null })

describe('smallTargets', () => {
  it('flags a 40x40 button', () => {
    const { small } = smallTargets([target({ w: 40, h: 40 })])
    expect(small).toHaveLength(1)
    expect(small[0]).toMatchObject({ w: 40, h: 40, disabled: false })
  })

  it('counts a pseudo-element of 44x44 on a 24x24 button as the target', () => {
    expect(smallTargets([target({ w: 24, h: 24, pseudo: [{ w: 44, h: 44 }] })]).small).toHaveLength(0)
  })

  it('counts the label of a 1x1 checkbox', () => {
    expect(smallTargets([target({ w: 1, h: 1, label: { w: 300, h: 48 } })]).small).toHaveLength(0)
  })

  it('takes the larger size on each axis separately', () => {
    const { small } = smallTargets([target({ w: 24, h: 24, pseudo: [{ w: 44, h: 10 }] })])
    expect(small[0]).toMatchObject({ w: 44, h: 24 })
  })

  it('lists an inline link of 20px apart, not as small', () => {
    const result = smallTargets([target({ w: 80, h: 20, inline: true })])
    expect(result.small).toHaveLength(0)
    expect(result.inline).toHaveLength(1)
  })

  it('counts a disabled target and marks it', () => {
    expect(smallTargets([target({ w: 30, h: 30, disabled: true })]).small[0]?.disabled).toBe(true)
  })
})

describe('offScaleText', () => {
  it('flags 13.5px', () => {
    expect(offScaleText([text(13.5)])).toEqual([{ size: 13.5, count: 1, examples: ['p "t13.5"'] }])
  })

  it('accepts the scale and rounds to 0.1px', () => {
    expect(offScaleText([12, 14, 16, 20, 26, 16.04].map((s) => text(s)))).toEqual([])
  })

  it('accepts Amatic SC from 24px and flags it below', () => {
    expect(offScaleText([text(40, 'Amatic SC', 700)])).toEqual([])
    expect(offScaleText([text(20, 'Amatic SC', 700)])).toEqual([])
    expect(offScaleText([text(22, 'Amatic SC', 700)]).map((r) => r.size)).toEqual([22])
  })

  it('accepts the 30px logo only in Amatic SC', () => {
    expect(offScaleText([text(30, 'Amatic SC', 700)])).toEqual([])
    expect(offScaleText([text(30)]).map((r) => r.size)).toEqual([30])
  })

  // The sizes of the new kit (wn.css) are on the scale beside the old five, until W04 removes the old:
  // the thirteen of W03, and the three W04 added (28 heading, 36 title-xs, 88 timer-sm).
  it('accepts the sixteen sizes of the WhatsNext kit', () => {
    expect(offScaleText([12, 13, 14, 15, 16, 17, 18, 19, 20, 28, 36, 44, 52, 64, 88, 112].map((s) => text(s, 'Inter')))).toEqual([])
  })

  it('still flags a size between the steps of the kit', () => {
    expect(offScaleText([11, 21, 24, 32, 48, 96].map((s) => text(s, 'Inter'))).map((r) => r.size)).toEqual([11, 21, 24, 32, 48, 96])
  })

  it('groups by size and keeps three examples', () => {
    const rows = offScaleText([1, 2, 3, 4, 5].map(() => text(11)))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ size: 11, count: 5 })
    expect(rows[0]?.examples).toHaveLength(3)
  })
})

describe('overflowOf', () => {
  it('reports the scroll and its size', () => {
    expect(overflowOf({ scrollWidth: 420, clientWidth: 390, offscreen: ['div.wide'] })).toEqual({ scroll: true, px: 30, elements: ['div.wide'] })
    expect(overflowOf({ scrollWidth: 390, clientWidth: 390, offscreen: [] })).toEqual({ scroll: false, px: 0, elements: [] })
  })
})

describe('consoleVerdict', () => {
  it('allows what an allowConsole pattern matches', () => {
    const verdict = consoleVerdict(['Warning: x', 'boom'], [{ pattern: '^boom$', why: 'expected' }])
    expect(verdict.allowed).toEqual(['boom'])
    expect(verdict.failing).toEqual(['Warning: x'])
  })

  it('fails everything without an allow list', () => {
    expect(consoleVerdict(['a', 'b'], undefined)).toEqual({ allowed: [], failing: ['a', 'b'] })
  })
})

describe('documented exceptions (S58)', () => {
  const timer = (): TextFact => ({ ...text(44, 'Rubik', 600), exception: 'timer' })

  it('offScaleText skips a size marked as a documented exception', () => {
    expect(offScaleText([timer()])).toEqual([])
  })

  // Since W03 44px is also a size of the new kit (title-sm), and since W04 so is the stepper's 36px
  // (title-xs): without the mark both are on the scale. The wrong size and the unknown name below
  // still show that a mark alone does not excuse a size.
  it('the timer size without the mark is the title-sm of the new kit', () => {
    expect(offScaleText([text(44, 'Rubik', 600)])).toEqual([])
  })

  it('documentedExceptions groups the marked texts by size', () => {
    expect(documentedExceptions([timer(), text(13.5), text(44)])).toEqual([{ size: 44, count: 1, examples: ['p "t44"'], name: 'timer' }])
    expect(documentedExceptions([text(13.5)])).toEqual([])
  })

  it('the stepper number (36px) is a documented exception, and 36px without the mark is the title-xs of the new kit', () => {
    const stepper: TextFact = { ...text(36, 'Rubik', 700), exception: 'stepper' }
    expect(offScaleText([stepper])).toEqual([])
    expect(documentedExceptions([stepper])).toEqual([{ size: 36, count: 1, examples: ['p "t36"'], name: 'stepper' }])
    expect(offScaleText([text(36, 'Rubik', 700)])).toEqual([])
  })

  it('a marked element whose size is not the documented one is off-scale, and not documented', () => {
    const wrong: TextFact = { ...text(30, 'Rubik', 600), exception: 'timer' }
    expect(offScaleText([wrong]).map((r) => r.size)).toEqual([30])
    expect(documentedExceptions([wrong])).toEqual([])
  })

  it('a marked element with an unknown name is off-scale, and not documented', () => {
    const unknown: TextFact = { ...text(30, 'Rubik', 600), exception: 'banner' }
    expect(offScaleText([unknown]).map((r) => r.size)).toEqual([30])
    expect(documentedExceptions([unknown])).toEqual([])
  })
})

describe('documented touch targets (S58)', () => {
  it('skips a small target marked with a documented name and lists it apart, with the name', () => {
    const result = smallTargets([target({ desc: 'span "dd"', w: 24, h: 24, exception: 'date-segment' })])
    expect(result.small).toEqual([])
    expect(result.documented).toEqual([{ desc: 'span "dd"', w: 24, h: 24, disabled: false, name: 'date-segment' }])
  })

  it('a small target marked with an unknown name is still small, and not documented', () => {
    const result = smallTargets([target({ w: 24, h: 24, exception: 'banner' })])
    expect(result.small).toHaveLength(1)
    expect(result.documented).toEqual([])
  })

  it('a marked target below the floor of its name is still small, and not documented', () => {
    const result = smallTargets([
      target({ w: 24, h: 20, exception: 'date-segment' }),
      target({ w: 28, h: 44, exception: 'week-painter-cell' }),
      target({ w: 40, h: 36, exception: 'week-painter-cell' }),
    ])
    expect(result.small).toHaveLength(3)
    expect(result.documented).toEqual([])
  })

  it('the block exceptions follow the product minimum: 13px passes, 12px is small', () => {
    expect(smallTargets([target({ w: 200, h: 13, exception: 'short-block' })]).documented).toHaveLength(1)
    expect(smallTargets([target({ w: 200, h: 12, exception: 'short-block' })]).small).toHaveLength(1)
    expect(smallTargets([target({ w: 24, h: 18, exception: 'block-check-reach' })]).documented).toHaveLength(1)
    expect(smallTargets([target({ w: 24, h: 17, exception: 'block-check-reach' })]).small).toHaveLength(1)
  })

  it('a marked target at its floor is documented', () => {
    expect(smallTargets([target({ w: 32, h: 44, exception: 'week-painter-cell' })]).documented).toHaveLength(1)
    expect(smallTargets([target({ w: 1, h: 1, exception: 'dialog-dismiss' })]).documented).toHaveLength(1)
  })

  it('a hidden input is not an exception any more: its label is the target', () => {
    expect(Object.keys(DOCUMENTED_TARGETS)).not.toContain('hidden-input')
    expect(smallTargets([target({ w: 13, h: 13, label: { w: 300, h: 48 }, exception: null })]).small).toHaveLength(0)
    expect(smallTargets([target({ w: 13, h: 13, label: { w: 300, h: 30 } })]).small).toHaveLength(1)
  })

  it('a marked target of 44px is neither small nor documented', () => {
    expect(smallTargets([target({ exception: 'date-segment' })]).documented).toEqual([])
  })

  it('names every exception of the touch-target table in design-language section 12', () => {
    expect(Object.keys(DOCUMENTED_TARGETS).sort()).toEqual(['block-check-reach', 'date-segment', 'dialog-dismiss', 'short-block', 'week-painter-cell'])
  })
})

describe('axeVerdict', () => {
  const f = (rule: string, targets: string[]) => ({ rule, impact: 'serious', help: 'h', count: targets.length, targets })

  it('fails everything without an allow list', () => {
    const found = [f('label', ['.a'])]
    expect(axeVerdict(found, undefined)).toEqual({ failing: found, allowed: [] })
  })

  it('allows only the rule the scene allowed', () => {
    const v = axeVerdict([f('label', ['.a']), f('button-name', ['.b'])], [{ rule: 'label', why: 'w' }])
    expect(v.allowed.map((x) => x.rule)).toEqual(['label'])
    expect(v.failing.map((x) => x.rule)).toEqual(['button-name'])
  })

  it('splits a violation by target, per element', () => {
    const v = axeVerdict([f('color-contrast', ['.chip .a', '.x', '.y'])], [{ rule: 'color-contrast', why: 'w', target: '.chip' }])
    expect(v.allowed).toHaveLength(1)
    expect(v.allowed[0]).toMatchObject({ count: 1, targets: ['.chip .a'] })
    expect(v.failing).toHaveLength(1)
    expect(v.failing[0]).toMatchObject({ count: 2, targets: ['.x', '.y'] })
  })

  // S29 Task 3 review: a target is a whole token of the selector, never a piece of a longer class name.
  it('matches a target only on the bounds of a token: .px-1 is not .px-10 or .px-1\\:x', () => {
    const allow = [{ rule: 'r', why: 'w', target: '.px-1' }]
    const v = axeVerdict([f('r', ['.px-10', '.card .px-12', '.px-1\\:x', '.px-1', 'header > .px-1.flex', '.a.px-1[aria-label="x"]', 'x.px-1'])], allow)
    expect(v.allowed[0]?.targets).toEqual(['.px-1', 'header > .px-1.flex', '.a.px-1[aria-label="x"]', 'x.px-1'])
    expect(v.failing[0]?.targets).toEqual(['.px-10', '.card .px-12', '.px-1\\:x'])
  })

  it('a target that names a tag or an attribute is bounded on both sides too', () => {
    const v = axeVerdict([f('r', ['header a', 'theader a', '[aria-label="a"]', '[aria-label="ab"]'])], [
      { rule: 'r', why: 'w', target: 'header' },
      { rule: 'r', why: 'w', target: '[aria-label="a"]' },
    ])
    expect(v.allowed[0]?.targets).toEqual(['header a', '[aria-label="a"]'])
    expect(v.failing[0]?.targets).toEqual(['theader a', '[aria-label="ab"]'])
  })

  it('an exact target covers only a selector that is the target itself', () => {
    const v = axeVerdict([f('r', ['.px-1', 'header > .px-1', '.px-1.flex'])], [{ rule: 'r', why: 'w', target: '.px-1', exact: true }])
    expect(v.allowed[0]?.targets).toEqual(['.px-1'])
    expect(v.failing[0]?.targets).toEqual(['header > .px-1', '.px-1.flex'])
  })
})
