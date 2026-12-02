// The security headers and cache rules of the production site, written to dist/_headers (the format
// of Cloudflare Pages) by the securityHeaders() plugin in vite.config.ts, from the built index.html
// and the build's VITE_ values. vite.config.ts imports this file, so it runs in Node, and it uses only
// APIs browsers have too (URL, crypto.subtle): the app's tsconfig has no Node types.
//
// Decisions:
// - script-src has no 'unsafe-inline': each inline script of index.html (the theme boot and the boot
//   fallback) is allowed by the sha256 of its exact text, computed from the built file. Any change to
//   either script changes its hash at the next build.
// - style-src 'unsafe-inline': the boot fallback in index.html uses setAttribute('style', ...), and
//   React writes style attributes. The risk is small, since there is no HTML injection
//   (dangerouslySetInnerHTML is forbidden).
// - font-src 'self': the fonts are local woff2 files (src/index.css), nothing loads from Google Fonts.
// - Permissions-Policy does not restrict screen-wake-lock (the focus screen, S42).
// - The Sentry origin comes from the host of the DSN (like https://o123.ingest.de.sentry.io).
// - upgrade-insecure-requests and HSTS are written only when VITE_API_URL is https. A local build
//   with http://localhost:8000 has that origin in the CSP, without the two.
// - A value that is missing or not a URL adds no origin (the CI build has no VITE_ values); the
//   plugin warns about it.

export interface HeadersInput {
  // The built index.html, after every transform.
  html: string
  apiUrl: string | null | undefined
  supabaseUrl: string | null | undefined
  sentryDsn: string | null | undefined
}

// Every <script> element of the page; the attributes in group 1, the text in group 2.
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi
const SRC_ATTRIBUTE = /(?:^|\s)src\s*=/i

// 'sha256-<base64>' for every <script> without src, in page order, from its exact text (UTF-8).
export async function inlineScriptHashes(html: string): Promise<string[]> {
  const scripts = [...html.matchAll(SCRIPT)].filter((match) => !SRC_ATTRIBUTE.test(match[1] ?? ''))
  return Promise.all(scripts.map((match) => sha256(match[2] ?? '')))
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  let binary = ''
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte)
  return `sha256-${btoa(binary)}`
}

// The origin of an http(s) URL (a path or the user part of a DSN goes), or null.
export function originOf(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value.trim() === '') return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null
  } catch {
    return null
  }
}

export async function buildHeaders({ html, apiUrl, supabaseUrl, sentryDsn }: HeadersInput): Promise<string> {
  const hashes = await inlineScriptHashes(html)
  const api = originOf(apiUrl)
  const connect = [...new Set([api, originOf(supabaseUrl), originOf(sentryDsn)].filter((origin) => origin !== null))]
  const secure = api?.startsWith('https:') === true

  const csp = [
    "default-src 'self'",
    ['script-src', "'self'", ...hashes.map((hash) => `'${hash}'`)].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    ['connect-src', "'self'", ...connect].join(' '),
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
    ...(secure ? ['upgrade-insecure-requests'] : []),
  ].join('; ')

  const lines = [
    '/*',
    `  Content-Security-Policy: ${csp}`,
    ...(secure ? ['  Strict-Transport-Security: max-age=31536000'] : []),
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
    '  X-Frame-Options: DENY',
    // The page, the worker and the manifest are checked on every visit, so a release reaches users;
    // the hashed files under /assets never change.
    '/index.html',
    '  Cache-Control: no-cache',
    '/sw.js',
    '  Cache-Control: no-cache',
    '/manifest.webmanifest',
    '  Cache-Control: no-cache',
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
  ]
  return `${lines.join('\n')}\n`
}
