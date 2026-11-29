// `npm run shots`: builds the screenshot harness (shots/vite.config.ts), serves it on 127.0.0.1:4258 and
// shoots every scene of shots/scenes.ts in each theme and viewport with the Google Chrome in /Applications,
// into <OUT_DIR>/app/<theme>/<scene>-<width>.png (and <scene>-full-<width>.png for a full scene that scrolls).
// Node runs this file as TypeScript itself (type stripping): imports end in .ts and use no enum or namespace.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { build, preview, type PreviewServer } from 'vite'
import { NOW_ISO, ZONE } from '../clock.ts'
import { THEME_STORAGE_KEY } from '../../src/theme/theme.ts'
import { SHOTS_PORT } from '../port.ts'
import { SCENES, THEMES, VIEWPORTS, shotUrl, type Scene, type Theme, type Viewport } from '../scenes.ts'
import { USAGE, parseArgs, type ShotArgs } from './args.ts'
import { animationsDone, fail, launchChrome, sleep } from './browser.ts'
import { consoleVerdict, offScaleText, overflowOf, smallTargets } from './checks.ts'
import { collectPageFacts } from './inPage.ts'
import { exitCode, formatReport, type ShotRow } from './report.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const CONFIG = path.join(here, '../vite.config.ts')
const OUT_DIR = path.resolve(process.env.OUT_DIR ?? path.join(here, '../../.shots'))
const BASE = `http://127.0.0.1:${String(SHOTS_PORT)}`
const APP_DIR = path.join(OUT_DIR, 'app')

interface Job {
  theme: Theme
  scene: Scene
  viewport: Viewport
}

function jobsOf(args: ShotArgs): Job[] {
  const themes = args.theme === 'both' ? THEMES : [args.theme]
  const viewports: readonly Viewport[] = args.viewport === 'both' ? ['phone', 'desktop'] : [args.viewport]
  const jobs: Job[] = []
  for (const theme of themes) {
    for (const scene of SCENES) {
      if (!scene.id.includes(args.match)) continue
      for (const viewport of scene.viewports ?? ['phone', 'desktop']) {
        if (viewports.includes(viewport)) jobs.push({ theme, scene, viewport })
      }
    }
  }
  return jobs
}

// Ready when the scene's selector is there, or else when the page's text is the same three times in a row.
async function settle(page: Page, scene: Scene): Promise<void> {
  if (scene.ready !== undefined) {
    await page.waitForSelector(scene.ready, { timeout: 20000 })
    return
  }
  let last = ''
  let stable = 0
  for (let i = 0; i < 40 && stable < 3; i++) {
    await sleep(170)
    const text = await page.evaluate(() => document.body.innerText)
    stable = text === last ? stable + 1 : 0
    last = text
  }
}

const blankRow = (job: Job, files: string[]): ShotRow => ({
  scene: job.scene.id,
  theme: job.theme,
  viewport: job.viewport,
  width: VIEWPORTS[job.viewport].width,
  file: files[0] === undefined ? '' : path.relative(APP_DIR, files[0]),
  files: files.map((f) => path.relative(APP_DIR, f)),
  error: null,
  consoleErrors: [],
  consoleAllowed: [],
  consoleWarnings: [],
  overflow: { scroll: false, px: 0, elements: [] },
  smallTargets: [],
  inlineLinks: [],
  offScale: [],
  contrast: { checked: 0, ok: 0, fail: [], ariaHidden: 0, ariaHiddenLow: [], disabled: 0, disabledLow: [], min: 0 },
})

async function shoot(browser: Browser, job: Job, grey: boolean): Promise<ShotRow> {
  const { theme, scene, viewport } = job
  const size = VIEWPORTS[viewport]
  const files: string[] = []
  const errors: string[] = []
  const warnings: string[] = []
  let context: BrowserContext | null = null
  try {
    context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
      isMobile: size.mobile,
      hasTouch: size.mobile,
      timezoneId: ZONE,
      locale: 'en-IL',
      colorScheme: 'light',
      reducedMotion: scene.reduced === true ? 'reduce' : 'no-preference',
    })
    await context.clock.setFixedTime(new Date(scene.clock ?? NOW_ISO))
    await context.addInitScript(
      ({ key, theme: choice, storage }) => {
        try {
          window.localStorage.setItem(key, choice)
          for (const [name, value] of Object.entries(storage)) window.localStorage.setItem(name, value)
        } catch {
          // No storage: the boot script falls back to Auto, and the theme check below fails the shot.
        }
      },
      { key: THEME_STORAGE_KEY, theme, storage: scene.storage ?? {} },
    )
    const page = await context.newPage()
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
      else if (message.type() === 'warning') warnings.push(message.text())
    })
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
    const ours = (url: string) => new URL(url).origin === BASE
    page.on('requestfailed', (request) => {
      if (ours(request.url())) errors.push(`request failed: ${request.url()}`)
    })
    page.on('response', (response) => {
      if (response.status() >= 400 && ours(response.url())) errors.push(`${String(response.status())} ${response.url()}`)
    })
    await page.goto(BASE + shotUrl(scene), { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await settle(page, scene)
    await animationsDone(page)
    const facts = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme ?? '',
      background: getComputedStyle(document.body).backgroundColor,
      scrollHeight: document.documentElement.scrollHeight,
      clientHeight: document.documentElement.clientHeight,
    }))
    if (facts.theme !== theme) throw new Error(`THEME MISMATCH: <html data-theme> is "${facts.theme}", expected ${theme}`)
    if (facts.background === 'rgba(0, 0, 0, 0)') throw new Error('STYLES MISSING: <body> has no background')
    const page_ = await page.evaluate(collectPageFacts)
    const dir = path.join(APP_DIR, theme)
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `${scene.id}-${String(size.width)}.png`)
    await page.screenshot({ path: file })
    files.push(file)
    if (scene.full === true && facts.scrollHeight >= facts.clientHeight + 4) {
      const full = path.join(dir, `${scene.id}-full-${String(size.width)}.png`)
      await page.screenshot({ path: full, fullPage: true })
      files.push(full)
    }
    if (grey) {
      await page.addStyleTag({ content: 'html { filter: grayscale(1) !important; }' })
      const greyFile = path.join(dir, `${scene.id}-${String(size.width)}-grey.png`)
      await page.screenshot({ path: greyFile })
      files.push(greyFile)
    }
    const verdict = consoleVerdict(errors, scene.allowConsole)
    const targets = smallTargets(page_.targets)
    return {
      ...blankRow(job, files),
      consoleErrors: verdict.failing,
      consoleAllowed: verdict.allowed,
      consoleWarnings: warnings,
      overflow: overflowOf(page_),
      smallTargets: targets.small,
      inlineLinks: targets.inline,
      offScale: offScaleText(page_.texts),
      contrast: page_.contrast,
    }
  } catch (error) {
    const verdict = consoleVerdict(errors, scene.allowConsole)
    return {
      ...blankRow(job, files),
      error: error instanceof Error ? error.message : String(error),
      consoleErrors: verdict.failing,
      consoleAllowed: verdict.allowed,
      consoleWarnings: warnings,
    }
  } finally {
    await context?.close().catch(() => undefined)
  }
}

async function pool(jobs: Job[], workers: number, run: (job: Job) => Promise<ShotRow>): Promise<ShotRow[]> {
  const results: ShotRow[] = []
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      const index = next++
      const job = jobs[index]
      if (job !== undefined) results[index] = await run(job)
    }
  }
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, worker))
  return results
}

function commitOf(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}

function summary(rows: readonly ShotRow[]): string {
  const count = (pick: (r: ShotRow) => number) => rows.reduce((n, r) => n + pick(r), 0)
  return [
    `console errors ${String(count((r) => r.consoleErrors.length))}`,
    `horizontal scroll ${String(rows.filter((r) => r.overflow.scroll).length)}`,
    `small targets ${String(count((r) => r.smallTargets.filter((t) => !t.disabled).length))}`,
    `off-scale sizes ${String(count((r) => r.offScale.length))}`,
    `contrast fails ${String(count((r) => r.contrast.fail.length))}`,
  ].join(', ')
}

async function main(): Promise<number> {
  let args: ShotArgs
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    fail(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`)
  }
  const jobs = jobsOf(args)
  if (jobs.length === 0) fail(`no scene matches "${args.match}"`)

  if (args.build) await build({ configFile: CONFIG, logLevel: 'warn' })

  let server: PreviewServer | null = null
  let browser: Browser | null = null
  const stop = async () => {
    await browser?.close().catch(() => undefined)
    await server?.close().catch(() => undefined)
  }
  process.once('SIGINT', () => {
    void stop().then(() => process.exit(130))
  })
  try {
    try {
      server = await preview({ configFile: CONFIG, logLevel: 'warn' })
    } catch (error) {
      if (error instanceof Error && /in use/i.test(error.message)) fail(`port ${String(SHOTS_PORT)} is in use (set SHOTS_PORT)`)
      throw error
    }
    browser = await launchChrome(stop)
    const chrome = browser
    const rows = await pool(jobs, args.workers, (job) => shoot(chrome, job, args.grey))
    const failed = rows.filter((r) => r.error !== null)
    for (const r of failed) console.error(`FAILED ${r.theme}/${r.scene}-${String(r.width)}: ${r.error ?? ''}`)
    for (const r of rows) for (const m of r.consoleErrors) console.error(`CONSOLE ${r.theme}/${r.scene}-${String(r.width)}: ${m}`)
    const written = rows.reduce((n, r) => n + r.files.length, 0)
    console.log(`${String(written)} files written for ${String(rows.length - failed.length)} of ${String(rows.length)} shots to ${APP_DIR}`)
    const name = args.match === '' ? 'report' : 'report-filtered'
    const meta = { date: new Date().toISOString(), commit: commitOf(), theme: args.theme, viewport: args.viewport, filter: args.match }
    fs.mkdirSync(APP_DIR, { recursive: true })
    fs.writeFileSync(path.join(APP_DIR, `${name}.md`), formatReport(rows, meta))
    fs.writeFileSync(path.join(APP_DIR, `${name}.json`), JSON.stringify(rows, null, 2) + '\n')
    console.log(`${summary(rows)}\nreport: ${path.join(APP_DIR, `${name}.md`)}`)
    return exitCode(rows, { strict: process.env.SHOTS_STRICT === '1' })
  } finally {
    await stop()
  }
}

process.exitCode = await main()
