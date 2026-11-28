import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// S41 (motion): the rules every task of the scope must keep, checked on the source itself so a
// later change cannot bring back what the scope ruled out. Product code means files under src
// without tests. CSS is read as text with comments removed. Each rule that scans text is also
// run on a small violating sample, so it is known to fail when it should.

const SRC = join(process.cwd(), 'src')
const ROOT = process.cwd()

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(path) : [path]
  })
}

const name = (path: string) => relative(SRC, path).split(sep).join('/')
const isTest = (file: string) => /\.test\.tsx?$/.test(file) || file.startsWith('test/')

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '')

const PRODUCT = filesUnder(SRC)
  .map((path) => ({ name: name(path), path }))
  .filter((file) => !isTest(file.name))
  .map((file) => ({ name: file.name, text: readFileSync(file.path, 'utf8') }))

const CSS = PRODUCT.filter((file) => file.name.endsWith('.css')).map((file) => ({
  name: file.name,
  css: stripComments(file.text),
}))
const TSX = PRODUCT.filter((file) => file.name.endsWith('.tsx'))

const SAFE = '@media (prefers-reduced-motion: no-preference)'

// The blocks of `@media (prefers-reduced-motion: no-preference) { ... }`, matched by counting
// braces: [start, end) of each whole block, the at-rule included.
function safeRanges(css: string): [number, number][] {
  const ranges: [number, number][] = []
  let from = 0
  for (;;) {
    const start = css.indexOf(SAFE, from)
    if (start === -1) return ranges
    const open = css.indexOf('{', start)
    if (open === -1) return ranges
    let depth = 0
    let end = open
    for (; end < css.length; end++) {
      if (css[end] === '{') depth++
      else if (css[end] === '}' && --depth === 0) break
    }
    ranges.push([start, end + 1])
    from = end + 1
  }
}

// The CSS that applies to everyone, whatever they asked of the system.
function outsideSafe(css: string): string {
  let out = ''
  let at = 0
  for (const [start, end] of safeRanges(css)) {
    out += css.slice(at, start)
    at = end
  }
  return out + css.slice(at)
}

// The CSS that only runs for whoever did not ask for less motion: the blocks themselves.
function insideSafe(css: string): string {
  return safeRanges(css)
    .map(([start, end]) => css.slice(start, end))
    .join('\n')
}

const KEYFRAMES = /@keyframes\b/
const ANIMATION = /(^|[\s;{])animation(-name)?\s*:/
const NEW_NAMES = ['archie-wave', 'archie-nod', 'archie-sip', 'archie-thought', 'archie-breathe-bust']
const RAW_TIME = /(?<![\w.-])\d+(\.\d+)?m?s\b/
const LOOP = /\binfinite\b/

const linesWith = (text: string, pattern: RegExp) => text.split('\n').filter((line) => pattern.test(line))

describe('S41 guards: no new dependency and no new picture', () => {
  it('the dependencies of the web app are exactly the nine it had, and none is a motion library', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>
      devDependencies: Record<string, string>
    }
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@internationalized/date',
      '@supabase/auth-js',
      '@supabase/storage-js',
      '@tanstack/react-query',
      'lucide-react',
      'react',
      'react-aria-components',
      'react-dom',
      'react-router',
    ])
    const all = [...Object.keys(pkg.dependencies), ...Object.keys(pkg.devDependencies)]
    expect(all.filter((key) => /motion|lottie|rive|gsap|spring|anime|popmotion/.test(key))).toEqual([])
  })

  it('the illustration folder holds the same twelve files: two sizes of the six moods', () => {
    const moods = ['intentions', 'eureka', 'wisdom', 'flow', 'rest', 'joy']
    const expected = moods.flatMap((mood) => [`${mood}-450.webp`, `${mood}-900.webp`]).sort()
    expect(readdirSync(join(SRC, 'assets/archie')).sort()).toEqual(expected)
    expect(expected).toHaveLength(12)
  })
})

describe('S41 guards: motion for whoever did not ask for less', () => {
  it('outsideSafe and insideSafe split by braces, not by pattern', () => {
    const sample = 'a{} @media (prefers-reduced-motion: no-preference) { b { c: d } @keyframes k { to { x: y } } } e{}'
    const out = outsideSafe(sample)
    expect(out).not.toMatch(KEYFRAMES)
    expect(out).toContain('e{}')
    expect(out).toContain('a{}')
    expect(insideSafe(sample)).toMatch(KEYFRAMES)
    expect(insideSafe(sample)).not.toContain('e{}')
    // two blocks, and a reduce block between them stays outside
    const two = `${SAFE} { @keyframes one { to { x: y } } } @media (prefers-reduced-motion: reduce) { f { animation: none } } ${SAFE} { g { animation: two 1s } }`
    expect(outsideSafe(two)).toContain('animation: none')
    expect(outsideSafe(two)).not.toContain('two')
  })

  it('the guard reads the stylesheets it is meant to read', () => {
    const names = CSS.map((file) => file.name)
    expect(names).toContain('garden/garden.css')
    expect(names).toContain('calendar/calendar.css')
    expect(names).toContain('archie/archie.css')
    expect(names).toContain('index.css')
  })

  it('a new stylesheet has no @keyframes and no animation outside the no-preference block', () => {
    const sample = '.x { animation: spin 1s } @keyframes spin { to { rotate: 1turn } }'
    expect(KEYFRAMES.test(outsideSafe(sample))).toBe(true)
    expect(ANIMATION.test(outsideSafe(sample))).toBe(true)
    expect(ANIMATION.test(outsideSafe('.x { animation-name: spin }'))).toBe(true)
    expect(ANIMATION.test(outsideSafe(`${SAFE} { .x { animation: spin 1s } }`))).toBe(false)

    const offenders = CSS.filter((file) => file.name !== 'index.css' && file.name !== 'archie/archie.css')
      .filter((file) => KEYFRAMES.test(outsideSafe(file.css)) || ANIMATION.test(outsideSafe(file.css)))
      .map((file) => file.name)
    expect(offenders).toEqual([])
  })

  it('archie.css keeps the new gestures inside the no-preference block and has no data-pace', () => {
    const archie = CSS.find((file) => file.name === 'archie/archie.css')?.css ?? ''
    expect(archie).not.toBe('')
    const violates = (css: string) => {
      const out = outsideSafe(css)
      const names = NEW_NAMES.join('|')
      const keyframes = new RegExp(`@keyframes\\s+(${names})\\b`).test(out)
      const used = linesWith(out, /animation/).some((line) => NEW_NAMES.some((n) => line.includes(n)))
      return keyframes || used || out.includes('data-pace')
    }
    expect(violates('@keyframes archie-wave { to { rotate: 1deg } }')).toBe(true)
    expect(violates('.a { animation: archie-sip 1s }')).toBe(true)
    expect(violates('.a { animation-name: archie-thought }')).toBe(true)
    expect(violates('.a[data-pace] { color: red }')).toBe(true)
    expect(violates(`${SAFE} { @keyframes archie-wave { to { rotate: 1deg } } .a { animation: archie-sip 1s } }`)).toBe(false)
    expect(violates('.a { --archie-wave: 1; } .archie-wave { color: red }')).toBe(false)
    expect(violates(archie)).toBe(false)
  })

  // The animations that already stood in archie.css before S41, with a duration written out as
  // a literal. Each is left as it was; a new animation may not join this list.
  const LEGACY_RAW_DURATION: [string, string][] = [
    ['archie-breathe', 'the breath of the first drawing, 7s, before the token --duration-breath'],
    ['archie-sprout', 'the sprout of the flow mood, 5.2s'],
    ['archie-turn', 'the slow turn of the wisdom mood, 40s'],
    ['archie-glow-stone', 'the glow of the stone, 2.6s'],
    ['archie-glow-hand', 'the glow of the hand, 2.4s'],
    ['archie-ink', 'the ink of the flow mood, 6s'],
    ['archie-hop', 'the hop, 400ms, before the token --duration-gesture'],
  ]

  it('a new animation takes its duration from a token, not from a literal', () => {
    const rawLines = (css: string, legacy: string[] = []) =>
      linesWith(insideSafe(css), /animation(-duration|-delay)?\s*:/).filter(
        (line) => RAW_TIME.test(line) && !legacy.some((n) => line.includes(n)),
      )
    expect(rawLines(`${SAFE} { .a { animation: archie-wave 400ms ease-in-out } }`)).toHaveLength(1)
    expect(rawLines(`${SAFE} { .a { animation-delay: 240ms } }`)).toHaveLength(1)
    expect(rawLines(`${SAFE} { .a { animation: archie-wave 1.5s } }`)).toHaveLength(1)
    expect(rawLines(`${SAFE} { .a { animation: archie-wave var(--duration-gesture) ease-in-out } }`)).toHaveLength(0)
    expect(rawLines(`${SAFE} { .a { animation-delay: calc(var(--duration-breath) * 0.1) } }`)).toHaveLength(0)

    const legacy = LEGACY_RAW_DURATION.map(([n]) => n)
    const files = CSS.filter((file) => ['archie/archie.css', 'ui/motion.css'].includes(file.name))
    expect(files.map((file) => file.name)).toContain('archie/archie.css')
    for (const file of files) expect(rawLines(file.css, legacy)).toEqual([])
  })

  it('every exception to the duration rule still exists, so the list does not outlive the code', () => {
    const archie = CSS.find((file) => file.name === 'archie/archie.css')?.css ?? ''
    for (const [animation] of LEGACY_RAW_DURATION) expect(archie).toContain(animation)
  })

  it('Element.animate stays in the two files that already use it', () => {
    const users = PRODUCT.filter((file) => /\.tsx?$/.test(file.name) && file.text.includes('.animate('))
      .map((file) => file.name)
      .sort()
    expect(users).toEqual(['calendar/XpBurst.tsx', 'celebrate/CelebrationSheet.tsx'])
  })

  it('a loop belongs to Archi alone', () => {
    expect(LOOP.test('.a { animation: x 1s infinite }')).toBe(true)
    const loopers = CSS.filter((file) => LOOP.test(file.css)).map((file) => file.name)
    expect(loopers).toEqual(['archie/archie.css'])
    expect(TSX.filter((file) => /animate-(bounce|ping)\b/.test(file.text)).map((file) => file.name)).toEqual([])
    expect(/animate-(bounce|ping)\b/.test('className="animate-ping"')).toBe(true)
  })
})
