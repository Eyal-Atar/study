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
const RAW_TIME = /(?<![\w.-])\d+(\.\d+)?m?s\b/
const LOOP = /\binfinite\b/

describe('S41 guards: no new dependency', () => {
  // S21 added @sentry/react (error reports), the one dependency since S41.
  it('the dependencies of the web app are exactly the ten it has, and none is a motion library', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>
      devDependencies: Record<string, string>
    }
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@internationalized/date',
      '@sentry/react',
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
    // garden.css, calendar.css and progress.css went with their screens in W04 Task 16.
    expect(names).toContain('ui/motion.css')
    expect(names).toContain('wn/motion.css')
    expect(names).toContain('index.css')
  })

  it('a new stylesheet has no @keyframes and no animation outside the no-preference block', () => {
    const sample = '.x { animation: spin 1s } @keyframes spin { to { rotate: 1turn } }'
    expect(KEYFRAMES.test(outsideSafe(sample))).toBe(true)
    expect(ANIMATION.test(outsideSafe(sample))).toBe(true)
    expect(ANIMATION.test(outsideSafe('.x { animation-name: spin }'))).toBe(true)
    expect(ANIMATION.test(outsideSafe(`${SAFE} { .x { animation: spin 1s } }`))).toBe(false)

    const offenders = CSS.filter((file) => file.name !== 'index.css')
      .filter((file) => KEYFRAMES.test(outsideSafe(file.css)) || ANIMATION.test(outsideSafe(file.css)))
      .map((file) => file.name)
    expect(offenders).toEqual([])
  })

  // A whole name: not part of a longer one (archie-breathe is not inside archie-breathe-bust).
  const token = (word: string) => new RegExp(`(?<![\\w-])${word}(?![\\w-])`)
  const RAW_TIME_G = new RegExp(RAW_TIME.source, 'g')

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

    // the pinned exceptions: exact name token and exact literal, nothing else. Nothing is pinned
    // today; the samples show how a pin would behave.
    const sample: [string, string, string][] = [
      ['wn-breathe', '7s', 'sample'],
      ['wn-hop', '400ms', 'sample'],
    ]
    expect(rawDeclarations(inside('animation: wn-hop 400ms var(--ease-standard) 1'), sample)).toHaveLength(0)
    expect(rawDeclarations(inside('animation: wn-hop 900ms'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: wn-breathe-bust 7s'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: wn-hop 400ms, wn-wave 400ms'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: wn-hop var(--d), wn-wave 400ms'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: wn-hop 400ms, wn-sip max(var(--d), 1s)'), sample)).toHaveLength(1)
    expect(rawDeclarations(inside('animation: wn-hop 400ms cubic-bezier(0.2, 0, 0, 1)'), sample)).toHaveLength(0)

    // wn/motion.css is left out: its durations are the canvas's own values, written as they are there.
    const files = CSS.filter((file) => file.name === 'ui/motion.css')
    expect(files.map((file) => file.name)).toEqual(['ui/motion.css'])
    for (const file of files) expect(rawDeclarations(file.css)).toEqual([])
  })

  // The two files that used it (the XP burst of the calendar and the celebration sheet) went in W04 Task 16.
  it('Element.animate is used nowhere', () => {
    const users = PRODUCT.filter((file) => /\.tsx?$/.test(file.name) && file.text.includes('.animate('))
      .map((file) => file.name)
      .sort()
    expect(PRODUCT.length).toBeGreaterThan(100)
    expect(users).toEqual([])
  })

  it('nothing loops', () => {
    expect(LOOP.test('.a { animation: x 1s infinite }')).toBe(true)
    const loopers = CSS.filter((file) => LOOP.test(file.css)).map((file) => file.name)
    expect(loopers).toEqual([])
    expect(TSX.filter((file) => /animate-(bounce|ping)\b/.test(file.text)).map((file) => file.name)).toEqual([])
    expect(/animate-(bounce|ping)\b/.test('className="animate-ping"')).toBe(true)
  })
})

// S29 Task 8 (bug 22): the gaps the S41 guards left, closed.

// The Tailwind classes of motion (animate-, transition, duration-) in the strings of a .tsx file,
// each with the variants before it (`motion-safe:`, `data-[entering]:`). Comments are not read.
function motionTokens(source: string): { token: string; variants: string; literal: string }[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')
  const found: { token: string; variants: string; literal: string }[] = []
  for (const literal of code.match(/'(?:[^'\\\n]|\\.)*'|"[^"\n]*"|`(?:[^`\\]|\\.)*`/g) ?? []) {
    for (const word of literal.slice(1, -1).split(/\s+/)) {
      const cut = word.lastIndexOf(':')
      const variants = cut === -1 ? '' : word.slice(0, cut)
      const base = word.slice(cut + 1)
      if (/^(animate-[\w-]+|transition(-\S+)?|duration-\S+)$/.test(base)) found.push({ token: word, variants, literal })
    }
  }
  return found
}

// transition-colors and the pulse of Skeleton are allowed (design language, section 8): the global
// reduce rule ends both at once. So is the duration written beside a transition-colors in the same
// string (it only times that colour change), and a string that holds motion-reduce:transition-none
// (the calendar block, the progress ring and chip: it takes its own motion away).
const motionBreaks = (source: string, file = '') =>
  motionTokens(source)
    .filter(({ token }) => !/(^|:)transition-colors$/.test(token) && !(token === 'animate-pulse' && file === 'ui/states.tsx'))
    .filter(({ variants }) => !/\bmotion-(safe|reduce)\b/.test(variants))
    .filter(({ token, literal }) => !(/(^|:)duration-/.test(token) && /(^|[\s'"`:])transition-colors(?=[\s'"`])/.test(literal)))
    // a string that says motion-reduce:transition-none ends its own transition for whoever asked for less
    .filter(({ literal }) => !/\bmotion-reduce:transition-none\b/.test(literal))
    .map(({ token }) => token)

// What stood in the product before this guard, each file with the exact classes it holds, written
// without motion-safe: (the global reduce rule ends them at once). The list may only shrink: a
// class of a new file, or a new class in one of these, is caught. Dialog and the block of the
// calendar are the two exceptions the design language names.
const LEGACY_MOTION: Record<string, string[]> = {
  // One of the two exceptions of the design language (section 8): the sheet and its backdrop; the
  // global reduce rule puts the sheet in its place at once.
  'ui/Dialog.tsx': [
    'transition-opacity',
    'duration-(--duration-slow)',
    'transition-[translate,opacity]',
    'duration-(--duration-spring)',
    'md:duration-(--duration-slow)',
    'data-[exiting]:duration-(--duration-slow)',
  ],
}

describe('S29 guards: a Tailwind motion class carries motion-safe:', () => {
  it('motionBreaks catches a bare class and lets the safe ones pass', () => {
    expect(motionBreaks(`<div className="transition-opacity duration-(--duration-slow)" />`)).toEqual(['transition-opacity', 'duration-(--duration-slow)'])
    expect(motionBreaks(`cx('animate-spin', 'hover:transition-transform')`)).toEqual(['animate-spin', 'hover:transition-transform'])
    expect(motionBreaks(`'motion-safe:transition-opacity motion-safe:duration-(--duration-slow)'`)).toEqual([])
    expect(motionBreaks(`'motion-safe:data-[entering]:animate-in'`)).toEqual([])
    expect(motionBreaks(`'transition-colors hover:transition-colors'`)).toEqual([])
    // a duration beside transition-colors only times that change; beside another transition it is a break
    expect(motionBreaks(`'transition-colors duration-(--duration-fast)'`)).toEqual([])
    expect(motionBreaks(`'transition-opacity duration-(--duration-fast)'`)).toEqual(['transition-opacity', 'duration-(--duration-fast)'])
    expect(motionBreaks(`'duration-(--duration-fast)'`)).toEqual(['duration-(--duration-fast)'])
    // motion-reduce: takes motion away
    expect(motionBreaks(`'motion-safe:transition-transform motion-reduce:transition-none'`)).toEqual([])
    expect(motionBreaks(`'animate-pulse'`, 'ui/states.tsx')).toEqual([])
    expect(motionBreaks(`'animate-pulse'`, 'ui/Other.tsx')).toEqual(['animate-pulse'])
    expect(motionBreaks(`// transition-opacity in a comment\nconst a = 'p-2'`)).toEqual([])
    expect(motionBreaks(`const style = { transitionProperty: 'width' }`)).toEqual([])
  })

  it('no file holds a bare motion class beyond the pinned list', () => {
    const found: Record<string, string[]> = {}
    for (const file of TSX) {
      const breaks = motionBreaks(file.text, file.name)
      if (breaks.length > 0) found[file.name] = breaks
    }
    expect(found).toEqual(LEGACY_MOTION)
  })
})

// Keyframes may move opacity and transform only (translate, scale and rotate are transforms), as the
// design language says. A keyframe that touches another property (width, height, top, color, a
// filter) is caught unless its name is listed with the reason.
const KEYFRAME_OK = /^(opacity|transform|translate|scale|rotate)$/
const KEYFRAME_ALLOWED: [string, string][] = [
  ['wn-draw', 'the check of "done" is drawn into its circle (wn/motion.css, W04), and stroke-dashoffset is the only property that draws a stroke'],
]

function keyframeProperties(css: string): { name: string; property: string }[] {
  const out: { name: string; property: string }[] = []
  const start = /@keyframes\s+([\w-]+)\s*\{/g
  for (let match = start.exec(css); match !== null; match = start.exec(css)) {
    let depth = 1
    let end = start.lastIndex
    for (; end < css.length && depth > 0; end++) {
      if (css[end] === '{') depth++
      else if (css[end] === '}') depth--
    }
    const body = css.slice(start.lastIndex, end - 1)
    // the declarations inside the steps: the text between a step's braces
    for (const block of body.match(/\{[^{}]*\}/g) ?? []) {
      for (const declaration of block.slice(1, -1).split(';')) {
        const property = declaration.split(':')[0]?.trim()
        if (property) out.push({ name: match[1] ?? '', property })
      }
    }
  }
  return out
}

describe('S29 guards: keyframes touch opacity and transform only', () => {
  it('keyframeProperties reads every step and catches a width or a filter', () => {
    const sample = '@keyframes a { from { opacity: 0; transform: none } 50% { width: 1px } to { filter: blur(1px); scale: 2 } } @keyframes b { to { translate: 1px } }'
    const props = keyframeProperties(sample)
    expect(props.filter(({ property }) => !KEYFRAME_OK.test(property))).toEqual([
      { name: 'a', property: 'width' },
      { name: 'a', property: 'filter' },
    ])
    expect(props.filter(({ name }) => name === 'b')).toEqual([{ name: 'b', property: 'translate' }])
    // a keyframe inside a media block is read too
    expect(keyframeProperties('@media (x) { @keyframes c { to { height: 0 } } }')).toEqual([{ name: 'c', property: 'height' }])
  })

  it('every keyframe of the product stays on opacity and transform, or is listed with its reason', () => {
    const found = CSS.flatMap((file) =>
      keyframeProperties(file.css)
        .filter(({ property }) => !KEYFRAME_OK.test(property))
        .filter(({ name }) => !KEYFRAME_ALLOWED.some(([allowed]) => allowed === name))
        .map(({ name, property }) => `${file.name} ${name}: ${property}`),
    )
    expect(found).toEqual([])
    const names = CSS.flatMap((file) => keyframeProperties(file.css).map(({ name }) => name))
    expect(names.length).toBeGreaterThan(10)
    for (const [allowed] of KEYFRAME_ALLOWED) expect(names, allowed).toContain(allowed)
  })
})
