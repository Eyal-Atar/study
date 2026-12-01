// axe-core on the page as it is (an open sheet or menu included, since the scene's act has already run).
import fs from 'node:fs'
import { createRequire } from 'node:module'
import type { Page } from 'playwright-core'
import { AXE_TAGS } from '../../src/test/axeConfig.ts'

export interface AxeFinding {
  rule: string
  impact: string
  help: string
  count: number
  // Every selector; the report prints up to 5.
  targets: string[]
  // Only on an allowed finding: the scene's reason.
  why?: string
}

interface AxeResults {
  violations: { id: string; impact: string | null; help: string; nodes: { target: unknown[] }[] }[]
}

let source: string | null = null
const axeSource = (): string => (source ??= fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'))

const selectorOf = (target: unknown[]): string => target.map((t) => (Array.isArray(t) ? t.join(' ') : String(t))).join(' ')

export async function runAxe(page: Page): Promise<AxeFinding[]> {
  await page.addScriptTag({ content: axeSource() })
  const results = await page.evaluate(
    (tags) =>
      // @ts-expect-error axe is injected into the page by the script above
      (window.axe as { run: (ctx: Document, opts: object) => Promise<unknown> }).run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }) as Promise<AxeResults>,
    [...AXE_TAGS],
  )
  return results.violations.map((v) => {
    const targets = v.nodes.map((n) => selectorOf(n.target))
    return { rule: v.id, impact: v.impact ?? 'unknown', help: v.help, count: targets.length, targets }
  })
}
