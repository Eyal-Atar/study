// @vitest-environment node
// The Tab walk on small pages in the Chrome of /Applications: what keysPrepare and keysStep read in a real browser
// must still find a real missing ring and a real escape from a dialog (keys.test.ts only feeds keysVerdict).
// Skipped, with the reason, on a machine without Google Chrome (npm run shots needs it too).
import fs from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, type Browser, type BrowserServer } from 'playwright-core'
import { keysVerdict, walkKeys } from './keys.ts'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const hasChrome = fs.existsSync(CHROME)

// Every focusable has a ring unless a case takes it away.
const BASE = '<style>button:focus-visible, a:focus-visible { outline: 2px solid blue; outline-offset: 2px; } button, a { margin: 8px; }</style>'

let browser: Browser | null = null
// Chrome is started as a server only to be killed at the end: a graceful browser.close() waits for Chrome's own
// shutdown, which took 10-15 s while the rest of npm test loaded the machine (past the 10 s of afterAll), and
// the profile is a temporary one with nothing to save. kill() ends the process and removes that profile.
let server: BrowserServer | null = null

async function findings(html: string) {
  if (browser === null) throw new Error('no browser')
  const page = await browser.newPage({ viewport: { width: 600, height: 400 } })
  try {
    await page.setContent(`<!doctype html><html><body>${BASE}${html}</body></html>`)
    const walk = await walkKeys(page)
    const verdict = keysVerdict(walk)
    return { walk, verdict, kinds: [...verdict.failing, ...verdict.unreached].map((f) => `${f.kind} ${f.desc}`) }
  } finally {
    await page.close()
  }
}

describe.skipIf(!hasChrome)('the Tab walk in Chrome', () => {
  beforeAll(async () => {
    server = await chromium.launchServer({ channel: 'chrome', headless: true })
    browser = await chromium.connect(server.wsEndpoint())
  })
  afterAll(async () => {
    await server?.kill()
  })

  it('is clean on a page where every stop has a ring', async () => {
    const { kinds, walk } = await findings('<button>One</button><a href="#x">Two</a>')
    expect(walk.closed).toBe(true)
    expect(walk.stops.map((s) => s.desc)).toEqual(['button "One"', 'a "Two"', 'body'])
    expect(kinds).toEqual([])
  })

  it('(a) finds a button with outline: none and nothing else', async () => {
    const { kinds } = await findings('<button>Ok</button><button style="outline: none">Bare</button>')
    expect(kinds).toEqual(['noRing button "Bare"'])
  })

  it('(b) does not credit siblings with the ring of the parent they share', async () => {
    const { kinds } = await findings(
      '<style>.row:focus-within { box-shadow: 0 0 0 3px red; } .row button { outline: none; }</style><div class="row"><button>Left</button><button>Right</button></div>',
    )
    expect(kinds).toEqual(['noRing button "Left"', 'noRing button "Right"'])
  })

  it('credits an only child with the ring of its parent', async () => {
    const { kinds } = await findings('<style>.frame:focus-within { box-shadow: 0 0 0 3px red; } .frame button { outline: none; }</style><div class="frame"><button>Alone</button></div>')
    expect(kinds).toEqual([])
  })

  it('(c) does not take a child that only fades for a ring', async () => {
    const { kinds } = await findings(
      '<style>.fade button { outline: none; } .hint { opacity: 0.5; } .fade button:focus .hint { opacity: 1; }</style><div class="fade"><button><span class="hint">i</span> Info</button></div>',
    )
    expect(kinds).toEqual(['noRing button "i Info"'])
  })

  it('takes a child that draws a line and shows on focus for a ring (the garden)', async () => {
    const { kinds } = await findings(
      '<style>.g { outline: none; } .ring { visibility: hidden; } .g:focus-visible .ring { visibility: visible; }</style><svg width="60" height="60"><g class="g" tabindex="0" aria-label="Seed"><circle cx="30" cy="30" r="10" /><circle class="ring" cx="30" cy="30" r="20" fill="none" stroke="green" stroke-width="2" /></g></svg>',
    )
    expect(kinds).toEqual([])
  })

  it('counts a change of background as a ring', async () => {
    const { kinds } = await findings('<style>.bg { outline: none; background: white; } .bg:focus-visible { background: yellow; }</style><button class="bg">Fill</button>')
    expect(kinds).toEqual([])
  })

  it('walks the items of a menu with ArrowDown, where Tab does not move, and judges each one', async () => {
    const menu = `
      <style>[role=menuitem] { outline: none; padding: 4px; } [role=menuitem].lit:focus { background: #ddd; }</style>
      <div role="menu" aria-label="Actions">
        <div role="menuitem" tabindex="-1" class="lit">Edit</div>
        <div role="menuitem" tabindex="-1">Plain</div>
        <div role="menuitem" tabindex="-1" class="lit">Delete</div>
      </div>
      <script>
        const items = [...document.querySelectorAll('[role=menuitem]')]
        items[0].focus()
        document.addEventListener('keydown', (e) => {
          const at = items.indexOf(document.activeElement)
          if (e.key === 'Tab') e.preventDefault()
          if (e.key === 'ArrowDown' && at >= 0) { e.preventDefault(); items[(at + 1) % items.length].focus() }
        })
      </script>`
    const { walk, kinds } = await findings(menu)
    expect(walk.stops.map((s) => `${s.via ?? 'tab'} ${s.desc}`)).toEqual(['tab div.lit "Edit"', 'arrow div "Plain"', 'arrow div.lit "Delete"'])
    expect(kinds).toEqual(['noRing div "Plain"'])
  })

  it('(d) finds a reachable element outside an open modal dialog', async () => {
    const { kinds, walk } = await findings(
      '<main aria-hidden="true"><a href="#out">Outside</a></main><div role="dialog" aria-label="Edit"><button>Inside</button></div>',
    )
    expect(walk.dialogOpen).toBe(true)
    // Nothing holds the focus in this dialog, so it also goes out to the browser's window: lost.
    expect(kinds).toEqual(['escaped a "Outside"', 'lost body'])
  })
})

it.skipIf(hasChrome)('the Tab walk in Chrome is skipped: Google Chrome is not in /Applications', () => {
  expect(hasChrome).toBe(false)
})
