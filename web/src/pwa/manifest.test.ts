// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { PRODUCT_NAME } from '../product'
import { manifest } from './manifest'

// Read from disk: Vitest does not load CSS content into tests.
const wnCss = readFileSync(new URL('../wn/wn.css', import.meta.url), 'utf8')

function wnColor(name: string): string {
  const match = new RegExp(`--color-wn-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(wnCss)
  if (match?.[1] === undefined) throw new Error(`--color-wn-${name} is not defined as #rrggbb`)
  return match[1]
}

const iconFile = (name: string): Buffer => readFileSync(join(process.cwd(), 'public/icons', name))

// The IHDR chunk is always first: width and height are bytes 16-23, the colour type is byte 25.
function pngHeader(png: Buffer): { width: number; height: number; colorType: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), colorType: png.readUInt8(25) }
}

// The top left pixel [R, G, B, A] of an 8-bit RGB or RGBA PNG: the IDAT chunks joined and inflated, then
// the bytes after the filter byte of the first row. In the first row no filter changes the
// first pixel (there is nothing to its left, and the row above counts as zeros), so the bytes are
// the pixel itself whatever the filter is.
function firstPixel(png: Buffer): number[] {
  const data: Buffer[] = []
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at)
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') data.push(png.subarray(at + 8, at + 8 + length))
    at += 12 + length
  }
  // An RGB PNG (colour type 2, which Chrome writes for a fully opaque image) has no alpha byte:
  // the fourth byte would be the next pixel, so the alpha is 255 by definition.
  const bytes = inflateSync(Buffer.concat(data))
  const rgb = [...bytes.subarray(1, 4)]
  if (rgb.length < 3) throw new Error('the PNG has no pixels')
  return pngHeader(png).colorType === 2 ? [...rgb, 255] : [...rgb, bytes[4] ?? -1]
}

const firstPixelAlpha = (png: Buffer): number => firstPixel(png)[3] ?? -1

// The files `npm run icons` writes (shots/run/icons.ts), with the side their name declares.
const FULL_ICONS = ['icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon-180.png', 'favicon-32.png', 'favicon-48.png']
const ALL_ICONS = [...FULL_ICONS, 'badge-96.png']

describe('manifest', () => {
  it('names the app and opens it as an English LTR standalone app on /today', () => {
    expect(manifest).toMatchObject({
      name: PRODUCT_NAME,
      short_name: PRODUCT_NAME,
      lang: 'en',
      dir: 'ltr',
      display: 'standalone',
      start_url: '/today',
      scope: '/',
    })
  })

  // The manifest cannot read CSS variables, so the hex values are repeated; this keeps them in step.
  it('takes its colours from the WhatsNext tokens', () => {
    const lime = wnColor('lime').toLowerCase()
    expect(manifest.theme_color?.toLowerCase()).toBe(lime)
    expect(manifest.background_color?.toLowerCase()).toBe(lime)
  })

  // index.html repeats the colours: the theme-color of the browser bar (lime), and the reload button of
  // the boot fallback, which runs when the CSS may not have loaded (ink, with white text).
  it('index.html takes the WhatsNext colours', () => {
    // Read by path: Vite rewrites new URL('…html', import.meta.url) into an asset URL.
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    expect(/<meta name="theme-color" content="(#[0-9a-fA-F]{6})"/.exec(html)?.[1]?.toLowerCase()).toBe(
      wnColor('lime').toLowerCase(),
    )
    expect(/background:(#[0-9a-fA-F]{6});color:#fff/.exec(html)?.[1]?.toLowerCase()).toBe(
      wnColor('ink').toLowerCase(),
    )
  })

  it('has a 192 and a 512 icon, and a maskable 512', () => {
    const icons = manifest.icons ?? []
    expect(icons).toContainEqual(expect.objectContaining({ sizes: '192x192', type: 'image/png', purpose: 'any' }))
    expect(icons).toContainEqual(expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'any' }))
    expect(icons).toContainEqual(
      expect.objectContaining({ sizes: '512x512', type: 'image/png', purpose: 'maskable' }),
    )
  })

  it('points every icon at a file in public/icons', () => {
    for (const icon of manifest.icons ?? []) {
      expect(() => readFileSync(new URL(`../../public${icon.src}`, import.meta.url))).not.toThrow()
    }
  })
  it('every icon file is a PNG of the size its name declares', () => {
    const names = new Set([...ALL_ICONS, ...(manifest.icons ?? []).map((icon) => icon.src.replace('/icons/', ''))])
    for (const name of names) {
      const side = Number(/-(\d+)\.png$/.exec(name)?.[1])
      expect(pngHeader(iconFile(name)), name).toMatchObject({ width: side, height: side })
    }
    for (const icon of manifest.icons ?? []) {
      const { width, height } = pngHeader(iconFile(icon.src.replace('/icons/', '')))
      expect(`${String(width)}x${String(height)}`, icon.src).toBe(icon.sizes)
    }
  })

  // A full icon is filled to its edge with the lime ground: the system rounds the corners itself, and a
  // transparent corner would show as black on iOS. Chrome writes RGB for an opaque image, so the corner
  // pixel is read whether the file has an alpha byte or not.
  it('the full icons are opaque to the corner', () => {
    for (const name of FULL_ICONS) {
      const png = iconFile(name)
      const { colorType } = pngHeader(png)
      expect([2, 6], name).toContain(colorType)
      if (colorType === 6) expect(firstPixelAlpha(png), name).toBe(255)
    }
  })

  it('the full icons are painted lime to the corner', () => {
    for (const name of FULL_ICONS) {
      expect(firstPixel(iconFile(name)), name).toEqual([0xc8, 0xf2, 0x50, 255])
    }
  })

  // Android paints the badge in one colour, so only its shape counts: a silhouette on nothing.
  it('the badge is a shape on a transparent ground', () => {
    const png = iconFile('badge-96.png')
    expect(pngHeader(png).colorType).toBe(6)
    expect(firstPixelAlpha(png)).toBe(0)
  })

  it('index.html links the two favicons', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    expect(html).toContain('<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />')
    expect(html).toContain('<link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png" />')
  })
})
