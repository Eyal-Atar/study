// The report of a run: report.md for people and report.json (the rows as they are) for machines.
import type { AxeFinding } from './axe.ts'
import type { ContrastScan } from './inPage.ts'
import type { DocumentedTarget, OffScaleSize, Overflow, SmallTarget } from './checks.ts'
import type { KeysFinding, KeysKind } from './keys.ts'
import type { ZoomMode } from './zoom.ts'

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

// ---- `--keys` (keys.ts): keys.md, one section per scene and width with its numbered stops and its findings.

export interface KeysRow {
  scene: string
  viewport: string
  width: number
  // The screenshot at the end of the walk, relative to <OUT_DIR>/app ('' when the walk failed before it).
  file: string
  error: string | null
  consoleErrors: string[]
  stops: { desc: string; via?: 'arrow' }[]
  closed: boolean
  // A modal dialog was open when the walk began (keys.ts KeysWalk.dialogOpen).
  dialogOpen: boolean
  failing: KeysFinding[]
  unreached: KeysFinding[]
  allowed: KeysFinding[]
  ringUnknown: number
}

export function keysExitCode(rows: readonly KeysRow[], options: { strict: boolean } = { strict: false }): 0 | 1 {
  for (const row of rows) {
    if (row.error !== null || row.consoleErrors.length > 0) return 1
    if (options.strict && row.failing.length > 0) return 1
  }
  return 0
}

const KIND_NAME: Record<KeysKind, string> = { lost: 'focus lost', hidden: 'hidden', noRing: 'no ring', escaped: 'outside the dialog', unreached: 'unreached' }
const findingLine = (f: KeysFinding) => `${f.stop === null ? '' : `stop ${String(f.stop)}, `}${f.desc}`

export function formatKeysReport(rows: readonly KeysRow[], meta: ReportMeta): string {
  const count = (kind: KeysKind) => rows.reduce((n, r) => n + r.failing.filter((f) => f.kind === kind).length, 0)
  const lines: string[] = [
    '# Keys report',
    '',
    `Run: ${meta.date}, commit ${meta.commit}, theme ${meta.theme}, viewport ${meta.viewport}, filter ${meta.filter === '' ? '(none)' : meta.filter}`,
    '',
    `Walks: ${String(rows.length)}`,
    `Failed: ${String(rows.filter((r) => r.error !== null).length)}`,
    `Console errors: ${String(rows.reduce((n, r) => n + r.consoleErrors.length, 0))}`,
    `Walks that did not come back to the first stop: ${String(rows.filter((r) => r.error === null && !r.closed).length)}`,
    `Focus lost: ${String(count('lost'))}`,
    `Hidden stops: ${String(count('hidden'))}`,
    `Stops without a ring: ${String(count('noRing'))}`,
    `Stops outside an open dialog: ${String(count('escaped'))}`,
    `Unreached (reported only): ${String(rows.reduce((n, r) => n + r.unreached.length, 0))}`,
    `Allowed: ${String(rows.reduce((n, r) => n + r.allowed.length, 0))}`,
    `Stops never seen at rest (ring not judged): ${String(rows.reduce((n, r) => n + r.ringUnknown, 0))}`,
  ]
  for (const r of rows) {
    lines.push('', `## ${r.scene}-${String(r.width)}`, '')
    if (r.error !== null) lines.push(`Failed: ${r.error}`, '')
    for (const m of r.consoleErrors) lines.push(`- console error: ${m}`)
    if (r.file !== '') lines.push(`Screenshot: ${r.file}`, '')
    if (r.error === null) {
      lines.push(`Modal dialog open: ${r.dialogOpen ? 'yes' : 'no'}`, `Stops: ${String(r.stops.length)}${r.closed ? '' : ' (the walk did not come back to the first stop)'}`, '')
      r.stops.forEach((s, i) => lines.push(`${String(i + 1)}. ${s.via === 'arrow' ? '(ArrowDown) ' : ''}${s.desc}`))
    }
    const notes = [
      ...r.failing.map((f) => `- ${KIND_NAME[f.kind]}: ${findingLine(f)}`),
      ...r.unreached.map((f) => `- unreached: ${findingLine(f)}`),
      ...r.allowed.map((f) => `- allowed (${f.why ?? ''}): ${KIND_NAME[f.kind]}, ${findingLine(f)}`),
      ...(r.ringUnknown > 0 ? [`- ring not judged on ${String(r.ringUnknown)} stops (never seen at rest)`] : []),
    ]
    if (notes.length > 0) lines.push('', ...notes)
  }
  return lines.join('\n') + '\n'
}

// ---- `--zoom` (zoom.ts): report-zoom.md, one row per scene and mode.

export interface ZoomRow {
  scene: string
  theme: string
  mode: ZoomMode
  // Relative to <OUT_DIR>/app.
  file: string
  error: string | null
  consoleErrors: string[]
  overflowPx: number
  sheetOutsidePx: number
  offscreen: string[]
  sheetsOutside: string[]
  actError: string | null
  allowed: string | null
  failing: boolean
}

export function zoomExitCode(rows: readonly ZoomRow[], options: { strict: boolean } = { strict: false }): 0 | 1 {
  for (const row of rows) {
    if (row.error !== null || row.consoleErrors.length > 0) return 1
    if (options.strict && row.failing) return 1
  }
  return 0
}

export function formatZoomReport(rows: readonly ZoomRow[], meta: ReportMeta): string {
  const name = (r: ZoomRow) => (meta.theme === 'day' ? r.scene : `${r.theme}/${r.scene}`)
  const verdict = (r: ZoomRow) => (r.error !== null ? 'failed' : r.allowed !== null ? 'allowed' : r.actError !== null ? 'act failed' : r.failing ? 'fail' : 'ok')
  const lines: string[] = [
    '# Zoom report',
    '',
    `Run: ${meta.date}, commit ${meta.commit}, theme ${meta.theme}, viewport ${meta.viewport}, filter ${meta.filter === '' ? '(none)' : meta.filter}`,
    '',
    'phone-200: 390x844 with html { font-size: 200% }. desktop-200: 640x400 at device scale 2 (1280x800 zoomed to 200%).',
    '',
    `Shots: ${String(rows.length)}`,
    `Failed: ${String(rows.filter((r) => r.error !== null).length)}`,
    `Console errors: ${String(rows.reduce((n, r) => n + r.consoleErrors.length, 0))}`,
    `Shots with horizontal scroll: ${String(rows.filter((r) => r.overflowPx > 0).length)}`,
    `Shots with a sheet outside the window: ${String(rows.filter((r) => r.sheetOutsidePx > 0).length)}`,
    `Acts that could not run: ${String(rows.filter((r) => r.actError !== null).length)}`,
    `Allowed: ${String(rows.filter((r) => r.allowed !== null).length)}`,
    '',
    '| scene | mode | overflow px | sheet outside px | verdict |',
    '| --- | --- | --- | --- | --- |',
  ]
  for (const r of rows) lines.push(`| ${cell(name(r))} | ${r.mode} | ${String(r.overflowPx)} | ${String(r.sheetOutsidePx)} | ${verdict(r)} |`)
  for (const r of rows) {
    if (r.error === null && r.consoleErrors.length === 0 && r.overflowPx === 0 && r.sheetOutsidePx === 0 && r.actError === null) continue
    lines.push('', `## ${name(r)}-${r.mode}`, '')
    if (r.error !== null) lines.push(`Failed: ${r.error}`, '')
    if (r.file !== '') lines.push(`Screenshot: ${r.file}`, '')
    for (const m of r.consoleErrors) lines.push(`- console error: ${m}`)
    if (r.actError !== null) lines.push(`- act could not run: ${r.actError}`)
    if (r.overflowPx > 0) lines.push(`- horizontal scroll ${String(r.overflowPx)}px: ${r.offscreen.join('; ')}`)
    for (const s of r.sheetsOutside) lines.push(`- sheet outside the window: ${s}`)
    if (r.allowed !== null) lines.push(`- allowed: ${r.allowed}`)
  }
  return lines.join('\n') + '\n'
}
