// Shared by the runners: the Chrome in /Applications, a pause, and the wait for finite animations.
import { chromium, type Browser, type Page } from 'playwright-core'

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function fail(message: string): never {
  console.error(message)
  process.exit(2)
}

// Exit 2 with the reason when Chrome cannot start; `cleanup` runs first (a server to close).
export async function launchChrome(cleanup?: () => Promise<void>): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true })
  } catch (error) {
    await cleanup?.()
    const reason = error instanceof Error ? error.message : String(error)
    return fail(`Google Chrome was not found in /Applications. Install it, or run on a machine that has it.\n${reason}`)
  }
}

// Waits until no finite animation is running (an infinite one, like Archi breathing, never ends), up to 3 s.
export async function animationsDone(page: Page): Promise<void> {
  for (let waited = 0; waited < 3000; waited += 100) {
    const running = await page.evaluate(
      () => document.getAnimations().filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().iterations ?? Infinity)).length,
    )
    if (running === 0) return
    await sleep(100)
  }
}
