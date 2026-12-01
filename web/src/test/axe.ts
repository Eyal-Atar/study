import axe from 'axe-core'
import { AXE_FRAGMENT_OFF, AXE_TAGS } from './axeConfig'

// jsdom has no computed colours, so color-contrast is always off here (shots and theme.test.ts check it).
export async function expectNoAxeViolations(target: Element = document.body, options: { fragment?: boolean } = {}): Promise<void> {
  const rules: Record<string, { enabled: boolean }> = { 'color-contrast': { enabled: false } }
  if (options.fragment) for (const id of AXE_FRAGMENT_OFF) rules[id] = { enabled: false }
  // react-aria's live announcer is appended to body and outlives a test's cleanup, so the messages of earlier tests
  // stay in it (role=img nodes labelled by ids that are gone). It is a test leftover, not part of any screen.
  const context = { include: [target], exclude: [['[data-live-announcer]']] }
  const { violations } = await axe.run(context, { runOnly: { type: 'tag', values: [...AXE_TAGS] }, rules })
  if (violations.length === 0) return
  const lines = violations.map((v) => [`${v.id}: ${v.help}`, ...v.nodes.slice(0, 3).map((n) => `  ${n.html}`)].join('\n'))
  throw new Error(`axe found ${String(violations.length)} violation(s):\n${lines.join('\n')}`)
}
