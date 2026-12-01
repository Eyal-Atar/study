import { describe, expect, it } from 'vitest'
import { exitCode, formatReport, type ShotRow } from './report.ts'

const row = (over: Partial<ShotRow> = {}): ShotRow => ({
  scene: 'exams-data',
  theme: 'day',
  viewport: 'phone',
  width: 390,
  file: 'day/exams-data-390.png',
  files: ['day/exams-data-390.png'],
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
  contrast: { checked: 10, ok: 10, fail: [], ariaHidden: 0, ariaHiddenLow: [], disabled: 0, disabledLow: [], min: 7 },
  ...over,
})

describe('exitCode', () => {
  it('is 0 for a clean run', () => {
    expect(exitCode([row()], { strict: false })).toBe(0)
  })

  it('is 0 when the only console errors are allowed, 1 when one is not', () => {
    expect(exitCode([row({ consoleAllowed: ['boom'] })], { strict: false })).toBe(0)
    expect(exitCode([row({ consoleErrors: ['boom'] })], { strict: false })).toBe(1)
  })

  it('is 1 for a failed shot, a theme mismatch and missing styles', () => {
    expect(exitCode([row({ error: 'timeout' })], { strict: false })).toBe(1)
    expect(exitCode([row({ error: 'THEME MISMATCH: x' })], { strict: false })).toBe(1)
    expect(exitCode([row({ error: 'STYLES MISSING: x' })], { strict: false })).toBe(1)
  })

  it('fails on horizontal scroll only with strict', () => {
    const scrolled = row({ overflow: { scroll: true, px: 12, elements: [] } })
    expect(exitCode([scrolled], { strict: false })).toBe(0)
    expect(exitCode([scrolled], { strict: true })).toBe(1)
  })

  it('fails on a small target only with strict, and not for a disabled one', () => {
    const small = row({ smallTargets: [{ desc: 'button', w: 40, h: 40, disabled: false }] })
    expect(exitCode([small], { strict: false })).toBe(0)
    expect(exitCode([small], { strict: true })).toBe(1)
    const disabled = row({ smallTargets: [{ desc: 'button', w: 40, h: 40, disabled: true }] })
    expect(exitCode([disabled], { strict: true })).toBe(0)
  })
})

describe('formatReport', () => {
  const meta = { date: '2026-11-29T10:00:00Z', commit: 'abc1234', theme: 'both', viewport: 'both', filter: '' }

  it('has the summary line and the file in the table', () => {
    const text = formatReport([row({ consoleErrors: ['boom'] })], meta)
    expect(text).toContain('Console errors: 1')
    expect(text).toContain('day/exams-data-390.png')
    expect(text).toContain('abc1234')
  })

  it('details a shot that has something to say', () => {
    const text = formatReport(
      [row({ smallTargets: [{ desc: 'button.x "Go"', w: 40, h: 30, disabled: false }], offScale: [{ size: 13.5, count: 2, examples: ['p "a"'] }] })],
      meta,
    )
    expect(text).toContain('button.x "Go"')
    expect(text).toContain('40x30')
    expect(text).toContain('13.5')
  })
})

describe('formatReport, documented sizes (S58)', () => {
  const meta = { date: 'd', commit: 'c', theme: 'day', viewport: 'both', filter: '' }

  it('has a documented sizes column and a detail line for a marked size, and it does not fail the run', () => {
    const marked = row({ documented: [{ size: 44, count: 1, examples: ['span "65"'], name: 'timer' }] })
    const report = formatReport([marked], meta)
    expect(report).toContain('| off-scale sizes | documented sizes | contrast fails |')
    expect(report).toContain('Documented sizes: 1')
    expect(report).toContain('| 0 | 1 | 0 |')
    expect(report).toContain('- documented size: 44px timer, 1 elements: span "65"')
    expect(exitCode([marked], { strict: true })).toBe(0)
  })
})

describe('formatReport, documented targets (S58)', () => {
  const meta = { date: 'd', commit: 'c', theme: 'both', viewport: 'both', filter: '' }
  const marked = () => row({ documentedTargets: [{ desc: 'span "dd"', w: 24, h: 24, disabled: false, name: 'date-segment' }, { desc: 'span "mm"', w: 24, h: 24, disabled: false, name: 'date-segment' }, { desc: 'input', w: 13, h: 13, disabled: false, name: 'hidden-input' }] })

  it('has a documented targets column, a summary line and one detail line per name', () => {
    const report = formatReport([marked()], meta)
    expect(report).toContain('| small targets | documented targets | off-scale sizes |')
    expect(report).toContain('Documented targets: 3')
    expect(report).toContain('| 0 | 3 | 0 |')
    expect(report).toContain('- documented targets: date-segment 2, hidden-input 1')
  })

  it('does not fail a strict run', () => {
    expect(exitCode([marked()], { strict: true })).toBe(0)
  })
})

describe('formatReport, axe (S29)', () => {
  const meta = { date: 'd', commit: 'c', theme: 'both', viewport: 'both', filter: '' }
  const finding = { rule: 'button-name', impact: 'critical', help: 'Buttons must have discernible text', count: 2, targets: ['.a', '.b'] }

  it('has a summary line, an axe column and detail lines', () => {
    const report = formatReport([row({ axe: [finding], axeAllowed: [{ ...finding, rule: 'label', count: 1, targets: ['.c'] }] })], { ...meta })
    expect(report).toContain('Axe violations: 2')
    expect(report).toContain('| contrast fails | axe |')
    expect(report).toContain('- axe button-name (critical), 2 nodes: Buttons must have discernible text; .a; .b')
    expect(report).toContain('- axe (allowed) label: ')
  })

  it('prints the why of an allowed rule when the row knows it', () => {
    const report = formatReport([row({ axeAllowed: [{ rule: 'label', impact: 'minor', help: 'h', count: 1, targets: ['.c'], why: 'deferred to Task 16' }] })], meta)
    expect(report).toContain('- axe (allowed) label: deferred to Task 16')
  })

  it('prints at most 5 targets', () => {
    const many = { ...finding, count: 7, targets: ['1', '2', '3', '4', '5', '6', '7'] }
    expect(formatReport([row({ axe: [many] })], meta)).toContain('; 1; 2; 3; 4; 5\n')
  })

  it('fails a strict run only', () => {
    expect(exitCode([row({ axe: [finding] })], { strict: true })).toBe(1)
    expect(exitCode([row({ axe: [finding] })], { strict: false })).toBe(0)
    expect(exitCode([row({ axeAllowed: [finding] })], { strict: true })).toBe(0)
  })

  it('stays quiet only when axe and axeAllowed are empty', () => {
    expect(formatReport([row()], meta)).not.toContain('## ')
    expect(formatReport([row({ axeAllowed: [finding] })], meta)).toContain('## day/exams-data-390')
  })
})
