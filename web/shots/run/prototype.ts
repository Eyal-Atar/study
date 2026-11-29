// `npm run shots:prototype`: shoots every .shot of the approved prototype (docs/design/prototype/all-screens.html)
// at 1440x900, in day only, to <OUT_DIR>/prototype/<section id>-<nn>.png, with an index.md that says what each one is.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { animationsDone, launchChrome } from './browser.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const OUT_DIR = path.resolve(process.env.OUT_DIR ?? path.join(here, '../../.shots'))
const PROTOTYPE = path.resolve(here, '../../../docs/design/prototype/all-screens.html')
const OUT = path.join(OUT_DIR, 'prototype')

const browser = await launchChrome()
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' })
  const page = await context.newPage()
  await page.goto(pathToFileURL(PROTOTYPE).href, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await animationsDone(page)
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(OUT, { recursive: true })
  const lines = ['# The prototype, one file per shot', '']
  const bands = await page.locator('section.band').all()
  for (const band of bands) {
    const id = (await band.getAttribute('id')) ?? 'band'
    const title = ((await band.locator('h2').first().textContent()) ?? '').trim()
    const shots = await band.locator('.shot').all()
    let n = 0
    for (const shot of shots) {
      n++
      const name = `${id}-${String(n).padStart(2, '0')}.png`
      await shot.screenshot({ path: path.join(OUT, name) })
      const caption = await shot.evaluate((el) => {
        const cap = el.querySelector('.cap')?.cloneNode(true)
        if (!(cap instanceof HTMLElement)) return ''
        cap.querySelector('small')?.remove()
        return cap.textContent.replace(/\s+/g, ' ').trim()
      })
      lines.push(`- ${name}: ${title}${caption === '' ? '' : ` | ${caption}`}`)
    }
  }
  fs.writeFileSync(path.join(OUT, 'index.md'), lines.join('\n') + '\n')
  console.log(`${String(lines.length - 2)} prototype shots written to ${OUT}`)
  await context.close()
} finally {
  await browser.close()
}
