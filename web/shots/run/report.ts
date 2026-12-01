// The report of a run: report.md for people and report.json (the rows as they are) for machines.
import type { AxeFinding } from './axe.ts'
import type { ContrastScan } from './inPage.ts'
import type { DocumentedTarget, OffScaleSize, Overflow, SmallTarget } from './checks.ts'

export interface ShotRow {
  scene: string
  theme: string
  viewport: string
  width: number
  // The main screenshot, relative to <OUT_DIR>/app.
  file: string
  files: string[]
  // Set when the shot itself failed, including THEME MISMATCH and STYLES MISSING.
  error: string | null
  // Console errors that fail the run, and the ones the scene allows.
  consoleErrors: string[]
  consoleAllowed: string[]
  consoleWarnings: string[]
  overflow: Overflow
  smallTargets: SmallTarget[]
  inlineLinks: SmallTarget[]
  // Small targets marked as a touch-target exception of design-language section 12: never a failure.
  documentedTargets: DocumentedTarget[]
  offScale: OffScaleSize[]
  // Sizes marked data-scale-exception: documented in design-language section 12, never a failure.
  documented: OffScaleSize[]
  contrast: ContrastScan
  // axe violations that fail a strict run, and the ones the scene allows (with the reason in `why`).
  axe: AxeFinding[]
  axeAllowed: AxeFinding[]
}

export interface ReportMeta {
  date: string
  commit: string
  theme: string
  viewport: string
  filter: string
}

export function exitCode(rows: readonly ShotRow[], options: { strict: boolean } = { strict: false }): 0 | 1 {
  for (const row of rows) {
    if (row.error !== null || row.consoleErrors.length > 0) return 1
    if (options.strict && (row.overflow.scroll || row.smallTargets.some((t) => !t.disabled) || row.axe.length > 0)) return 1
  }
  return 0
}

const cell = (text: string) => text.replaceAll('|', '\\|')
const sizeOf = (t: SmallTarget) => `${String(Math.round(t.w * 10) / 10)}x${String(Math.round(t.h * 10) / 10)}`

export function formatReport(rows: readonly ShotRow[], meta: ReportMeta): string {
  const sum = (pick: (r: ShotRow) => number) => rows.reduce((n, r) => n + pick(r), 0)
  const live = (r: ShotRow) => r.smallTargets.filter((t) => !t.disabled).length
  const lines: string[] = [
    '# Shots report',
    '',
    `Run: ${meta.date}, commit ${meta.commit}, theme ${meta.theme}, viewport ${meta.viewport}, filter ${meta.filter === '' ? '(none)' : meta.filter}`,
    '',
    `Shots: ${String(rows.length)}`,
    `Failed: ${String(rows.filter((r) => r.error !== null).length)}`,
    `Console errors: ${String(sum((r) => r.consoleErrors.length))}`,
    `Shots with horizontal scroll: ${String(rows.filter((r) => r.overflow.scroll).length)}`,
    `Small targets (under 44px): ${String(sum(live))}`,
    `Documented targets: ${String(sum((r) => r.documentedTargets.length))}`,
    `Off-scale text sizes: ${String(sum((r) => r.offScale.length))}`,
    `Documented sizes: ${String(sum((r) => r.documented.length))}`,
    `Text below the contrast threshold: ${String(sum((r) => r.contrast.fail.length))}`,
    `Axe violations: ${String(sum((r) => r.axe.reduce((n, f) => n + f.count, 0)))}`,
    '',
    '| scene | viewport | theme | file | errors | warnings | overflow px | small targets | documented targets | off-scale sizes | documented sizes | contrast fails | axe |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const r of rows) {
    lines.push(
      `| ${cell(r.scene)} | ${String(r.width)} | ${r.theme} | ${cell(r.file)} | ${String(r.consoleErrors.length + (r.error === null ? 0 : 1))} | ${String(r.consoleWarnings.length)} | ${String(r.overflow.px)} | ${String(live(r))} | ${String(r.documentedTargets.length)} | ${String(r.offScale.length)} | ${String(r.documented.length)} | ${String(r.contrast.fail.length)} | ${String(r.axe.reduce((n, f) => n + f.count, 0))} |`,
    )
  }
  for (const r of rows) {
    const quiet =
      r.error === null &&
      r.consoleErrors.length === 0 &&
      r.consoleAllowed.length === 0 &&
      r.consoleWarnings.length === 0 &&
      !r.overflow.scroll &&
      r.smallTargets.length === 0 &&
      r.inlineLinks.length === 0 &&
      r.documentedTargets.length === 0 &&
      r.offScale.length === 0 &&
      r.documented.length === 0 &&
      r.contrast.fail.length === 0 &&
      r.axe.length === 0 &&
      r.axeAllowed.length === 0
    if (quiet) continue
    lines.push('', `## ${r.theme}/${r.scene}-${String(r.width)}`, '')
    if (r.error !== null) lines.push(`Failed: ${r.error}`, '')
    for (const m of r.consoleErrors) lines.push(`- console error: ${m}`)
    for (const m of r.consoleAllowed) lines.push(`- console error (allowed): ${m}`)
    for (const m of r.consoleWarnings) lines.push(`- console warning: ${m}`)
    if (r.overflow.scroll) lines.push(`- horizontal scroll: ${String(r.overflow.px)}px${r.overflow.elements.length === 0 ? '' : `; ${r.overflow.elements.join('; ')}`}`)
    for (const t of r.smallTargets) lines.push(`- small target${t.disabled ? ' (disabled)' : ''}: ${t.desc} ${sizeOf(t)}`)
    for (const t of r.inlineLinks) lines.push(`- inline link, WCAG exception: ${t.desc} ${sizeOf(t)}`)
    if (r.documentedTargets.length > 0) {
      const byName = new Map<string, number>()
      for (const t of r.documentedTargets) byName.set(t.name, (byName.get(t.name) ?? 0) + 1)
      lines.push(`- documented targets: ${[...byName].map(([name, n]) => `${name} ${String(n)}`).join(', ')}`)
    }
    for (const s of r.offScale) lines.push(`- off-scale size ${String(s.size)}px, ${String(s.count)} elements: ${s.examples.join('; ')}`)
    for (const s of r.documented) lines.push(`- documented size: ${String(s.size)}px${s.name === undefined ? '' : ` ${s.name}`}, ${String(s.count)} elements: ${s.examples.join('; ')}`)
    for (const c of r.contrast.fail) lines.push(`- contrast ${c.ratio.toFixed(2)} < ${String(c.need)}: "${c.text}" ${c.el} ${c.fg} on ${c.bg} ${c.size} ${c.note}`.trimEnd())
    for (const f of r.axe) lines.push(`- axe ${f.rule} (${f.impact}), ${String(f.count)} nodes: ${f.help}; ${f.targets.slice(0, 5).join('; ')}`)
    for (const f of r.axeAllowed) lines.push(`- axe (allowed) ${f.rule}: ${f.why ?? ''}`)
  }
  return lines.join('\n') + '\n'
}
