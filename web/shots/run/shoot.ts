// `npm run shots`: builds the screenshot harness (shots/vite.config.ts), serves it on 127.0.0.1:4258 and
// shoots every scene of shots/scenes.ts in each theme and viewport with the Google Chrome in /Applications,
// into <OUT_DIR>/app/<theme>/<scene>-<width>.png (and <scene>-full-<width>.png for a full scene that scrolls).
// Node runs this file as TypeScript itself (type stripping): imports end in .ts and use no enum or namespace.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type BrowserContext } from 'playwright-core'
import { build, preview, type PreviewServer } from 'vite'
import { NOW_ISO, ZONE } from '../clock.ts'
import { SCENES, THEMES, VIEWPORTS, shotUrl, type Scene, type Theme, type Viewport } from '../scenes.ts'
import { USAGE, parseArgs, type ShotArgs } from './args.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const CONFIG = path.join(here, '../vite.config.ts')
const OUT_DIR = path.resolve(process.env.OUT_DIR ?? path.join(here, '../../.shots'))
const PORT = Number(process.env.SHOTS_PORT ?? 4258)
const BASE = `http://127.0.0.1:${String(PORT)}`
// The device's theme choice (THEME_STORAGE_KEY in src/theme/theme.ts), read by the theme boot script.
const THEME_KEY = 'archi.theme'

interface Job {
  theme: Theme
  scene: Scene
  viewport: Viewport
}

interface Result {
  job: Job
  files: string[]
  error: string | null
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function fail(message: string): never {
  console.error(message)
  process.exit(2)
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
async function settle(page: import('playwright-core').Page, scene: Scene): Promise<void> {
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

// Waits until no finite animation is running (an infinite one, like Archi breathing, never ends), up to 3 s.
async function animationsDone(page: import('playwright-core').Page): Promise<void> {
  for (let waited = 0; waited < 3000; waited += 100) {
    const running = await page.evaluate(
      () => document.getAnimations().filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().iterations ?? Infinity)).length,
    )
    if (running === 0) return
    await sleep(100)
  }
}

async function shoot(browser: Browser, job: Job): Promise<Result> {
  const { theme, scene, viewport } = job
  const size = VIEWPORTS[viewport]
  const files: string[] = []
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
      { key: THEME_KEY, theme, storage: scene.storage ?? {} },
    )
    const page = await context.newPage()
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
    const dir = path.join(OUT_DIR, 'app', theme)
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `${scene.id}-${String(size.width)}.png`)
    await page.screenshot({ path: file })
    files.push(file)
    if (scene.full === true && facts.scrollHeight >= facts.clientHeight + 4) {
      const full = path.join(dir, `${scene.id}-full-${String(size.width)}.png`)
      await page.screenshot({ path: full, fullPage: true })
      files.push(full)
    }
    return { job, files, error: null }
  } catch (error) {
    return { job, files, error: error instanceof Error ? error.message : String(error) }
  } finally {
    await context?.close().catch(() => undefined)
  }
}

async function pool(jobs: Job[], workers: number, run: (job: Job) => Promise<Result>): Promise<Result[]> {
  const results: Result[] = []
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++]
      if (job !== undefined) results.push(await run(job))
    }
  }
  await Promise.all(Array.from({ length: Math.min(workers, jobs.length) }, worker))
  return results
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
      if (error instanceof Error && /in use/i.test(error.message)) fail(`port ${String(PORT)} is in use (set SHOTS_PORT)`)
      throw error
    }
    try {
      browser = await chromium.launch({ channel: 'chrome', headless: true })
    } catch {
      await stop()
      fail('Google Chrome was not found in /Applications. Install it, or run on a machine that has it.')
    }
    const results = await pool(jobs, args.workers, (job) => shoot(browser as Browser, job))
    const failed = results.filter((r) => r.error !== null)
    for (const r of failed) console.error(`FAILED ${r.job.theme}/${r.job.scene.id}-${String(VIEWPORTS[r.job.viewport].width)}: ${r.error ?? ''}`)
    const written = results.reduce((n, r) => n + r.files.length, 0)
    console.log(`${String(written)} of ${String(written + failed.length)} shots written to ${path.join(OUT_DIR, 'app')}`)
    return failed.length > 0 ? 1 : 0
  } finally {
    await stop()
  }
}

process.exitCode = await main()
