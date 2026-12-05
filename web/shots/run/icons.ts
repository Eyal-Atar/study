// `npm run icons`: draws the app icons, the favicons and the notification badge from the WhatsNext
// mark (a black disc with a white arrow on lime, design-language.md section 2), into public/icons/.
// Chrome draws them (the same Chrome as `npm run shots`): one element per file, at the exact size.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchChrome } from './browser.ts'
import { ICONS, iconSvg } from './iconMark.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(here, '../../public/icons')

const element = (icon: (typeof ICONS)[number]): string =>
  `<div id="${icon.file}" style="width:${String(icon.side)}px;height:${String(icon.side)}px">${iconSvg(icon.kind)}</div>`

const html = `<!doctype html><html><body style="margin:0;background:transparent">${ICONS.map(element).join('')}</body></html>`

const browser = await launchChrome()
try {
  const context = await browser.newContext({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 1, colorScheme: 'light' })
  const page = await context.newPage()
  await page.setContent(html, { waitUntil: 'load' })
  fs.mkdirSync(OUT, { recursive: true })
  for (const icon of ICONS) {
    await page.locator(`[id="${icon.file}"]`).screenshot({ path: path.join(OUT, icon.file), omitBackground: icon.kind === 'badge' })
    console.log(`${icon.file}: ${String(icon.side)}x${String(icon.side)}`)
  }
} finally {
  await browser.close()
}
