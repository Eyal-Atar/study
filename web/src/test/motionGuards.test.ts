import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MOOD_ART } from '../archie/moods'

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

  it('the illustration folder holds six files: one vector drawing of each mood', () => {
    const moods = ['intentions', 'eureka', 'wisdom', 'flow', 'rest', 'joy']
    const expected = moods.map((mood) => `${mood}.svg`).sort()
    expect(readdirSync(join(SRC, 'assets/archie')).sort()).toEqual(expected)
  })

  // WebKit draws the filtered parts of an <img> at one pixel per point, which blurs them on a
  // phone, and a bitmap inside the file would bring back the blur these drawings replaced.
  it('the drawings are pure vector: no filter, no bitmap, no script', () => {
    for (const file of readdirSync(join(SRC, 'assets/archie'))) {
      const svg = readFileSync(join(SRC, 'assets/archie', file), 'utf8')
      expect(svg, file).not.toMatch(/<filter|<image|<script|<foreignObject|data:/)
    }
  })

  it('each drawing has the size moods.ts says it has', () => {
    for (const [mood, art] of Object.entries(MOOD_ART)) {
      const svg = readFileSync(join(SRC, 'assets/archie', `${mood}.svg`), 'utf8')
      expect(svg, mood).toContain(`viewBox="0 0 ${String(art.width)} ${String(art.height)}"`)
    }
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

  // The animations that already stood in archie.css before S41, each with the one duration
  // literal it has today and why. A declaration is exempt only when it names the animation as a
  // whole token and its literal is exactly the pinned one; a new animation may not join this list.
  const LEGACY_RAW_DURATION: [string, string, string][] = [
    ['archie-sprout', '5.2s', 'the sprout of the flow mood'],
    ['archie-turn', '40s', 'the slow turn of the wisdom mood'],
    ['archie-glow-stone', '2.6s', 'the glow of the stone'],
    ['archie-glow-hand', '2.4s', 'the glow of the hand'],
    ['archie-ink', '6s', 'the ink of the flow mood'],
  ]
  // A whole name: not part of a longer one (archie-breathe is not inside archie-breathe-bust).
  const token = (word: string) => new RegExp(`(?<![\\w-])${word}(?![\\w-])`)
  const RAW_TIME_G = new RegExp(RAW_TIME.source, 'g')

  // archie.css has no no-preference block today (its animations stand outside, and the global
  // reduce rule shortens them), so the whole file is scanned, not only the safe blocks: new code
  // inside a safe block and the pinned old code outside it both fall under the rule.
  // The animations of one declaration's list: its value split on the commas that stand outside
  // parentheses (a calc() or a cubic-bezier() keeps its own).
  const segments = (decl: string) => {
    const value = decl.slice(decl.indexOf(':') + 1)
    const parts: string[] = []
    let depth = 0
    let from = 0
    for (let i = 0; i < value.length; i++) {
      if (value[i] === '(') depth++
      else if (value[i] === ')') depth--
      else if (value[i] === ',' && depth === 0) {
        parts.push(value.slice(from, i))
        from = i + 1
      }
    }
    return [...parts, value.slice(from)]
  }
  // Every animation declaration, a whole one even when it spans lines, that holds a raw literal
  // in an animation of its list that is not pinned: the name and its literal in the same segment.
  const rawDeclarations = (css: string, pinned: [string, string, string][] = []) =>
    (css.match(/animation(?:-duration|-delay)?\s*:[^;{}]*/g) ?? []).filter((decl) =>
      segments(decl).some((segment) => {
        const literals = segment.match(RAW_TIME_G) ?? []
        if (literals.length === 0) return false
        return !pinned.some(([n, time]) => token(n).test(segment) && literals.length === 1 && literals[0] === time)
      }),
    )

  it('a new animation takes its duration from a token, not from a literal', () => {
    const inside = (rule: string) => `${SAFE} { .a { ${rule} } }`
    expect(rawDeclarations(inside('animation: archie-wave 400ms ease-in-out'))).toHaveLength(1)
    expect(rawDeclarations(inside('animation-delay: 240ms'))).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-wave 1.5s'))).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-wave var(--duration-gesture) ease-in-out'))).toHaveLength(0)
    expect(rawDeclarations(inside('animation-delay: calc(var(--duration-breath) * 0.1)'))).toHaveLength(0)
    // a declaration over several lines, and a last one with no semicolon
    expect(rawDeclarations(inside('animation:\n    archie-wave\n    400ms\n    ease-in-out;'))).toHaveLength(1)
    expect(rawDeclarations(`${SAFE} { .a { animation: archie-wave 400ms } }`)).toHaveLength(1)

    // the pinned exceptions: exact name token and exact literal, nothing else. Shown on a list of
    // its own (the hop and the breath as they were pinned before Task 2 gave them tokens), so the
    // samples do not depend on what is still pinned.
    const sample: [string, string, string][] = [
      ['archie-breathe', '7s', 'sample'],
      ['archie-hop', '400ms', 'sample'],
    ]
    expect(rawDeclarations(inside('animation: archie-hop 400ms var(--ease-standard) 1'), sample)).toHaveLength(0)
    expect(rawDeclarations(inside('animation: archie-hop 900ms'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-breathe-bust 7s'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-breathe 7s ease-in-out infinite'), sample)).toHaveLength(0)
    expect(rawDeclarations(inside('animation: archie-hop 400ms, archie-wave 400ms'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation:\n    archie-hop\n    900ms;'), sample)).toHaveLength(1)
    // The pin is tied to its name within each animation of a list: a pinned name in one segment
    // does not cover a literal in another, and the commas inside a calc() do not split.
    expect(rawDeclarations(inside('animation: archie-hop var(--d), archie-wave 400ms'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-wave 400ms, archie-hop var(--d)'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-breathe 7s, archie-hop 400ms'), sample)).toHaveLength(0)
    expect(rawDeclarations(inside('animation: archie-hop 400ms, archie-sip max(var(--d), 1s)'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-hop 400ms cubic-bezier(0.2, 0, 0, 1)'), sample)).toHaveLength(0)

    // Since Task 2 the hop and the breath take their time from tokens: no longer exceptions.
    const pinned = LEGACY_RAW_DURATION
    expect(pinned.map(([n]) => n)).not.toContain('archie-hop')
    expect(pinned.map(([n]) => n)).not.toContain('archie-breathe')
    expect(rawDeclarations(inside('animation: archie-hop 400ms var(--ease-standard) 1'), pinned)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: archie-breathe 7s ease-in-out infinite'), pinned)).toHaveLength(1)

    const files = CSS.filter((file) => ['archie/archie.css', 'ui/motion.css', 'progress/progress.css'].includes(file.name))
    expect(files.map((file) => file.name)).toContain('archie/archie.css')
    expect(files.map((file) => file.name)).toContain('progress/progress.css')
    for (const file of files) expect(rawDeclarations(file.css, pinned)).toEqual([])
  })

  it('every exception to the duration rule still exists, so the list does not outlive the code', () => {
    const archie = CSS.find((file) => file.name === 'archie/archie.css')?.css ?? ''
    const declarations = archie.match(/animation(?:-duration|-delay)?\s*:[^;{}]*/g) ?? []
    for (const [animation, time] of LEGACY_RAW_DURATION) {
      expect(declarations.some((decl) => token(animation).test(decl) && decl.includes(time))).toBe(true)
    }
  })

  it('the gestures of Archi are the first to use --duration-ceremony', () => {
    const archie = CSS.find((file) => file.name === 'archie/archie.css')?.css ?? ''
    expect(archie).toContain('var(--duration-ceremony)')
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
