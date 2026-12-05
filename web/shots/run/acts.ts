// The interactions a scene can ask for (scene.act): they run in the page after it is ready, before the shot.
// No Node API in here: scenes.test.ts reads ACTS from the browser-side project.
import type { Page } from 'playwright-core'
import type { Viewport } from '../scenes.ts'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// `arg` is what comes after the first ':' of scene.act: 'pressBlock:b7' runs pressBlock with 'b7'.
export type Act = (page: Page, viewport: Viewport, arg?: string) => Promise<void>

export function parseAct(act: string): { name: string; arg: string | undefined } {
  const colon = act.indexOf(':')
  return colon < 0 ? { name: act, arg: undefined } : { name: act.slice(0, colon), arg: act.slice(colon + 1) }
}

function needArg(name: string, arg: string | undefined): string {
  if (arg === undefined || arg === '') throw new Error(`act ${name} needs an argument (${name}:<id>)`)
  return arg
}

// The box of the first element of `selector`, scrolled to the middle of the screen.
async function boxOf(page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const element = await page.$(selector)
  if (element === null) throw new Error(`no element ${selector}`)
  await element.evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'nearest' })
  })
  await sleep(250)
  const box = await element.boundingBox()
  if (box === null) throw new Error(`${selector} has no box`)
  return box
}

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

// A button that is on the computer's side panel, and inside the "Today’s blocks" sheet on a phone.
async function clickSideAction(page: Page, viewport: Viewport, text: string): Promise<void> {
  if (viewport === 'phone') {
    await clickText(page, 'button', 'Today’s blocks')
    await openDialog(page)
    await clickText(page, '[role=dialog] button', text)
  } else {
    await clickText(page, 'aside button', text)
  }
}

export const ACTS: Record<string, Act> = {
  // The progress board's folded "See all badges" section (the page scrolls back up before the full-page shot).
  openBadges: async (page) => {
    await clickText(page, 'main h3 button', 'See all')
    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    await sleep(400)
  },
  // The fixed-hours question: "Yes, I do" opens the small week.
  answerYes: async (page) => {
    await clickText(page, 'main button', 'Yes, I do')
    await sleep(500)
  },
  // Onboarding step 1: "Very hard" in the difficulty row, scrolled to the middle of the screen so the
  // selected (semibold) caption is seen above the sticky bar.
  pickVeryHard: async (page) => {
    await clickText(page, 'main label', 'Very hard')
    await sleep(300)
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
  // S58: the settings' folded sections and the export row, opened for the shot: Reminders, Appearance
  // and "Export your data" (the page scrolls back up before the full-page shot).
  openSettings: async (page) => {
    await clickText(page, 'main h2 button', 'Reminders')
    await clickText(page, 'main h2 button', 'Appearance')
    await clickText(page, 'main button', 'Export your data')
    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    await sleep(400)
  },
  // S62: the exam screen with a reanalysis draft waiting: "Show the change" opens the preview dialog (AnalysisPreview).
  openAnalysisPreview: async (page) => {
    await clickText(page, 'main button', 'Show the change')
    await page.waitForSelector('[role=dialog]', { timeout: 5000 })
    await sleep(600)
  },
  // S62: the "Hours a day" preference row opened, so the Stepper is shot inside the settings card.
  openHours: async (page) => {
    await clickText(page, 'main h3 button', 'Hours a day')
    await sleep(500)
  },
  // S48: the last preference row opened: what I measure about the student, in words.
  openPace: async (page) => {
    await clickText(page, 'main h3 button', 'How much you finish')
    await sleep(500)
  },
  // The exam screen: the actions menu of the first task (TaskRow's IconButton, named "Actions: <title>"), opened from
  // the keyboard as a keyboard user opens it: the focus on the button, then Enter (React Aria then focuses the first item).
  openTaskMenu: async (page) => {
    await boxOf(page, 'main button[aria-label^="Actions: "]')
    await page.focus('main button[aria-label^="Actions: "]')
    await page.keyboard.press('Enter')
    await page.waitForSelector('[role=menu]', { timeout: 5000 })
    await sleep(600)
  },
  // The exam screen: the edit form of the task whose "Actions: <title>" button starts with the argument (S47: a recall,
  // whose kind is shown as text and not chosen). The menu is opened and "Edit" pressed, as a user does.
  editTask: async (page, _viewport, arg) => {
    const selector = `main button[aria-label^="Actions: "][aria-label*="${needArg('editTask', arg)}"]`
    await boxOf(page, selector)
    await page.click(selector)
    await page.waitForSelector('[role=menu]', { timeout: 5000 })
    await sleep(400)
    await clickText(page, '[role=menuitem]', 'Edit')
    await page.waitForSelector('main form', { timeout: 5000 })
    await sleep(600)
  },
  // S48: the exams list with the "New exam" form open (the start time empty, with its hint).
  newExam: async (page) => {
    await clickText(page, 'main button', 'New exam')
    await page.waitForSelector('main form', { timeout: 5000 })
    await sleep(400)
  },
  // S48: the exam screen with its details form open (the pencil in the header): the saved start time and its X.
  editExam: async (page) => {
    const selector = 'main button[aria-label="Edit exam details"]'
    await boxOf(page, selector)
    await page.click(selector)
    await page.waitForSelector('main form', { timeout: 5000 })
    await sleep(400)
  },
  // S48: the details form with its saved time half removed (09:--) and "Save" pressed: the save is stopped, the
  // error is under the time field, and the missing segment has the focus (which also scrolls the field into view).
  editExamHalfTime: async (page) => {
    const pencil = 'main button[aria-label="Edit exam details"]'
    await boxOf(page, pencil)
    await page.click(pencil)
    await page.waitForSelector('main form', { timeout: 5000 })
    const minute = 'main form [role=group][dir=ltr] [role=spinbutton][aria-label^="minute"]'
    await boxOf(page, minute)
    await page.focus(minute)
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Backspace')
    await clickText(page, 'main form button', 'Save')
    await sleep(500)
  },
  // S48: a start time typed into the exam form on screen ('typeExamTime:0900'), as a user types it: the hour
  // segment focused, then the four digits. The TimeField's box is the one group that is always left-to-right.
  typeExamTime: async (page, _viewport, arg) => {
    const selector = 'main form [role=group][dir=ltr] [role=spinbutton]'
    await boxOf(page, selector)
    await page.focus(selector)
    await page.keyboard.type(needArg('typeExamTime', arg))
    await sleep(400)
  },
  // The settings' busy times: "Add" opens the dialog.
  addCommitment: async (page) => {
    await clickText(page, 'main button', 'Add')
    await openDialog(page)
  },
  // The calendar's morning review row: "Review" opens it.
  openReview: async (page) => {
    await clickText(page, '[data-banner-row=review] button', 'Review')
    await sleep(600)
  },
  // The calendar's row of a task that did not fit: "Details" opens it.
  openReport: async (page) => {
    await clickText(page, '[data-banner-row=report] button', 'Details')
    await sleep(600)
  },
  // A press on a block that misses its check (at the end of its first line) opens its actions sheet.
  pressBlock: async (page, _viewport, arg) => {
    const box = await boxOf(page, `[data-block-id="${needArg('pressBlock', arg)}"]`)
    await page.mouse.click(box.x + 28, box.y + Math.min(12, box.height / 2))
    await openDialog(page)
  },
  // S59: a press on a block of the draft, while the plan is still being built, opens its short sheet.
  // The argument is the block's key; its id is exam:key:start, and the first block with that key is pressed.
  pressDraft: async (page, _viewport, arg) => {
    const box = await boxOf(page, `[data-draft*=":${needArg('pressDraft', arg)}:"]`)
    await page.mouse.click(box.x + 28, box.y + Math.min(12, box.height / 2))
    await openDialog(page)
  },
  // S59: "See what I built" in the banner's first row, once the plan is ready, opens the summary.
  openPlanSummary: async (page) => {
    await clickText(page, '[data-banner-row="building"] button', 'See what I built')
    await openDialog(page)
  },
  // Defer in a block's actions sheet: the sheet becomes the defer sheet (CalendarSheets swaps them).
  deferBlock: async (page, viewport, arg) => {
    await ACTS.pressBlock?.(page, viewport, needArg('deferBlock', arg))
    await clickText(page, '[role=dialog] button', 'Defer')
    await page.waitForSelector('[role=dialog]:has-text("Where should I move this block?")', { timeout: 5000 })
    await sleep(900)
  },
  // A press on a busy time (a commitment or an event) opens its sheet. The press is at the middle of its height,
  // which boxOf brought to the middle of the screen: a busy time has no check to miss, and one of several hours is
  // taller than what shows of the day between the sticky header and the bar at 200%, so a press near its top went
  // to the day strip that lay over it and changed the day (S29 Task 7).
  pressBusy: async (page, _viewport, arg) => {
    const box = await boxOf(page, `[data-busy-id="${needArg('pressBusy', arg)}"]`)
    await page.mouse.click(box.x + 20, box.y + box.height / 2)
    await openDialog(page)
  },
  // The check of a block: Done, then the toast and the XP on their way.
  checkBlock: async (page, _viewport, arg) => {
    const box = await boxOf(page, `[data-check="${needArg('checkBlock', arg)}"]`)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await sleep(500)
  },
  // Done on a block, and while its toast with Undo is still there (10 seconds), the same block's sheet is opened: the
  // toast stands at the top of the screen, above the sheet (S29, bug 17). The sheet is opened from the keyboard
  // (the focus on the block, then Enter): at 200% the toast at the bottom lies over the block and would take a press.
  checkThenPress: async (page, viewport, arg) => {
    const id = needArg('checkThenPress', arg)
    await ACTS.checkBlock?.(page, viewport, id)
    await page.focus(`[data-block-id="${id}"]`)
    await page.keyboard.press('Enter')
    await openDialog(page)
  },
  // "I have free time now" opens its sheet.
  freeTime: async (page, viewport) => {
    await clickSideAction(page, viewport, 'I have free time now')
    await openDialog(page)
  },
  // Archi's anchor opens his sheet.
  openArchi: async (page) => {
    await page.click('[data-archi-anchor]')
    await openDialog(page)
  },
  // The new focus screen (W04 Task 10): Pause, and the button under Done now reads Continue.
  pressPause: async (page) => {
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await page.getByRole('button', { name: 'Continue', exact: true }).waitFor({ timeout: 5000 })
  },
  // The view after Done (W04 Task 11): Done is pressed on the focus screen, in the language of the scene, and the shot
  // waits for the motion of the done view to be over (its last part ends 1.4 seconds in; with reduced motion it is
  // there at once, and the wait is the same so the two shots are taken alike).
  pressDone: async (page) => {
    await page.getByRole('button', { name: /^(Done|בוצע)$/ }).click()
    await page.getByRole('heading', { level: 1, name: /^(Done\.|בוצע\.)$/ }).waitFor({ timeout: 5000 })
    await sleep(1600)
  },
  // The gallery's Burst sample plays once when the page opens and ends 1.4 seconds in. The shot waits for every finite
  // animation of the page to be finished, so it shows the last frame by design and not by the timing of the load.
  burstSettled: async (page) => {
    await page.waitForFunction(
      () => document.getAnimations().every((a) => a.playState === 'finished' || !Number.isFinite(a.effect?.getComputedTiming().iterations ?? Infinity)),
      undefined,
      { timeout: 5000 },
    )
  },
  // The gallery (W03): its language switch is pressed, from English to Hebrew. The option is named in
  // its own language, so the Hebrew word is on it in both languages. The press is on the pill a finger
  // meets: the radio itself is React Aria's hidden input, under the pill.
  switchLanguage: async (page) => {
    await page.getByRole('radiogroup', { name: 'Language' }).getByText('עברית', { exact: true }).click()
    await page.waitForFunction(() => document.documentElement.dir === 'rtl', undefined, { timeout: 5000 })
    await page.evaluate(() => {
      window.scrollTo(0, 0)
    })
    await sleep(400)
  },
}
