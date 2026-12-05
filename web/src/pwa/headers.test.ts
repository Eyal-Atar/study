// @vitest-environment node
/// <reference types="node" />
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildHeaders, inlineScriptHashes } from './headers'

function sha256(text: string): string {
  return `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`
}

const SAMPLE = "document.documentElement.dataset.sample='one'"
const FALLBACK = '\n      (function () { var texts = {"title":"Hmm"} })()\n    '
const HTML = `<!doctype html>
<html><head>
<script>${SAMPLE}</script>
<link rel="manifest" href="/manifest.webmanifest">
<script type="module" crossorigin src="/assets/index-abc.js"></script>
</head><body><div id="root"></div>
<script>${FALLBACK}</script>
</body></html>`

describe('inlineScriptHashes', () => {
  it('hashes the exact text of every <script> without src, in order', async () => {
    expect(await inlineScriptHashes(HTML)).toEqual([sha256(SAMPLE), sha256(FALLBACK)])
  })

  it('changes when one character of a script changes', async () => {
    const [before] = await inlineScriptHashes(`<script>${SAMPLE}</script>`)
    const [after] = await inlineScriptHashes(`<script>${SAMPLE.replace('one', 'two')}</script>`)
    expect(before).not.toBe(after)
  })

  it('does not count a script with src, module or classic', async () => {
    const html = '<script type="module" src="/a.js"></script><script src="/b.js"></script>'
    expect(await inlineScriptHashes(html)).toEqual([])
  })

  it('counts an inline script with attributes but no src', async () => {
    expect(await inlineScriptHashes(`<script type="module">${SAMPLE}</script>`)).toEqual([sha256(SAMPLE)])
  })
})

describe('buildHeaders', () => {
  it('writes the production _headers file exactly', async () => {
    const text = await buildHeaders({
      html: HTML,
      apiUrl: 'https://studyflow-api.fly.dev',
      supabaseUrl: 'https://abcd.supabase.co',
      sentryDsn: 'https://publickey@o123.ingest.de.sentry.io/456',
    })
    expect(text).toBe(
      [
        '/*',
        `  Content-Security-Policy: default-src 'self'; script-src 'self' '${sha256(SAMPLE)}' '${sha256(FALLBACK)}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://studyflow-api.fly.dev https://abcd.supabase.co https://o123.ingest.de.sentry.io; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; upgrade-insecure-requests`,
        '  Strict-Transport-Security: max-age=31536000',
        '  X-Content-Type-Options: nosniff',
        '  Referrer-Policy: strict-origin-when-cross-origin',
        '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
        '  X-Frame-Options: DENY',
        '/index.html',
        '  Cache-Control: no-cache',
        '/sw.js',
        '  Cache-Control: no-cache',
        '/manifest.webmanifest',
        '  Cache-Control: no-cache',
        '/assets/*',
        '  Cache-Control: public, max-age=31536000, immutable',
        '',
      ].join('\n'),
    )
  })

  it('leaves the Sentry origin out without a DSN', async () => {
    const text = await buildHeaders({ html: HTML, apiUrl: 'https://api.x.dev', supabaseUrl: 'https://abcd.supabase.co', sentryDsn: null })
    expect(text).toContain("connect-src 'self' https://api.x.dev https://abcd.supabase.co; worker-src")
    expect(text).not.toContain('sentry')
  })

  it('takes only the origin of a URL with a path', async () => {
    const text = await buildHeaders({ html: HTML, apiUrl: 'https://api.x.dev/v1', supabaseUrl: 'https://abcd.supabase.co/', sentryDsn: null })
    expect(text).toContain("connect-src 'self' https://api.x.dev https://abcd.supabase.co;")
    expect(text).not.toContain('/v1')
  })

  it('writes neither upgrade-insecure-requests nor HSTS for a local http API', async () => {
    const text = await buildHeaders({ html: HTML, apiUrl: 'http://localhost:8000', supabaseUrl: 'https://abcd.supabase.co', sentryDsn: null })
    expect(text).toContain("connect-src 'self' http://localhost:8000 https://abcd.supabase.co; worker-src 'self';")
    expect(text).toContain("object-src 'none'\n")
    expect(text).not.toContain('upgrade-insecure-requests')
    expect(text).not.toContain('Strict-Transport-Security')
  })

  it('does not restrict screen-wake-lock (the focus screen, S42)', async () => {
    const text = await buildHeaders({ html: HTML, apiUrl: 'https://api.x.dev', supabaseUrl: 'https://abcd.supabase.co', sentryDsn: null })
    expect(text).not.toContain('screen-wake-lock')
  })

  it('leaves out an origin that is missing or not a URL, and lists an origin once', async () => {
    const text = await buildHeaders({ html: HTML, apiUrl: null, supabaseUrl: 'not a url', sentryDsn: null })
    expect(text).toContain("connect-src 'self'; worker-src")
    expect(text).not.toContain('upgrade-insecure-requests')
    const same = await buildHeaders({ html: HTML, apiUrl: 'https://a.dev/api', supabaseUrl: 'https://a.dev', sentryDsn: null })
    expect(same).toContain("connect-src 'self' https://a.dev;")
  })
})
