// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The W03 kit does not move (design-language section 6). W04 adds the three motions of the design
// language, under motion-safe:, and updates this test with them.

const DIR = join(process.cwd(), 'src/wn')
const MOTION = /transition|animate-|duration-|@keyframes|animation/

const files = readdirSync(DIR, { recursive: true, encoding: 'utf8' }).filter(
  (name) => /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name),
)

describe('the kit has no motion', () => {
  it('the pattern catches each of the five', () => {
    for (const sample of ['transition-opacity', 'animate-spin', 'duration-150', '@keyframes pop', 'animation: pop 1s']) {
      expect(MOTION.test(sample), sample).toBe(true)
    }
    expect(MOTION.test('inline-flex rounded-full opacity-85')).toBe(false)
  })

  it('reads the kit, not an empty folder', () => {
    expect(files).toEqual(expect.arrayContaining(['wn.css', 'surfaces.ts', 'Surface.tsx', 'Pressable.tsx', 'PrimaryButton.tsx']))
  })

  it.each(files)('%s has none', (name) => {
    const hits = readFileSync(join(DIR, name), 'utf8')
      .split('\n')
      .flatMap((line, index) => (MOTION.test(line) ? [`${String(index + 1)}: ${line.trim()}`] : []))
    expect(hits).toEqual([])
  })
})
