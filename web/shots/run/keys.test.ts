import { describe, expect, it } from 'vitest'
import { keysVerdict, type KeyCandidate, type KeyStop, type KeysWalk } from './keys.ts'

const RING_OFF = '[["none","0px","","none"]]'
const RING_ON = '[["none","0px","","rgb(0, 0, 0) 0px 0px 0px 2px"]]'

let nextId = 1
const stop = (desc: string, over: Partial<KeyStop> = {}): KeyStop => ({
  id: nextId++,
  kind: 'element',
  desc,
  rect: { x: 10, y: 10, w: 100, h: 44 },
  inDialog: false,
  group: null,
  focused: RING_ON,
  rest: RING_OFF,
  ...over,
})
const body = (): KeyStop => stop('body', { id: 0, kind: 'body', rect: { x: 0, y: 0, w: 390, h: 844 }, focused: RING_OFF, rest: RING_OFF })
// firstTab: by default the first element stop, as on a page whose walk starts at its top.
const walk = (stops: KeyStop[], over: Partial<KeysWalk> = {}): KeysWalk => ({
  stops,
  firstTab: stops.find((s) => s.kind === 'element')?.id ?? null,
  closed: true,
  dialogOpen: false,
  viewport: { w: 390, h: 844 },
  candidates: [],
  ...over,
})
const candidate = (s: KeyStop | { id: number; desc: string; group?: number | null }): KeyCandidate => ({ id: s.id, desc: s.desc, group: s.group ?? null })

describe('keysVerdict', () => {
  it('is clean for a walk with a ring on every stop that ends in the browser window', () => {
    const a = stop('a.link "Home"')
    const b = stop('button "Save"')
    expect(keysVerdict(walk([a, b, body()], { candidates: [candidate(a), candidate(b)] }))).toEqual({ failing: [], unreached: [], allowed: [], ringUnknown: 0 })
  })

  it('finds focus lost on body in the middle of the walk', () => {
    const { failing } = keysVerdict(walk([stop('a "x"'), body(), stop('button "y"'), body()]))
    expect(failing).toEqual([{ kind: 'lost', stop: 2, desc: 'body' }])
  })

  it('counts an empty activeElement in the middle as lost too', () => {
    const none = stop('(none)', { id: 0, kind: 'none', focused: RING_OFF })
    expect(keysVerdict(walk([stop('a "x"'), none, stop('button "y"'), body()])).failing.map((f) => f.kind)).toEqual(['lost'])
  })

  it('does not count body when it is only the last stop of a closed walk', () => {
    expect(keysVerdict(walk([stop('a "x"'), body()])).failing).toEqual([])
  })

  it('does not count the one body of a walk that began in the middle of the page', () => {
    const skip = stop('a "Skip to content"')
    expect(keysVerdict(walk([stop('button "Download"'), body(), skip], { firstTab: skip.id })).failing).toEqual([])
  })

  it('counts a body that the start of the page does not follow', () => {
    const skip = stop('a "Skip to content"')
    const { failing } = keysVerdict(walk([skip, stop('button "Save"'), body(), stop('button "Next"'), body()], { firstTab: skip.id }))
    expect(failing).toEqual([{ kind: 'lost', stop: 3, desc: 'body' }])
  })

  it('does not count the one body of a page with nothing to focus (a loading screen)', () => {
    expect(keysVerdict(walk([body()], { firstTab: null })).failing).toEqual([])
  })

  it('counts every body when the page has no first stop it knows', () => {
    expect(keysVerdict(walk([stop('a "x"'), body()], { firstTab: null })).failing.map((f) => f.kind)).toEqual(['lost'])
  })

  it('counts every body when a modal dialog holds the focus: there is no way out to the window', () => {
    const { failing } = keysVerdict(walk([stop('button "Save"', { inDialog: true }), body()], { dialogOpen: true }))
    expect(failing).toEqual([{ kind: 'lost', stop: 2, desc: 'body' }])
  })

  it('counts a body at the end when the walk never came back to its first stop', () => {
    expect(keysVerdict(walk([stop('a "x"'), body()], { closed: false })).failing.map((f) => f.kind)).toEqual(['lost'])
  })

  it('finds a stop of size 0 and one wholly outside the window', () => {
    const { failing } = keysVerdict(walk([stop('button.zero', { rect: { x: 5, y: 5, w: 0, h: 0 } }), stop('a.skip', { rect: { x: -200, y: 0, w: 100, h: 20 } }), stop('button.below', { rect: { x: 0, y: 900, w: 100, h: 44 } })]))
    expect(failing.map((f) => [f.kind, f.stop])).toEqual([
      ['hidden', 1],
      ['hidden', 2],
      ['hidden', 3],
    ])
  })

  it('does not call a stop partly in the window hidden', () => {
    expect(keysVerdict(walk([stop('button.edge', { rect: { x: 350, y: 820, w: 100, h: 44 } })])).failing).toEqual([])
  })

  it('finds a stop whose ring is the same focused and at rest', () => {
    const { failing } = keysVerdict(walk([stop('button.plain "Go"', { focused: RING_OFF })]))
    expect(failing).toEqual([{ kind: 'noRing', stop: 1, desc: 'button.plain "Go"' }])
  })

  it('does not judge a ring it never saw at rest, and counts it', () => {
    const verdict = keysVerdict(walk([stop('button "Go"', { focused: RING_OFF, rest: null })]))
    expect(verdict.failing).toEqual([])
    expect(verdict.ringUnknown).toBe(1)
  })

  it('finds a stop outside an open dialog', () => {
    const inside = stop('button "Cancel"', { inDialog: true })
    const outside = stop('a "Calendar"')
    const { failing } = keysVerdict(walk([inside, outside], { dialogOpen: true }))
    expect(failing).toEqual([{ kind: 'escaped', stop: 2, desc: 'a "Calendar"' }])
  })

  it('does not judge escape when no dialog is open', () => {
    expect(keysVerdict(walk([stop('a "Calendar"')], { dialogOpen: false })).failing).toEqual([])
  })

  it('does not call a radiogroup member that was not a stop unreached when another member was', () => {
    const picked = stop('input [type=radio] "Easy"', { group: 7 })
    const other = { id: 99, desc: 'input [type=radio] "Hard"', group: 7 }
    expect(keysVerdict(walk([picked], { candidates: [candidate(picked), candidate(other)] })).unreached).toEqual([])
  })

  it('reports a plain button that was not a stop as unreached, and does not fail on it', () => {
    const a = stop('a "Home"')
    const missed = { id: 98, desc: 'button.lost "Delete"' }
    const verdict = keysVerdict(walk([a], { candidates: [candidate(a), candidate(missed)] }))
    expect(verdict.unreached).toEqual([{ kind: 'unreached', stop: null, desc: 'button.lost "Delete"' }])
    expect(verdict.failing).toEqual([])
  })

  it('reports a group member as unreached when no member of its group was a stop', () => {
    const missed = { id: 97, desc: 'button [role=tab] "Week"', group: 3 }
    expect(keysVerdict(walk([stop('a "x"')], { candidates: [candidate(missed)] })).unreached).toHaveLength(1)
  })

  it('lets allowKeys without a target pass the whole scene', () => {
    const verdict = keysVerdict(walk([stop('button "Go"', { focused: RING_OFF }), body(), stop('a'), body()]), [{ why: 'S29 Task 7' }])
    expect(verdict.failing).toEqual([])
    expect(verdict.allowed).toEqual([
      { kind: 'noRing', stop: 1, desc: 'button "Go"', why: 'S29 Task 7' },
      { kind: 'lost', stop: 2, desc: 'body', why: 'S29 Task 7' },
    ])
  })

  it('lets allowKeys with a target pass only the stops whose description holds it as a token', () => {
    const verdict = keysVerdict(
      walk([stop('div.cell.week-cell "Mon"', { focused: RING_OFF }), stop('div.week-cell-x "Tue"', { focused: RING_OFF }), stop('button "Save"', { focused: RING_OFF })]),
      [{ why: 'the painter draws its own ring', target: '.week-cell' }],
    )
    expect(verdict.allowed.map((f) => f.stop)).toEqual([1])
    expect(verdict.failing.map((f) => f.stop)).toEqual([2, 3])
  })
})
