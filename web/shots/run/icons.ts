// `npm run icons`: draws the app icons, the favicons and the notification badge from Archi's joy
// drawing, into public/icons/. One command, so a new drawing needs no hand work: run it again.
// Chrome draws them (the same Chrome as `npm run shots`): one element per file, at the exact size.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { manifest } from '../../src/pwa/manifest.ts'
import { fail, launchChrome } from './browser.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const ART_FILE = path.resolve(here, '../../src/assets/archie/joy.svg')
const OUT = path.resolve(here, '../../public/icons')

// The frame of the drawing and its bust: MOOD_ART.joy in src/archie/moods.ts. Node cannot import
// that file (it imports the SVGs), so the values repeat here, and manifest.test.ts keeps them equal.
const ART = { width: 702, height: 654 }
const BUST = { x: 0.307, y: 0.026, size: 0.389 }

// The cut of the app icons: a square 52% of the drawing wide, centred on the head and starting at
// the top edge: head, beard and shoulders. Wider than the bust, so the shoulders carry the icon,
// and narrow enough that the hand with the gold ball (to the right, at 60%) stays out of the corner.
const WIDE_CUT = 0.52
// The maskable icon cuts wider, 60%: inside its 80% square a 52% cut would push the tip of the
// beard out of the circle every mask keeps. The hand shows at its edge, outside that circle.
const MASK_CUT = 0.6
// The part of a maskable icon that every platform's mask keeps: the inner 80%.
const MASK_SAFE = 0.8

// A square of the drawing, in the drawing's own pixels.
interface Cut {
  x: number
  y: number
  side: number
}

const headCentre = (BUST.x + BUST.size / 2) * ART.width
// A square of the given width (a fraction of the drawing), centred on the head, from the top edge.
const headCut = (width: number): Cut => ({ x: headCentre - (width * ART.width) / 2, y: 0, side: width * ART.width })
const wideCut = headCut(WIDE_CUT)
const bustCut: Cut = { x: BUST.x * ART.width, y: BUST.y * ART.height, side: BUST.size * ART.width }

interface Icon {
  file: string
  side: number
  cut: Cut
  // The side of the square the cut fills, as a fraction of the icon; the square is centred.
  inset?: number
  // A white silhouette on a transparent ground, in place of the drawing on the canvas.
  silhouette?: boolean
}

const ICONS: Icon[] = [
  { file: 'icon-192.png', side: 192, cut: wideCut },
  { file: 'icon-512.png', side: 512, cut: wideCut },
  { file: 'apple-touch-icon-180.png', side: 180, cut: wideCut },
  { file: 'maskable-512.png', side: 512, cut: headCut(MASK_CUT), inset: MASK_SAFE },
  { file: 'badge-96.png', side: 96, cut: wideCut, silhouette: true },
  // At this size only a face reads, so the favicons take the bust itself.
  { file: 'favicon-32.png', side: 32, cut: bustCut },
  { file: 'favicon-48.png', side: 48, cut: bustCut },
]

// The canvas of the day theme. Read from the manifest, which manifest.test.ts holds equal to
// --color-canvas of index.css, so the colour is written in one place.
const canvas: string = manifest.background_color ?? fail('The manifest has no background_color to paint the icons with.')

const art = `data:image/svg+xml;base64,${fs.readFileSync(ART_FILE).toString('base64')}`

// The drawing is laid as a background, scaled and shifted so the cut lands on its square. With an
// inset the square is smaller than the icon and the drawing carries on below it to the edge, so he
// still stands on the lower edge; above and beside the head the cut is transparent anyway.
function element(icon: Icon): string {
  const box = icon.side * (icon.inset ?? 1)
  const offset = (icon.side - box) / 2
  const scale = box / icon.cut.side
  const size = `${String(ART.width * scale)}px ${String(ART.height * scale)}px`
  const position = `${String(offset - icon.cut.x * scale)}px ${String(offset - icon.cut.y * scale)}px`
  const paint = icon.silhouette
    ? `background:#fff;-webkit-mask:url(${art}) ${position} / ${size} no-repeat;mask:url(${art}) ${position} / ${size} no-repeat`
    : `background:${canvas} url(${art}) ${position} / ${size} no-repeat`
  return `<div id="${icon.file}" style="width:${String(icon.side)}px;height:${String(icon.side)}px;${paint}"></div>`
}

const html = `<!doctype html><html><body style="margin:0;background:transparent">${ICONS.map(element).join('')}</body></html>`

const browser = await launchChrome()
try {
  const context = await browser.newContext({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 1, colorScheme: 'light' })
  const page = await context.newPage()
  await page.setContent(html, { waitUntil: 'load' })
  fs.mkdirSync(OUT, { recursive: true })
  for (const icon of ICONS) {
    await page.locator(`[id="${icon.file}"]`).screenshot({ path: path.join(OUT, icon.file), omitBackground: icon.silhouette === true })
    console.log(`${icon.file}: ${String(icon.side)}x${String(icon.side)}`)
  }
} finally {
  await browser.close()
}
