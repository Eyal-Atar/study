import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// Three things S40 decided about Archi's presence, checked on the source itself (the pattern of
// test/sourceGuards.test.ts), so a later scope cannot bring back what the decision ruled out:
// 1. no blue background: the sky colours stay in the garden;
// 2. no frame around the anchor: he stands on the screen as he is;
// 3. no motion code in companion/: his motion lives in archie/ (S41), and companion asks for it through Archie's props.

const SRC = join(process.cwd(), 'src')

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(path) : [path]
  })
}

const name = (path: string) => relative(SRC, path).split(sep).join('/')
const isTest = (file: string) => /\.test\.tsx?$/.test(file) || file.startsWith('test/')

// The code alone: a comment may name what is not there ("no border").
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

const PRODUCT = filesUnder(SRC)
  .map((path) => ({ name: name(path), path }))
  .filter((file) => /\.(ts|tsx|css)$/.test(file.name) && !isTest(file.name))
  .map((file) => ({ name: file.name, code: code(readFileSync(file.path, 'utf8')) }))

const COMPANION = PRODUCT.filter((file) => file.name.startsWith('companion/'))

describe('the guards of Archi’s presence (S40)', () => {
  it('the sky colours are used only by the garden, the palette page and the tokens', () => {
    const SKY = /\b(?:bg|from|to|via|text|border|fill|stroke)-sky\b|--color-sky/
    const users = PRODUCT.filter((file) => SKY.test(file.code)).map((file) => file.name)
    expect(users.sort()).toEqual(['dev/paletteSections.tsx', 'garden/GardenScene.tsx', 'index.css'])
  })

  it('the anchor has no background, border, shadow, ring or outline of its own', () => {
    // A frame by a class, or by an inline style.
    const FRAME = /bg-|border|shadow-|ring-|outline-|style=/
    // The guard itself: each way to draw a frame fails it, and the shared ring's name does not.
    for (const frame of ['bg-surface', 'border-line', 'shadow-card', 'ring-2', 'outline-2 outline-brand', 'style={{ outline: 0 }}']) {
      expect(frame).toMatch(FRAME)
    }
    expect('className={cx(FOCUS_RING)}').not.toMatch(FRAME)
    const anchor = COMPANION.find((file) => file.name === 'companion/ArchiAnchor.tsx')
    expect(anchor).toBeDefined()
    // The focus ring is the shared FOCUS_RING, imported: the file itself names no ring.
    expect(anchor?.code).toContain('FOCUS_RING')
    expect(anchor?.code).not.toMatch(FRAME)
  })

  it('companion/ holds no motion and no stylesheet', () => {
    expect(COMPANION.map((file) => file.name)).toEqual(
      expect.arrayContaining(['companion/ArchiAnchor.tsx', 'companion/ArchiCompanion.tsx', 'companion/ArchiSheet.tsx']),
    )
    const MOTION = /@keyframes|animate-|transition|\.animate\(/
    expect(COMPANION.filter((file) => MOTION.test(file.code)).map((file) => file.name)).toEqual([])
    const all = filesUnder(join(SRC, 'companion')).map(name)
    expect(all.filter((file) => file.endsWith('.css'))).toEqual([])
  })

  it('the anchor asks Archie for its motion by props', () => {
    const anchor = COMPANION.find((file) => file.name === 'companion/ArchiAnchor.tsx')
    expect(anchor).toBeDefined()
    // The props on the Archie tag itself, not a word anywhere in the file (a trailing comment, a
    // label): the guard is shown to fail when the prop is gone and the word stays in a comment.
    const BREATHES = /<Archie\b[^>]*\sbreathes\b/
    const ENTRANCE = /<Archie\b[^>]*\sentrance=\{/
    const tag = /<Archie\b[^>]*\/>/.exec(anchor?.code ?? '')?.[0] ?? ''
    expect(tag).not.toBe('')
    expect(`${tag.replace(/\sbreathes\b/, '')} // he breathes`).not.toMatch(BREATHES)
    expect(`${tag.replace(/\sentrance=\{[^}]*\}/, '')} // entrance={wave}`).not.toMatch(ENTRANCE)
    expect(anchor?.code).toMatch(BREATHES)
    expect(anchor?.code).toMatch(ENTRANCE)
    expect(anchor?.code).not.toMatch(/@keyframes|animate-|transition|\.animate\(/)
  })
})
