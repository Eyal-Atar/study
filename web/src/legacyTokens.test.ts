// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// W03 proof that the old design tokens did not change: index.css, minus the one import line of the
// new kit, hashes to what it was before W03. This file is deleted in W04 together with the old tokens.

const IMPORT_LINE = '@import "./wn/wn.css";\n'
const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8')

describe('legacy tokens are frozen', () => {
  it('index.css without the wn import is byte-identical to the pre-W03 file', () => {
    const without = css.replace(IMPORT_LINE, '')
    expect(createHash('sha256').update(without).digest('hex')).toBe(
      '6419fb283cbc0758c6aaf958b1d2747a7c86002902a4ffcc6df17c4b815d875b',
    )
  })

  it('imports wn.css exactly once, as the second line', () => {
    const lines = css.split('\n')
    expect(lines.filter((l) => l === '@import "./wn/wn.css";')).toHaveLength(1)
    expect(lines[1]).toBe('@import "./wn/wn.css";')
  })
})
