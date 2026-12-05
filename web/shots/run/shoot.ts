// `npm run shots`: builds the screenshot harness (shots/vite.config.ts), serves it on 127.0.0.1:4258 and
// shoots every scene of shots/scenes.ts in each theme and viewport with the Google Chrome in /Applications,
// into <OUT_DIR>/app/<theme>/<scene>-<width>.png (and <scene>-full-<width>.png for a full scene that scrolls).
// With --keys it walks each scene with Tab instead (keys.ts, keys.md), and with --zoom it shoots each scene with its
// text at 200% (zoom.ts, report-zoom.md): two runs of their own, since they change the page (focus, size).
// Node runs this file as TypeScript itself (type stripping): imports end in .ts and use no enum or namespace.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import type { Browser, BrowserContext, Page } from 'playwright-core'
import { build, preview, type PreviewServer } from 'vite'
import { NOW_ISO, ZONE } from '../clock.ts'
import { THEME_STORAGE_KEY } from '../../src/theme/theme.ts'
import { SNAPSHOT_KEY } from '../../src/offline/snapshot.ts'
import { SHOTS_PORT, shotsPort } from '../port.ts'
import { SCENES, THEMES, VIEWPORTS, findScene, shotUrl, snapshotSourceId, type Scene, type Theme, type Viewport } from '../scenes.ts'
import { USAGE, parseArgs, type ShotArgs } from './args.ts'
import { ACTS, parseAct } from './acts.ts'
import { animationsDone, fail, launchChrome, sleep } from './browser.ts'
import { axeVerdict, consoleVerdict, documentedExceptions, offScaleText, overflowOf, smallTargets } from './checks.ts'
import { runAxe } from './axe.ts'
import { collectPageFacts, runInPage } from './inPage.ts'
import { keysVerdict, walkKeys } from './keys.ts'
import { BIG_TEXT_CSS, ZOOM_MODES, actProblem, collectSheets, zoomVerdict, type ZoomMode } from './zoom.ts'
import {
  exitCode,
  formatKeysReport,
  formatReport,
  formatZoomReport,
  keysExitCode,
  zoomExitCode,
  type KeysRow,
  type ReportMeta,
  type ShotRow,
  type ZoomRow,
} from './report.ts'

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

// Ready when the scene's selector is there, or else when the page's text is the same three times in a row. A
// selector that never comes fails the shot: what it would show is not what the scene is about.
async function settle(page: Page, scene: Scene): Promise<void> {
  if (scene.ready !== undefined) {
    const ready = scene.ready
    await page.waitForSelector(ready, { timeout: 20000 }).catch(() => {
      throw new Error(`READY MISSING: ${ready} did not appear within 20 s`)
    })
    return
  }
  // A failed load is asked again twice (queryClient.ts, 1 s and 2 s later) before ErrorState shows: while it is a
  // skeleton the text does not change, so wait for the alert itself. An error screen without one names its own
  // `ready` selector.
  if (scene.state === 'error') {
    await page.waitForSelector('[role=alert]', { timeout: 10000 }).catch(() => {
      throw new Error('ALERT MISSING: [role=alert] did not appear within 10 s (give the scene a ready selector if its screen has none)')
    })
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

interface ContextOptions {
  scene: Scene
  viewport: Viewport
  theme: Theme
  // The device snapshot to start from, with navigator.onLine false (a scene with prepare: 'snapshot').
  snapshot?: string
  // Another window than the viewport's (--zoom's desktop-200: 640x400 at device scale 2).
  window?: { width: number; height: number; scale: number; mobile: boolean }
}

// A browser context of one scene: the viewport, the frozen clock and zone, the theme and the scene's storage, all
// set before any script of the page runs.
async function newShotContext(browser: Browser, { scene, viewport, theme, snapshot, window: own }: ContextOptions): Promise<BrowserContext> {
  const size = own ?? { ...VIEWPORTS[viewport], scale: 1 }
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.scale,
    isMobile: size.mobile,
    hasTouch: size.mobile,
    timezoneId: ZONE,
    locale: 'en-IL',
    colorScheme: 'light',
    reducedMotion: scene.reduced === true ? 'reduce' : 'no-preference',
  })
  await context.clock.setFixedTime(new Date(scene.clock ?? NOW_ISO))
  const storage = snapshot === undefined ? (scene.storage ?? {}) : { ...scene.storage, [SNAPSHOT_KEY]: snapshot }
  await context.addInitScript(
    ({ key, theme: choice, storage: entries, offline }) => {
      try {
        window.localStorage.setItem(key, choice)
        for (const [name, value] of Object.entries(entries)) window.localStorage.setItem(name, value)
      } catch {
        // No storage: the boot script falls back to Auto, and the theme check below fails the shot.
      }
      // The app starts with no network, as on a phone without reception, while the harness's own files still load.
      if (offline) Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => false })
    },
    { key: THEME_STORAGE_KEY, theme, storage, offline: snapshot !== undefined },
  )
  return context
}

// The snapshot that a visit leaves on the device, in the same viewport and theme: the page is ready, and then more
// than WRITE_DELAY_MS (1 s) passes so that the snapshot is written. The visit is to the calendar, or, for a scene of
// the daily screens (W04: /next and every route under it, the focus screen and the new calendar too), to the main
// screen: snapshotSourceId in scenes.ts chooses and says why, unless the scene names the visit itself (snapshotFrom).
async function snapshotOf(browser: Browser, target: Scene, viewport: Viewport, theme: Theme): Promise<string> {
  const sourceId = target.snapshotFrom ?? snapshotSourceId(target.route)
  const source = findScene(sourceId)
  if (source === undefined) throw new Error(`SNAPSHOT MISSING: no ${sourceId} scene to write it`)
  const context = await newShotContext(browser, { scene: { ...source, clock: target.clock }, viewport, theme })
  try {
    const page = await context.newPage()
    await page.goto(BASE + shotUrl(source), { waitUntil: 'load' })
    await settle(page, source)
    await sleep(1500)
    const value = await page.evaluate((key) => window.localStorage.getItem(key), SNAPSHOT_KEY)
    if (value === null) throw new Error(`SNAPSHOT MISSING: ${SNAPSHOT_KEY} was not written by ${sourceId}`)
    return value
  } finally {
    await context.close().catch(() => undefined)
  }
}

// The page is ready as in a data scene; then the browser goes offline, and the shot waits for the notice of the
// shell (AppShell shows it above every screen of an onboarded user, not in the onboarding and not outside the
// shell) or the scene's own offlineReady selector, or a moment for a screen without either.
async function goOffline(page: Page, context: BrowserContext, scene: Scene): Promise<void> {
  await context.setOffline(true)
  if (scene.user !== 'onboarded' && scene.offlineReady === undefined) {
    await sleep(800)
    return
  }
  const mark = scene.offlineReady ?? '[data-offline-notice]'
  await page.waitForSelector(mark, { timeout: 3000 }).catch(() => {
    throw new Error(`OFFLINE MARK MISSING: ${mark} did not appear within 3 s of going offline`)
  })
  await sleep(400)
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
  documentedTargets: [],
  offScale: [],
  documented: [],
  axe: [],
  axeAllowed: [],
  contrast: { checked: 0, ok: 0, fail: [], ariaHidden: 0, ariaHiddenLow: [], disabled: 0, disabledLow: [], min: 0 },
})

// Console errors and warnings of a page, and failed requests of ours, as they come.
function listen(page: Page): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const ours = (url: string) => new URL(url).origin === BASE
  page.on('console', (message) => {
    // A failed request of ours is recorded by the response and requestfailed handlers below; the browser's own line
    // about it would count the same failure twice.
    if (message.type() === 'error' && /^Failed to load resource/.test(message.text()) && ours(message.location().url)) return
    if (message.type() === 'error') errors.push(message.text())
    else if (message.type() === 'warning') warnings.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('requestfailed', (request) => {
    if (ours(request.url())) errors.push(`request failed: ${request.url()}`)
  })
  page.on('response', (response) => {
    if (response.status() >= 400 && ours(response.url())) errors.push(`${String(response.status())} ${response.url()}`)
  })
  return { errors, warnings }
}

// The scene as its shot shows it: loaded, ready, its act done, offline if it says so, and its animations over. Throws
// THEME MISMATCH and STYLES MISSING. `beforeSettle` runs after the load and before the page is waited for (--zoom's
// bigger text). With `onActError` an act that throws is handed to it and the scene goes on as the act left it (--zoom:
// a button that the bigger text covers is a finding, not a failed shot).
async function openScene(
  page: Page,
  context: BrowserContext,
  { scene, viewport, theme }: Job,
  { beforeSettle, onActError }: { beforeSettle?: (page: Page) => Promise<void>; onActError?: (error: unknown) => void } = {},
): Promise<{ scrollHeight: number; clientHeight: number }> {
  await page.goto(BASE + shotUrl(scene), { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await beforeSettle?.(page)
  await settle(page, scene)
  if (scene.act !== undefined) {
    const { name, arg } = parseAct(scene.act)
    const act = ACTS[name]
    if (act === undefined) throw new Error(`scene ${scene.id}: no act "${name}" in shots/run/acts.ts`)
    try {
      await act(page, viewport, arg)
    } catch (error) {
      if (onActError === undefined) throw error
      onActError(error)
    }
    await sleep(300)
  }
  if (scene.state === 'offline') await goOffline(page, context, scene)
  await animationsDone(page)
  const facts = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? '',
    background: getComputedStyle(document.body).backgroundColor,
    scrollHeight: document.documentElement.scrollHeight,
    clientHeight: document.documentElement.clientHeight,
  }))
  if (facts.theme !== theme) throw new Error(`THEME MISMATCH: <html data-theme> is "${facts.theme}", expected ${theme}`)
  if (facts.background === 'rgba(0, 0, 0, 0)') throw new Error('STYLES MISSING: <body> has no background')
  return facts
}

async function shoot(browser: Browser, job: Job, grey: boolean): Promise<ShotRow> {
  const { theme, scene, viewport } = job
  const size = VIEWPORTS[viewport]
  const files: string[] = []
  let errors: string[] = []
  let warnings: string[] = []
  let context: BrowserContext | null = null
  try {
    const snapshot = scene.prepare === 'snapshot' ? await snapshotOf(browser, scene, viewport, theme) : undefined
    context = await newShotContext(browser, { scene, viewport, theme, snapshot })
    const page = await context.newPage()
    ;({ errors, warnings } = listen(page))
    const facts = await openScene(page, context, job)
    const pageFacts = await runInPage(page, collectPageFacts, undefined)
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
    const axe = axeVerdict(await runAxe(page), scene.allowAxe)
    if (grey) {
      await page.addStyleTag({ content: 'html { filter: grayscale(1) !important; }' })
      const greyFile = path.join(dir, `${scene.id}-${String(size.width)}-grey.png`)
      await page.screenshot({ path: greyFile })
      files.push(greyFile)
    }
    const verdict = consoleVerdict(errors, scene.allowConsole)
    const targets = smallTargets(pageFacts.targets)
    return {
      ...blankRow(job, files),
      consoleErrors: verdict.failing,
      consoleAllowed: verdict.allowed,
      consoleWarnings: warnings,
      overflow: overflowOf(pageFacts),
      smallTargets: targets.small,
      inlineLinks: targets.inline,
      documentedTargets: targets.documented,
      offScale: offScaleText(pageFacts.texts),
      documented: documentedExceptions(pageFacts.texts),
      contrast: pageFacts.contrast,
      axe: axe.failing,
      axeAllowed: axe.allowed,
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

// ---- --zoom: each scene at 200% (zoom.ts), into <OUT_DIR>/app/zoom/<scene>-<mode>.png (zoom/<theme>/ for dusk).

interface ZoomJob extends Job {
  mode: ZoomMode
}

function zoomJobsOf(args: ShotArgs): ZoomJob[] {
  const modes = Object.keys(ZOOM_MODES) as ZoomMode[]
  return jobsOf(args).flatMap((job) => modes.filter((mode) => ZOOM_MODES[mode].viewport === job.viewport).map((mode) => ({ ...job, mode })))
}

async function shootZoom(browser: Browser, job: ZoomJob): Promise<ZoomRow> {
  const { theme, scene, viewport, mode } = job
  const spec = ZOOM_MODES[mode]
  const dir = path.join(APP_DIR, 'zoom', theme === 'day' ? '' : theme)
  const file = path.join(dir, `${scene.id}-${mode}.png`)
  const row: ZoomRow = { scene: scene.id, theme, mode, file: '', error: null, consoleErrors: [], overflowPx: 0, sheetOutsidePx: 0, offscreen: [], sheetsOutside: [], actError: null, allowed: null, failing: false }
  let actError: string | null = null
  let errors: string[] = []
  let context: BrowserContext | null = null
  try {
    const snapshot = scene.prepare === 'snapshot' ? await snapshotOf(browser, scene, viewport, theme) : undefined
    context = await newShotContext(browser, { scene, viewport, theme, snapshot, window: spec })
    const page = await context.newPage()
    ;({ errors } = listen(page))
    await openScene(page, context, { ...job, viewport: spec.layout }, {
      beforeSettle: async (p) => {
        if (spec.bigText) await p.addStyleTag({ content: BIG_TEXT_CSS })
      },
      onActError: (error) => {
        actError = actProblem(error instanceof Error ? error.message : String(error))
      },
    })
    const facts = await runInPage(page, collectPageFacts, undefined)
    const sheets = await runInPage(page, collectSheets, undefined)
    fs.mkdirSync(dir, { recursive: true })
    await page.screenshot({ path: file })
    const verdict = zoomVerdict({ scrollWidth: facts.scrollWidth, clientWidth: facts.clientWidth, offscreen: facts.offscreen, ...sheets }, scene.allowZoom, actError)
    return { ...row, ...verdict, file: path.relative(APP_DIR, file), consoleErrors: consoleVerdict(errors, scene.allowConsole).failing }
  } catch (error) {
    return { ...row, error: error instanceof Error ? error.message : String(error), consoleErrors: consoleVerdict(errors, scene.allowConsole).failing }
  } finally {
    await context?.close().catch(() => undefined)
  }
}

// ---- --keys: each scene walked with Tab (keys.ts); the page at the end of the walk into <OUT_DIR>/app/keys/<scene>-<width>.png.

async function walkScene(browser: Browser, job: Job): Promise<KeysRow> {
  const { theme, scene, viewport } = job
  const width = VIEWPORTS[viewport].width
  const row: KeysRow = { scene: scene.id, viewport, width, file: '', error: null, consoleErrors: [], stops: [], closed: false, dialogOpen: false, failing: [], unreached: [], allowed: [], ringUnknown: 0 }
  let errors: string[] = []
  let context: BrowserContext | null = null
  try {
    const snapshot = scene.prepare === 'snapshot' ? await snapshotOf(browser, scene, viewport, theme) : undefined
    context = await newShotContext(browser, { scene, viewport, theme, snapshot })
    const page = await context.newPage()
    ;({ errors } = listen(page))
    await openScene(page, context, job)
    const walk = await walkKeys(page)
    const dir = path.join(APP_DIR, 'keys')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `${scene.id}-${String(width)}.png`)
    await page.screenshot({ path: file })
    return {
      ...row,
      ...keysVerdict(walk, scene.allowKeys),
      file: path.relative(APP_DIR, file),
      stops: walk.stops,
      closed: walk.closed,
      dialogOpen: walk.dialogOpen,
      consoleErrors: consoleVerdict(errors, scene.allowConsole).failing,
    }
  } catch (error) {
    return { ...row, error: error instanceof Error ? error.message : String(error), consoleErrors: consoleVerdict(errors, scene.allowConsole).failing }
  } finally {
    await context?.close().catch(() => undefined)
  }
}

async function pool<J, R>(jobs: J[], workers: number, run: (job: J) => Promise<R>): Promise<R[]> {
  const results: R[] = []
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
    `documented targets ${String(count((r) => r.documentedTargets.length))}`,
    `off-scale sizes ${String(count((r) => r.offScale.length))}`,
    `contrast fails ${String(count((r) => r.contrast.fail.length))}`,
    `axe violations ${String(count((r) => r.axe.reduce((n, f) => n + f.count, 0)))}`,
  ].join(', ')
}

// The report of each run, by its name: report, keys or report-zoom, with -filtered after it for a run with --filter.
function write(name: string, filter: string, markdown: string, rows: unknown): string {
  const base = filter === '' ? name : `${name}-filtered`
  fs.mkdirSync(APP_DIR, { recursive: true })
  fs.writeFileSync(path.join(APP_DIR, `${base}.md`), markdown)
  fs.writeFileSync(path.join(APP_DIR, `${base}.json`), JSON.stringify(rows, null, 2) + '\n')
  return path.join(APP_DIR, `${base}.md`)
}

async function runShots(chrome: Browser, args: ShotArgs, jobs: Job[], meta: ReportMeta, strict: boolean): Promise<number> {
  const rows = await pool(jobs, args.workers, (job) => shoot(chrome, job, args.grey))
  const failed = rows.filter((r) => r.error !== null)
  for (const r of failed) console.error(`FAILED ${r.theme}/${r.scene}-${String(r.width)}: ${r.error ?? ''}`)
  for (const r of rows) for (const m of r.consoleErrors) console.error(`CONSOLE ${r.theme}/${r.scene}-${String(r.width)}: ${m}`)
  const written = rows.reduce((n, r) => n + r.files.length, 0)
  console.log(`${String(written)} files written for ${String(rows.length - failed.length)} of ${String(rows.length)} shots to ${APP_DIR}`)
  const report = write('report', args.match, formatReport(rows, meta), rows)
  console.log(`${summary(rows)}\nreport: ${report}`)
  return exitCode(rows, { strict })
}

async function runZoom(chrome: Browser, args: ShotArgs, meta: ReportMeta, strict: boolean): Promise<number> {
  const rows = await pool(zoomJobsOf(args), args.workers, (job) => shootZoom(chrome, job))
  for (const r of rows) if (r.error !== null) console.error(`FAILED zoom ${r.theme}/${r.scene}-${r.mode}: ${r.error}`)
  for (const r of rows) for (const m of r.consoleErrors) console.error(`CONSOLE zoom ${r.theme}/${r.scene}-${r.mode}: ${m}`)
  const report = write('report-zoom', args.match, formatZoomReport(rows, meta), rows)
  const over = (pick: (r: ZoomRow) => boolean) => String(rows.filter(pick).length)
  console.log(
    `${String(rows.length)} zoomed shots: horizontal scroll ${over((r) => r.overflowPx > 0)}, sheet outside ${over((r) => r.sheetOutsidePx > 0)}, allowed ${over((r) => r.allowed !== null)}\nreport: ${report}`,
  )
  return zoomExitCode(rows, { strict })
}

async function runKeys(chrome: Browser, args: ShotArgs, jobs: Job[], meta: ReportMeta, strict: boolean): Promise<number> {
  const rows = await pool(jobs, args.workers, (job) => walkScene(chrome, job))
  for (const r of rows) if (r.error !== null) console.error(`FAILED keys ${r.scene}-${String(r.width)}: ${r.error}`)
  for (const r of rows) for (const m of r.consoleErrors) console.error(`CONSOLE keys ${r.scene}-${String(r.width)}: ${m}`)
  const report = write('keys', args.match, formatKeysReport(rows, meta), rows)
  const count = (kind: string) => String(rows.reduce((n, r) => n + r.failing.filter((f) => f.kind === kind).length, 0))
  console.log(
    `${String(rows.length)} walks: lost ${count('lost')}, hidden ${count('hidden')}, no ring ${count('noRing')}, escaped ${count('escaped')}, unreached ${String(rows.reduce((n, r) => n + r.unreached.length, 0))}\nreport: ${report}`,
  )
  return keysExitCode(rows, { strict })
}

async function main(): Promise<number> {
  try {
    shotsPort(process.env.SHOTS_PORT)
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error))
  }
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
    const meta = { date: new Date().toISOString(), commit: commitOf(), theme: args.theme, viewport: args.viewport, filter: args.match }
    const strict = process.env.SHOTS_STRICT === '1'
    if (args.zoom) return await runZoom(browser, args, meta, strict)
    if (args.keys) return await runKeys(browser, args, jobs, meta, strict)
    return await runShots(browser, args, jobs, meta, strict)
  } finally {
    await stop()
  }
}

process.exitCode = await main()
