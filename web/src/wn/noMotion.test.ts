// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The kit does not move (design-language section 6), with one exception since W04: the motion of
// "done", which lives in motion.css alone. Every rule there that moves sits inside
// @media (prefers-reduced-motion: no-preference), so a student who asked for less motion gets none.

const DIR = join(process.cwd(), 'src/wn')
const MOTION_FILE = 'motion.css'
const MOTION = /transition|animate-|duration-|@keyframes|animation/

const files = readdirSync(DIR, { recursive: true, encoding: 'utf8' }).filter(
  (name) => /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name),
)

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

/** Splits a stylesheet into the bodies of the top-level blocks whose prelude matches, and everything else. */
function splitBlocks(css: string, prelude: RegExp): { inside: string[]; outside: string } {
  const inside: string[] = []
  let outside = ''
  let at = 0
  while (at < css.length) {
    const open = css.indexOf('{', at)
    if (open === -1) {
      outside += css.slice(at)
      break
    }
    let depth = 1
    let close = open + 1
    while (close < css.length && depth > 0) {
      if (css[close] === '{') depth += 1
      else if (css[close] === '}') depth -= 1
      close += 1
    }
    const head = css.slice(at, open)
    if (prelude.test(head)) inside.push(css.slice(open + 1, close - 1))
    else outside += css.slice(at, close)
    at = close
  }
  return { inside, outside }
}

const NO_PREFERENCE = /@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*$/

describe('the kit has no motion outside motion.css', () => {
  it('the pattern catches each of the five', () => {
    for (const sample of ['transition-opacity', 'animate-spin', 'duration-150', '@keyframes pop', 'animation: pop 1s']) {
      expect(MOTION.test(sample), sample).toBe(true)
    }
    expect(MOTION.test('inline-flex rounded-full opacity-85')).toBe(false)
  })

  it('reads the kit, not an empty folder', () => {
    expect(files).toEqual(
      expect.arrayContaining(['wn.css', MOTION_FILE, 'surfaces.ts', 'Surface.tsx', 'Pressable.tsx', 'PrimaryButton.tsx']),
    )
  })

  it.each(files.filter((name) => name !== MOTION_FILE))('%s has none', (name) => {
    const hits = readFileSync(join(DIR, name), 'utf8')
      .split('\n')
      .flatMap((line, index) => (MOTION.test(line) ? [`${String(index + 1)}: ${line.trim()}`] : []))
    expect(hits).toEqual([])
  })
})

describe('the splitter', () => {
  const css = '@media (prefers-reduced-motion: no-preference) { .a { animation: a 1s } @keyframes a { to { opacity: 0 } } }\n.b { animation: b 1s }'

  it('takes the whole block, nested braces included, and leaves the rest', () => {
    const { inside, outside } = splitBlocks(css, NO_PREFERENCE)
    expect(inside).toHaveLength(1)
    expect(inside[0]).toContain('@keyframes a { to { opacity: 0 } }')
    expect(outside.trim()).toBe('.b { animation: b 1s }')
    // So a rule that moves outside the block is caught.
    expect(MOTION.test(outside)).toBe(true)
  })

  it('does not take the block of reduce for the one of no-preference', () => {
    const { inside } = splitBlocks('@media (prefers-reduced-motion: reduce) { .a { animation: a 1s } }', NO_PREFERENCE)
    expect(inside).toEqual([])
  })
})

describe('motion.css', () => {
  const css = withoutComments(readFileSync(join(DIR, MOTION_FILE), 'utf8'))
  const { inside, outside } = splitBlocks(css, NO_PREFERENCE)
  const safe = inside.join('\n')
  const flat = (text: string) => text.replace(/\s+/g, ' ')

  it('moves only inside prefers-reduced-motion: no-preference', () => {
    expect(inside.length).toBeGreaterThan(0)
    expect(MOTION.test(safe)).toBe(true)
    expect(outside.split('\n').filter((line) => MOTION.test(line))).toEqual([])
  })

  it('has the four keyframes of the done screen, in the values of the canvas', () => {
    const text = flat(safe)
    expect(text).toContain('@keyframes wn-pop { 0% { transform: scale(0); } 60% { transform: scale(1.18); } 100% { transform: scale(1); } }')
    expect(text).toContain('@keyframes wn-draw { from { stroke-dashoffset: 30; } to { stroke-dashoffset: 0; } }')
    expect(text).toContain(
      '@keyframes wn-fly { 0% { transform: translate(0, 0) scale(0.4); opacity: 1; } 70% { opacity: 1; } 100% { transform: translate(var(--x), var(--y)) scale(1); opacity: 0; } }',
    )
    expect(text).toContain('@keyframes wn-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }')
    expect(safe.match(/@keyframes/g)).toHaveLength(4)
  })

  it('has the four classes, in the timings of the canvas', () => {
    const text = flat(safe)
    // The circle of the check starts at once; the circle of today in the row of the week waits (--delay).
    expect(text).toContain('.wn-pop { animation: wn-pop 0.5s var(--delay, 0s) cubic-bezier(0.3, 1.4, 0.5, 1) both; }')
    expect(text).toContain('.wn-draw { stroke-dasharray: 30; animation: wn-draw 0.35s 0.3s ease-out both; }')
    expect(text).toContain('.wn-fly { animation: wn-fly var(--d, 0.7s) var(--delay, 0.15s) cubic-bezier(0.2, 0.7, 0.3, 1) both; }')
    expect(text).toContain('.wn-rise { animation: wn-rise 0.45s var(--delay, 0.25s) ease-out both; }')
  })

  // The flying shapes end at opacity 0. With no motion they would stay where they were put, so they are hidden.
  it('hides the flying shapes for a student who asked for less motion, and does nothing else there', () => {
    const reduce = splitBlocks(outside, /@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)\s*$/)
    expect(reduce.inside.map((body) => flat(body).trim())).toEqual(['.wn-fly { opacity: 0; }'])
    expect(reduce.outside.trim()).toBe('')
  })

  it('has no infinite loop: the motion of done plays once', () => {
    expect(css).not.toMatch(/infinite/)
  })
})
