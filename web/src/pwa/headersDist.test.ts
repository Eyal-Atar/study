// @vitest-environment node
/// <reference types="node" />
// Checks the build output, after `npm run build`: dist/_headers exists, and the CSP in it allows every
// inline script of dist/index.html by its hash, so the boot fallback runs in production.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const distIndex = new URL('../../dist/index.html', import.meta.url)
const distHeaders = new URL('../../dist/_headers', import.meta.url)
const source = new URL('./headers.ts', import.meta.url)
// No build, or one older than headers.ts: the files on disk say nothing about the code now.
const freshBuild = existsSync(distIndex) && statSync(distIndex).mtimeMs >= statSync(source).mtimeMs

describe.skipIf(!freshBuild)('dist/_headers', () => {
  it('is written by the build', () => {
    expect(existsSync(distHeaders)).toBe(true)
  })

  it('allows every inline script of dist/index.html by its sha256', () => {
    const html = readFileSync(distIndex, 'utf8')
    const headers = existsSync(distHeaders) ? readFileSync(distHeaders, 'utf8') : ''
    const scriptSrc = /script-src ([^;]*);/.exec(headers)?.[1] ?? ''
    const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\ssrc=/.test(m[1] ?? ''))
    // The boot fallback alone. Adding an inline script to index.html means updating this count on purpose (the deploy workflow runs this test).
    expect(inline).toHaveLength(1)
    for (const match of inline) {
      const hash = createHash('sha256')
        .update(match[2] ?? '', 'utf8')
        .digest('base64')
      expect(scriptSrc).toContain(`'sha256-${hash}'`)
    }
    expect(scriptSrc).not.toContain('unsafe-inline')
  })
})
