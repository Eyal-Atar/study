import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// The rules of WhatsNext's voice (docs/design/design-language.md, section 8) and of its source,
// checked on the source itself, so a later scope cannot bring back what was removed:
// 1. Hebrew belongs to the Hebrew dictionary, the tests and sample user content; the old screens' text is English;
// 2. no emoji anywhere: an icon is a component of ui/icons;
// 3. the product speaks in the first person: no string of an English dictionary names Archi, or says
//    "the app will" or "the system has";
// 4. no file points at a document that was deleted in the pivot.

const SRC = join(process.cwd(), 'src')

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return filesUnder(path)
    return /\.(ts|tsx|css)$/.test(entry.name) ? [path] : []
  })
}

const SHOTS = join(process.cwd(), 'shots')

const name = (path: string) => relative(SRC, path).split(sep).join('/')
const FILES = filesUnder(SRC).map((path) => ({ name: name(path), text: readFileSync(path, 'utf8') }))

// The screenshot machine lives beside src: its files are read by the guards that name both folders.
const SHOTS_FILES = filesUnder(SHOTS).map((path) => ({
  name: `shots/${relative(SHOTS, path).split(sep).join('/')}`,
  text: readFileSync(path, 'utf8'),
}))

// Where Hebrew may appear: user content is in the user's language, so the tests and the sample
// data that stand for it keep theirs. Product text never does.
const SAMPLE_USER_CONTENT = new Set(['dev/sampleContent.ts'])
const mayHoldHebrew = (file: string) =>
  /\.test\.tsx?$/.test(file) ||
  file.startsWith('test/') ||
  SAMPLE_USER_CONTENT.has(file) ||
  /^i18n\/dict\/he[A-Za-z]*\.ts$/.test(file)

const HEBREW = /[֐-׿יִ-ﭏ]/
// Every pictograph, the dingbats (the check mark and the cross among them), the miscellaneous
// symbols, and the selector that turns a plain character into an emoji.
const EMOJI = /[\p{Extended_Pictographic}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F000}-\u{1FAFF}]|\u{FE0F}/u
function linesWith(text: string, pattern: RegExp): string[] {
  return text
    .split('\n')
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => pattern.test(line))
    .map(({ line, number }) => `${String(number)}: ${line.trim().slice(0, 80)}`)
}

function offenders(pattern: RegExp, skip: (file: string) => boolean = () => false): string[] {
  return FILES.filter((file) => !skip(file.name)).flatMap((file) =>
    linesWith(file.text, pattern).map((line) => `${file.name}:${line}`),
  )
}

describe('the language rules of the source', () => {
  it('has no Hebrew letter outside the Hebrew dictionary, tests and sample user content', () => {
    expect(offenders(HEBREW, mayHoldHebrew)).toEqual([])
  })

  it('the Hebrew allowance is the Hebrew dictionary alone', () => {
    expect(mayHoldHebrew('i18n/dict/he.ts')).toBe(true)
    for (const file of ['i18n/dict/en.ts', 'i18n/en.ts', 'wn/PrimaryButton.tsx', 'i18n/dict/index.ts', 'i18n/hebrew.ts']) {
      expect(mayHoldHebrew(file), file).toBe(false)
    }
  })

  it('has no emoji, in code, text, comments or tests', () => {
    // This file names the ranges as escapes, never as characters.
    expect(offenders(EMOJI)).toEqual([])
  })

  it('no source file names the product StudyFlow', () => {
    expect(offenders(/StudyFlow/, (file) => file === 'test/sourceGuards.test.ts')).toEqual([])
  })

  it('no string of an English dictionary names Archi: the character is gone', () => {
    const texts = FILES.filter((file) => /^i18n\/(dict\/)?en[A-Za-z]*\.ts$/.test(file.name))
    expect(texts.map((file) => file.name)).toEqual(
      expect.arrayContaining(['i18n/en.ts', 'i18n/enCrash.ts', 'i18n/enPwa.ts', 'i18n/enControls.ts', 'i18n/enEntry.ts', 'i18n/dict/en.ts']),
    )
    for (const file of texts) {
      // The texts alone: a comment may tell the history.
      const strings = file.text.replace(/^\s*\/\/.*$/gm, '')
      expect(linesWith(strings, /\bArchie?\b/), file.name).toEqual([])
    }
  })

  // The first person: I speak, so no sentence has "the app" or "the system" as the one who acts.
  // The old dictionaries (i18n/en*.ts) and the new one (i18n/dict/en.ts) are both read.
  const THIRD_PERSON = /\bthe (app|system) (will|has|can)\b/i
  it('no string of an English dictionary says "the app will" or "the system has": I speak', () => {
    const texts = FILES.filter((file) => /^i18n\/(dict\/)?en[A-Za-z]*\.ts$/.test(file.name))
    expect(texts.map((file) => file.name)).toEqual(expect.arrayContaining(['i18n/en.ts', 'i18n/dict/en.ts']))
    for (const file of texts) {
      const strings = file.text.replace(/^\s*\/\/.*$/gm, '')
      expect(linesWith(strings, THIRD_PERSON), file.name).toEqual([])
    }
  })

  it('the third-person pattern catches what it is for', () => {
    expect(THIRD_PERSON.test('The app will build your plan')).toBe(true)
    expect(THIRD_PERSON.test('the system has moved it')).toBe(true)
    expect(THIRD_PERSON.test('the app can help')).toBe(true)
    expect(THIRD_PERSON.test('I will build your plan')).toBe(false)
    expect(THIRD_PERSON.test('open the app when you are ready')).toBe(false)
  })

  // The documents of the Archi era were deleted in the pivot (W01): a comment or a test name that points
  // at one points at nothing. The pieces are joined so that this file is not its own offender.
  it('no file of src or shots names a document that was deleted in the pivot', () => {
    const gone = [['archi', 'voice.md'].join('-'), ['all-screens', 'mockup'].join(' '), ['section', '12'].join(' ')]
    const self = (file: string) => file === 'test/sourceGuards.test.ts'
    expect(SHOTS_FILES.map((file) => file.name)).toContain('shots/run/checks.ts')
    for (const phrase of gone) {
      const pattern = new RegExp(phrase.replace(/[.]/g, '\\.'))
      expect(offenders(pattern, self), phrase).toEqual([])
      const inShots = SHOTS_FILES.flatMap((file) => linesWith(file.text, pattern).map((line) => `${file.name}:${line}`))
      expect(inShots, phrase).toEqual([])
    }
    expect(new RegExp(gone[0] ?? '').test('see archi-voice.md 4')).toBe(true)
  })

  // W04 Task 18: one colour set. The evening theme, its switch and its boot script are gone, and nothing
  // may name them again (this file builds the words in pieces so that it is not its own offender).
  it('has no theme folder, no data-theme attribute and no dusk in src or index.html', () => {
    const dusk = new RegExp(['du', 'sk'].join(''), 'i')
    const attribute = new RegExp(['data', 'theme'].join('-'))
    const bootMarker = new RegExp(['THEME', 'BOOT'].join('_'))
    const self = (file: string) => file === 'test/sourceGuards.test.ts'
    expect(existsSync(join(SRC, 'theme'))).toBe(false)
    expect(offenders(dusk, self)).toEqual([])
    expect(offenders(attribute, self)).toEqual([])
    expect(offenders(bootMarker, self)).toEqual([])
    const page = readFileSync(join(SRC, '..', 'index.html'), 'utf8')
    expect(page).not.toMatch(dusk)
    expect(page).not.toMatch(attribute)
    expect(page).not.toMatch(bootMarker)
  })

  it('the patterns catch what they are for', () => {
    expect(/\bArchie?\b/.test('Archi at a tea ceremony')).toBe(true)
    expect(/\bArchie?\b/.test('Your archive')).toBe(false)
    expect(EMOJI.test(String.fromCodePoint(0x1f33f))).toBe(true)
    expect(EMOJI.test(String.fromCodePoint(0x2713))).toBe(true)
    expect(EMOJI.test(String.fromCodePoint(0x2b50))).toBe(true)
    expect(EMOJI.test('09:00–10:30, 1.5 hours…')).toBe(false)
    expect(HEBREW.test(String.fromCodePoint(0x5d0))).toBe(true)
  })
})

// S29 Task 8: the voice of the dictionary and the focus ring, checked on the source itself.
// Strings of the dictionary files only: a key name such as already_analyzed is code, not text.

const DICTIONARY = FILES.filter((file) => /^i18n\/en[A-Za-z]*\.ts$/.test(file.name))

const stripNoise = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

// The string literals of a TypeScript source: 'single', "double" and `template` (a template is read
// whole, its ${} parts included). Each comes with the key written before it on its line, or on a
// line above it, which names it in the allow-lists.
interface Literal {
  text: string
  key: string
  line: number
}
function literalsOf(source: string): Literal[] {
  const lines = stripNoise(source).split('\n')
  const out: Literal[] = []
  let key = ''
  lines.forEach((line, index) => {
    const own = /^\s*([A-Za-z_]\w*)\s*:/.exec(line)
    if (own) key = own[1] ?? key
    for (const match of line.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const inline = /([A-Za-z_]\w*)\s*:\s*$/.exec(line.slice(0, match.index))
      if (inline) key = inline[1] ?? key
      out.push({ text: match[1] ?? match[2] ?? match[3] ?? '', key, line: index + 1 })
    }
  })
  return out
}

const VOICE: [string, RegExp][] = [
  ['an exclamation mark at the end or before a space', /!(\s|$)/],
  ['three dots', /\.\.\./],
  ['a middle dot', /·/],
  ['Oops, Awesome or successfully', /\b(Oops|Awesome|successfully)\b/i],
  ['the shared we', /\b(we|our|ours|us)\b/i],
  ['American spelling', /analyz|\bcolor|canceled|organiz|favorite/i],
]
const voiceBreaks = (text: string) => VOICE.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)

// The sentences where I and the student really do something together (planning, talking), by
// file, key and the words that carry the we. A new one needs a reason here. The four there lived in
// the calendar and the companion, deleted with them in W04 Task 16.
const SHARED_WE: [string, string, string][] = []

describe('the voice of the dictionary', () => {
  it('the patterns catch what they are for', () => {
    expect(voiceBreaks('Done!')).toEqual(['an exclamation mark at the end or before a space'])
    expect(voiceBreaks('Great! Next')).toHaveLength(1)
    expect(voiceBreaks('Loading...')).toEqual(['three dots'])
    expect(voiceBreaks('A · B')).toEqual(['a middle dot'])
    expect(voiceBreaks('Oops, it broke')).toHaveLength(1)
    expect(voiceBreaks('Saved successfully')).toHaveLength(1)
    expect(voiceBreaks('We built it')).toEqual(['the shared we'])
    expect(voiceBreaks('and we’ve moved it')).toEqual(['the shared we'])
    expect(voiceBreaks('what are we preparing for')).toEqual(['the shared we'])
    expect(voiceBreaks('Let us start')).toEqual(['the shared we'])
    expect(voiceBreaks('Show me, then watch')).toEqual([])
    expect(voiceBreaks('That is our plan')).toEqual(['the shared we'])
    expect(voiceBreaks('Analyzing your file')).toEqual(['American spelling'])
    expect(voiceBreaks('Pick a color')).toEqual(['American spelling'])
    expect(voiceBreaks('Event canceled')).toEqual(['American spelling'])
    expect(voiceBreaks('Calm. Colour. Analyse. Well…')).toEqual([])
    // only text is read: a key name and a comment are not
    const found = literalsOf("// Oops\nconst a = { already_analyzed: 'Already looked at', b: \"Hi!\" }")
    expect(found.map((item) => item.text)).toEqual(['Already looked at', 'Hi!'])
    expect(found.map((item) => item.key)).toEqual(['already_analyzed', 'b'])
  })

  it('the guard reads the dictionary files', () => {
    expect(DICTIONARY.map((file) => file.name)).toEqual(
      expect.arrayContaining(['i18n/en.ts', 'i18n/enClosure.ts', 'i18n/enExams.ts', 'i18n/enOnboardingFlow.ts']),
    )
    expect(DICTIONARY.every((file) => !file.name.endsWith('.test.ts'))).toBe(true)
  })

  it('no text exclaims, trails off, uses a middle dot, gushes, shares a we or spells in American', () => {
    const found = DICTIONARY.filter((file) => !file.name.endsWith('.test.ts')).flatMap((file) =>
      literalsOf(file.text)
        .filter((item) => voiceBreaks(item.text).length > 0)
        .filter((item) => !(SHARED_WE.some(([f, k, words]) => f === file.name && k === item.key && item.text.includes(words)) && voiceBreaks(item.text).join() === 'the shared we'))
        .map((item) => `${file.name}:${String(item.line)} [${voiceBreaks(item.text).join(', ')}] ${item.text.slice(0, 70)}`),
    )
    expect(found).toEqual([])
  })

  it('every shared we in the allow-list still stands in its file', () => {
    for (const [file, key, words] of SHARED_WE) {
      const source = DICTIONARY.find((item) => item.name === file)
      const shared = literalsOf(source?.text ?? '').filter((item) => item.key === key && item.text.includes(words))
      expect(shared.length, `${file} ${key} ${words}`).toBeGreaterThan(0)
    }
  })
})

// W03: the new dictionaries (i18n/dict) keep the same voice, in both languages.
const NEW_DICTIONARIES = FILES.filter((file) => /^i18n\/dict\/(en|he)[A-Za-z]*\.ts$/.test(file.name) && !file.name.endsWith('.test.ts'))
const NEW_VOICE: RegExp[] = [/!(\s|$)/, /\.\.\./, /\b(Oops|Awesome|successfully)\b/i, /כל הכבוד/]

describe('the voice of the new dictionaries', () => {
  it('the guard reads both new dictionaries', () => {
    expect(NEW_DICTIONARIES.map((file) => file.name)).toEqual(expect.arrayContaining(['i18n/dict/en.ts', 'i18n/dict/he.ts']))
  })

  it('no text exclaims, trails off or gushes', () => {
    const found = NEW_DICTIONARIES.flatMap((file) =>
      literalsOf(file.text)
        .filter((item) => NEW_VOICE.some((pattern) => pattern.test(item.text)))
        .map((item) => `${file.name}:${String(item.line)} ${item.text.slice(0, 70)}`),
    )
    expect(found).toEqual([])
  })
})

// A string that holds outline-none holds a ring too (ring-, or FOCUS_RING in the same cx(...)), or
// the line above says why it has none: `// no ring: <reason>`. An element with tabIndex -1 that only
// the code focuses (a heading after a route change, a dialog) is the one reason that stands.
function ringlessOutline(source: string): { line: number; text: string }[] {
  const lines = source.split('\n')
  const found: { line: number; text: string }[] = []
  lines.forEach((line, index) => {
    if (!/outline-none/.test(line)) return
    if (/^\s*\/\//.test(line)) return
    if (/\bring-/.test(line)) return
    if (/FOCUS_RING/.test(line)) return
    // the same cx(...) expression: from its opening call, to the parenthesis that closes it
    let start = index
    while (start > 0 && !/\bcx\(/.test(lines[start] ?? '') && index - start <= 8) start--
    if (/\bcx\(/.test(lines[start] ?? '')) {
      let depth = 0
      let end = start
      for (; end < lines.length; end++) {
        for (const ch of lines[end] ?? '') depth += ch === '(' ? 1 : ch === ')' ? -1 : 0
        if (depth <= 0) break
      }
      if (end >= index && /FOCUS_RING|\bring-/.test(lines.slice(start, end + 1).join('\n'))) return
    }
    let above = index - 1
    while (above >= 0 && /^\s*(\{\/\*.*\*\/\}|\/\/.*)$/.test(lines[above] ?? '') && !/no ring:/.test(lines[above] ?? '')) above--
    if (above >= 0 && /(\/\/|\{\/\*)\s*no ring: \S/.test(lines[above] ?? '')) return
    found.push({ line: index + 1, text: line.trim().slice(0, 90) })
  })
  return found
}

describe('the focus ring', () => {
  it('outline-none without a ring is caught, and a reason or a ring lets it pass', () => {
    expect(ringlessOutline("const a = 'outline-none p-2'")).toHaveLength(1)
    expect(ringlessOutline("const a = 'outline-none ring-2'")).toEqual([])
    expect(ringlessOutline("const a = cx(\n  'outline-none',\n  FOCUS_RING,\n)")).toEqual([])
    expect(ringlessOutline("const a = cx(\n  'outline-none',\n  'p-2',\n)")).toHaveLength(1)
    expect(ringlessOutline("// no ring: the dialog takes focus itself\nconst a = 'outline-none'")).toEqual([])
    expect(ringlessOutline("{/* no ring: a heading the route focuses */}\n<h1 className=\"outline-none\" />")).toEqual([])
    expect(ringlessOutline("// no ring:\nconst a = 'outline-none'")).toHaveLength(1)
    expect(ringlessOutline("// a note\nconst a = 'outline-none'")).toHaveLength(1)
  })

  it('every outline-none of the product has a ring or a written reason', () => {
    const files = FILES.filter((file) => /\.tsx?$/.test(file.name) && !/\.test\.tsx?$/.test(file.name) && !file.name.startsWith('test/'))
    const found = files.flatMap((file) => ringlessOutline(file.text).map((item) => `${file.name}:${String(item.line)} ${item.text}`))
    expect(found).toEqual([])
  })
})

// The base components are the lowest layer: an import upwards makes a cycle and keeps them from
// being used before there is a session (S29 Task 11).
describe('the layers', () => {
  it('no file of ui/ imports from companion/ (tests aside)', () => {
    const found = FILES.filter((file) => file.name.startsWith('ui/') && !/\.test\.tsx?$/.test(file.name)).flatMap((file) =>
      linesWith(file.text, /from\s+['"]\.\.\/companion\//).map((line) => `${file.name}:${line}`),
    )
    expect(found).toEqual([])
  })
})

// W04 Task 16 deleted the old daily screens, the gamification, the garden and the companion. No
// folder of them comes back, and nothing imports from one.
describe('the deleted old daily screens', () => {
  const GONE = ['calendar', 'today', 'session', 'celebrate', 'garden', 'companion', 'progress', 'archie', 'assets/archie']
  const IMPORT = /(?:from|import|vi\.mock)\s*\(?\s*['"]([^'"]+)['"]/g
  const importsOfGone = (fileName: string, text: string) =>
    [...text.matchAll(IMPORT)]
      .map((match) => match[1] ?? '')
      .filter((spec) => spec.startsWith('.'))
      .filter((spec) => {
        const path = relative(SRC, join(SRC, dirname(fileName), spec)).split(sep).join('/')
        return GONE.some((gone) => path === gone || path.startsWith(`${gone}/`))
      })
      .map((spec) => `${fileName}: ${spec}`)

  it.each(GONE)('src/%s is gone', (folder) => {
    expect(existsSync(join(SRC, folder))).toBe(false)
  })

  it('no file imports from a deleted folder, tests and mocks included', () => {
    // This file is left out: its own samples below name the deleted folders on purpose.
    const others = FILES.filter((file) => file.name !== 'test/sourceGuards.test.ts')
    expect(others.length).toBeGreaterThan(100)
    expect(others.flatMap((file) => importsOfGone(file.name, file.text))).toEqual([])
  })

  it('the scan can fail: it flags an import, a dynamic import and a mock of a deleted folder', () => {
    expect(importsOfGone('app/X.tsx', "import { a } from '../progress/api'")).toHaveLength(1)
    expect(importsOfGone('app/deep/X.tsx', "const m = await import('../../garden/BloomSlot')")).toHaveLength(1)
    expect(importsOfGone('exam/X.test.tsx', "vi.mock('../companion/lead', () => ({}))")).toHaveLength(1)
    expect(importsOfGone('app/X.tsx', "import { Archie } from '../archie/Archie'")).toHaveLength(1)
    expect(importsOfGone('app/X.tsx', "import joy from '../assets/archie/joy.svg'")).toHaveLength(1)
    expect(importsOfGone('app/X.tsx', "import { a } from '../daily/api'")).toEqual([])
    expect(importsOfGone('board/X.ts', "import { a } from './progressText'")).toEqual([])
  })
})

// W01 deleted the old Archi prototype (the mockup and the two commands that shot and cut it). The
// binding design is the WhatsNext canvas now (CLAUDE.md, design-language.md), so none of it comes back.
describe('the removed prototype tools', () => {
  const webRoot = process.cwd()

  it('the prototype folder of docs/design is gone', () => {
    expect(existsSync(join(webRoot, '..', 'docs', 'design', 'prototype'))).toBe(false)
  })

  it('the two commands that read the prototype are gone, the screenshot and icon commands stay', () => {
    const pkg = JSON.parse(readFileSync(join(webRoot, 'package.json'), 'utf8')) as { scripts: Record<string, string> }
    expect(pkg.scripts).not.toHaveProperty('shots:prototype')
    expect(pkg.scripts).not.toHaveProperty('archie:art')
    expect(pkg.scripts).toHaveProperty('shots')
    expect(pkg.scripts).toHaveProperty('icons')
  })

  it('the scripts that read the prototype are gone from the tree', () => {
    expect(existsSync(join(webRoot, 'shots', 'run', 'prototype.ts'))).toBe(false)
    expect(existsSync(join(webRoot, 'scripts', 'archie-art'))).toBe(false)
  })
})

describe('the daily screens', () => {
  // W04: the new screens live in daily/ and import only from the list below, so deleting the old
  // screens (Task 16) cannot break them.
  const ALLOWED = [
    'api/',
    'auth/',
    'offline/',
    'board/api',
    'board/types',
    'i18n/dict',
    'i18n/LocaleProvider',
    'i18n/locales',
    'i18n/format',
    'i18n/bidi',
    'wn/',
    'ui/UserText',
    'ui/icons/wn',
  ]
  const allowed = (target: string) =>
    ALLOWED.some((a) =>
      a.endsWith('/') ? target === a.slice(0, -1) || target.startsWith(a) : target === a || target.startsWith(`${a}.`) || target.startsWith(`${a}/`),
    )
  // The frame alone also mounts the services every signed-in screen needs. They are services, not
  // screens, and Task 16 does not delete them.
  const FRAME = 'daily/DailyFrame.tsx'
  const FRAME_SERVICES = ['app/TimezoneSync', 'app/useRouteFocus', 'notifications/PushSync']
  // The colour tables of the kit: wn/ is allowed, this one file of it is not. A screen takes a
  // component from wn/index.ts and does not pick a colour by hand.
  const KIT_TABLES = /^wn\/surfaces(\.tsx?)?$/
  const IMPORT = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g
  // Icons come only through ui/icons/wn, so lucide-react itself is out; other packages are skipped.
  const violations = (fileName: string, text: string) => {
    const bad: string[] = []
    for (const match of text.matchAll(IMPORT)) {
      const spec = match[1] ?? ''
      if (spec === 'lucide-react' || spec.startsWith('lucide-react/')) {
        bad.push(`${fileName}: ${spec}`)
        continue
      }
      if (!spec.startsWith('.')) continue
      const target = relative(SRC, join(SRC, dirname(fileName), spec)).split(sep).join('/')
      if (KIT_TABLES.test(target)) {
        bad.push(`${fileName}: ${spec}`)
        continue
      }
      if (target.startsWith('daily/')) continue
      if (fileName === FRAME && FRAME_SERVICES.includes(target)) continue
      if (!allowed(target)) bad.push(`${fileName}: ${spec}`)
    }
    return bad
  }
  const DAILY = FILES.filter((file) => file.name.startsWith('daily/') && !/\.test\.tsx?$/.test(file.name))

  it('imports only from the allowed folders (tests aside)', () => {
    expect(DAILY.length).toBeGreaterThan(0)
    expect(DAILY.map((file) => file.name)).toContain('daily/api.ts')
    expect(DAILY.flatMap((file) => violations(file.name, file.text))).toEqual([])
  })

  // The import guard sees imports only. A screen that types a kit colour class by hand (bg-wn-lime on its
  // own element) skips Surface and the table in wn/surfaces.ts, and no import shows it. The names are the
  // colour tokens of wn/wn.css; text-wn-body and the like are sizes, font-wn-* is a font, and neither matches.
  // Derived from wn.css, so a new colour token is guarded the day it is added.
  const KIT_COLOUR_NAMES = [...readFileSync(join(SRC, 'wn', 'wn.css'), 'utf8').matchAll(/--color-wn-([\w-]+)\s*:/g)]
    .map((match) => match[1] ?? '')
    // longest first, so ink-raised is tried before ink
    .sort((a, b) => b.length - a.length)
  const KIT_COLOURS = KIT_COLOUR_NAMES.join('|')
  const HAND_COLOUR = new RegExp(
    `(?<![\\w-])(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|decoration|shadow|accent|caret)(?:-[xytblrse])?-wn-(?:${KIT_COLOURS})(?![\\w-])`,
  )

  it('no daily file types a kit colour class by hand', () => {
    const found = DAILY.flatMap((file) => linesWith(file.text, HAND_COLOUR).map((line) => `${file.name}:${line}`))
    expect(found).toEqual([])
  })

  it('the colour names are read from wn.css', () => {
    expect(KIT_COLOUR_NAMES.length).toBeGreaterThan(5)
    expect(KIT_COLOUR_NAMES).toEqual(expect.arrayContaining(['lime', 'ink', 'ink-raised', 'on-ink-muted']))
  })

  it('the colour scan can fail: it flags a colour, and passes a size, a font and a radius', () => {
    for (const bad of ['bg-wn-lime', 'text-wn-ink', 'border-wn-line', 'md:text-wn-muted', 'ring-wn-blue', 'border-t-wn-faint', 'text-wn-on-ink-muted', 'bg-wn-ink-raised']) {
      expect(HAND_COLOUR.test(`className="p-2 ${bad} flex"`), bad).toBe(true)
    }
    for (const ok of ['text-wn-body', 'text-wn-title-lg', 'font-wn-display', 'rounded-wn-card', 'tracking-wn-label', 'text-wn-timer-sm', 'text-wn-label']) {
      expect(HAND_COLOUR.test(`className="${ok}"`), ok).toBe(false)
    }
  })

  it('the scan can fail: it flags a wrong folder and lucide-react, and accepts ../wn', () => {
    expect(violations('daily/X.tsx', "import { a } from '../board/actions'")).toHaveLength(1)
    expect(violations('daily/X.tsx', "import { Check } from 'lucide-react'")).toHaveLength(1)
    expect(violations('daily/X.tsx', "import { Button } from '../wn'")).toEqual([])
    expect(violations('daily/X.tsx', "import { useQuery } from '@tanstack/react-query'")).toEqual([])
  })

  // The kit's colour tables are for the kit and its tests: a screen takes a component from wn/index.ts
  // and never picks a colour by hand.
  it('a daily file cannot reach the colour tables of the kit, by any spelling of the path', () => {
    expect(violations('daily/X.tsx', "import { BG } from '../wn/surfaces'")).toHaveLength(1)
    expect(violations('daily/X.tsx', "import { BG } from '../wn/surfaces.ts'")).toHaveLength(1)
    expect(violations('daily/deep/X.tsx', "import { TEXT } from '../../wn/surfaces'")).toHaveLength(1)
    expect(violations('daily/X.tsx', "const m = await import('../wn/surfaces')")).toHaveLength(1)
    expect(violations('daily/X.tsx', "import { Surface } from '../wn/Surface'")).toEqual([])
    expect(violations('daily/X.tsx', "import { MutedText, DayDots, cx } from '../wn'")).toEqual([])
    expect(violations('daily/X.tsx', "import { MutedText } from '../wn/index'")).toEqual([])
  })

  it('lets the frame, and only the frame, import the shell services', () => {
    for (const service of ['../app/TimezoneSync', '../app/useRouteFocus', '../notifications/PushSync']) {
      expect(violations('daily/DailyFrame.tsx', `import { x } from '${service}'`)).toEqual([])
      expect(violations('daily/NextPage.tsx', `import { x } from '${service}'`)).toHaveLength(1)
    }
    expect(violations('daily/DailyFrame.tsx', "import { AppShell } from '../app/AppShell'")).toHaveLength(1)
    expect(violations('daily/DailyFrame.tsx', "import { InstallHint } from '../notifications/InstallHint'")).toHaveLength(1)
  })

  it('the allowed list lets board/api in and board/actions out', () => {
    expect(allowed('board/api')).toBe(true)
    expect(allowed('wn')).toBe(true)
    expect(allowed('wn/Button')).toBe(true)
    expect(allowed('wnx')).toBe(false)
    expect(allowed('board/actions')).toBe(false)
    expect(allowed('companion/lead')).toBe(false)
  })
})
