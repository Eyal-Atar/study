import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// S58: the text scale has five sizes (design-language section 3). A pixel size written in a component
// is how 13.5, 17, 11 and 15 got in; the timer's 44px is the one exception and has its own token.

const SRC = join(process.cwd(), 'src')

function tsxUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return tsxUnder(path)
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : []
  })
}

describe('the type scale in components', () => {
  it('no component sets text-[13.5px], text-[17px], text-[11px], text-[15px] or text-[2.75rem]', () => {
    const hits = tsxUnder(SRC).flatMap((path) => {
      const text = readFileSync(path, 'utf8')
      return /text-\[(13\.5|17|11|15)px\]|text-\[2\.75rem\]/.test(text) ? [relative(SRC, path).split(sep).join('/')] : []
    })
    expect(hits).toEqual([])
  })
})
