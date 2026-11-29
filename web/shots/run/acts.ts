// The interactions a scene can ask for (scene.act): they run in the page after it is ready, before the shot.
// No Node API in here: scenes.test.ts reads ACTS from the browser-side project.
import type { Page } from 'playwright-core'
import type { Viewport } from '../scenes.ts'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type Act = (page: Page, viewport: Viewport) => Promise<void>

// Clicks the first enabled element of `selector` whose text starts with `text`.
export async function clickText(page: Page, selector: string, text: string): Promise<void> {
  const handle = await page.evaluateHandle(
    ({ sel, wanted }) =>
      [...document.querySelectorAll<HTMLButtonElement>(sel)].find(
        (el) => el.textContent.replace(/\s+/g, ' ').trim().startsWith(wanted) && !el.disabled,
      ),
    { sel: selector, wanted: text },
  )
  const element = handle.asElement()
  if (element === null) throw new Error(`no "${text}" in ${selector}`)
  await element.evaluate((el) => {
    el.scrollIntoView({ block: 'center' })
  })
  await sleep(150)
  await element.click()
}

// A dialog is open and has finished its entrance.
export async function openDialog(page: Page): Promise<void> {
  await page.waitForSelector('[role=dialog]', { timeout: 5000 })
  await sleep(900)
}

export const ACTS: Record<string, Act> = {
  // The fixed-hours question: "Yes, I do" opens the small week.
  answerYes: async (page) => {
    await clickText(page, 'main button', 'Yes, I do')
    await sleep(500)
  },
  // The exam screen's collapsed "files" section.
  openMaterials: async (page) => {
    const handle = await page.evaluateHandle(
      () => [...document.querySelectorAll('main button[aria-expanded="false"]')].find((b) => /file|material/i.test(b.textContent)),
    )
    const element = handle.asElement()
    if (element === null) throw new Error('no collapsed materials button')
    await element.evaluate((el) => {
      el.scrollIntoView({ block: 'center' })
    })
    await element.click()
    await sleep(600)
  },
  // The settings' busy times: "Add" opens the dialog.
  addCommitment: async (page) => {
    await clickText(page, 'main button', 'Add')
    await openDialog(page)
  },
}
