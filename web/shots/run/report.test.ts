import { describe, expect, it } from 'vitest'
import { exitCode, formatKeysReport, formatReport, formatZoomReport, keysExitCode, zoomExitCode, type KeysRow, type ShotRow, type ZoomRow } from './report.ts'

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

describe('formatKeysReport and keysExitCode (S29 Task 5)', () => {
  const meta = { date: 'd', commit: 'c', theme: 'day', viewport: 'both', filter: '' }
  const keysRow = (over: Partial<KeysRow> = {}): KeysRow => ({
    scene: 'settings-data',
    viewport: 'phone',
    width: 390,
    file: 'keys/settings-data-390.png',
    error: null,
    consoleErrors: [],
    stops: [{ desc: 'a.link "Calendar"' }, { desc: 'button "Save"' }, { desc: 'body' }],
    closed: true,
    dialogOpen: false,
    failing: [],
    unreached: [],
    allowed: [],
    ringUnknown: 0,
    ...over,
  })

  it('has summary lines at the top, the numbered stops of each walk and its findings below them', () => {
    const report = formatKeysReport(
      [
        keysRow({
          failing: [{ kind: 'noRing', stop: 2, desc: 'button "Save"' }],
          unreached: [{ kind: 'unreached', stop: null, desc: 'button "Delete"' }],
          allowed: [{ kind: 'hidden', stop: 1, desc: 'a.link "Calendar"', why: 'S29 Task 7' }],
        }),
      ],
      meta,
    )
    const lines = report.split('\n')
    expect(lines[0]).toBe('# Keys report')
    expect(report).toContain('Walks: 1')
    expect(report).toContain('Focus lost: 0')
    expect(report).toContain('Hidden stops: 0')
    expect(report).toContain('Stops without a ring: 1')
    expect(report).toContain('Stops outside an open dialog: 0')
    expect(report).toContain('Unreached (reported only): 1')
    expect(report).toContain('Allowed: 1')
    expect(report).toContain('## settings-data-390')
    expect(report).toContain('Screenshot: keys/settings-data-390.png')
    expect(report).toContain('1. a.link "Calendar"\n2. button "Save"\n3. body\n')
    expect(report).toContain('- no ring: stop 2, button "Save"')
    expect(report).toContain('- unreached: button "Delete"')
    expect(report).toContain('- allowed (S29 Task 7): hidden, stop 1, a.link "Calendar"')
    expect(report.indexOf('3. body')).toBeLessThan(report.indexOf('- no ring'))
  })

  it('marks a menu item reached with ArrowDown', () => {
    expect(formatKeysReport([keysRow({ stops: [{ desc: 'div "Edit"' }, { desc: 'div "Delete"', via: 'arrow' }] })], meta)).toContain('1. div "Edit"\n2. (ArrowDown) div "Delete"\n')
  })

  it('says on every walk whether a modal dialog was open', () => {
    expect(formatKeysReport([keysRow()], meta)).toContain('Modal dialog open: no')
    expect(formatKeysReport([keysRow({ dialogOpen: true })], meta)).toContain('Modal dialog open: yes')
  })

  it('says when a walk did not come back to its first stop, and when a walk failed', () => {
    expect(formatKeysReport([keysRow({ closed: false })], meta)).toContain('did not come back to the first stop')
    expect(formatKeysReport([keysRow({ error: 'READY MISSING: x', stops: [] })], meta)).toContain('Failed: READY MISSING: x')
  })

  it('fails a strict run on lost, hidden, no ring and escaped, never on unreached', () => {
    for (const kind of ['lost', 'hidden', 'noRing', 'escaped'] as const) {
      const bad = keysRow({ failing: [{ kind, stop: 1, desc: 'x' }] })
      expect(keysExitCode([bad], { strict: true })).toBe(1)
      expect(keysExitCode([bad], { strict: false })).toBe(0)
    }
    expect(keysExitCode([keysRow({ unreached: [{ kind: 'unreached', stop: null, desc: 'x' }] })], { strict: true })).toBe(0)
    expect(keysExitCode([keysRow({ allowed: [{ kind: 'noRing', stop: 1, desc: 'x', why: 'y' }] })], { strict: true })).toBe(0)
  })

  it('fails any run on a failed walk or a console error', () => {
    expect(keysExitCode([keysRow({ error: 'boom' })], { strict: false })).toBe(1)
    expect(keysExitCode([keysRow({ consoleErrors: ['boom'] })], { strict: false })).toBe(1)
  })
})

describe('formatZoomReport and zoomExitCode (S29 Task 5)', () => {
  const meta = { date: 'd', commit: 'c', theme: 'day', viewport: 'both', filter: '' }
  const zoomRow = (over: Partial<ZoomRow> = {}): ZoomRow => ({
    scene: 'exams-data',
    theme: 'day',
    mode: 'phone-200',
    file: 'zoom/exams-data-phone-200.png',
    error: null,
    consoleErrors: [],
    overflowPx: 0,
    sheetOutsidePx: 0,
    offscreen: [],
    sheetsOutside: [],
    actError: null,
    allowed: null,
    failing: false,
    ...over,
  })

  it('has summary lines and a table of scene, mode, overflow and sheet outside', () => {
    const report = formatZoomReport(
      [zoomRow(), zoomRow({ mode: 'desktop-200', overflowPx: 12, offscreen: ['div.row left 0 right 652'], failing: true }), zoomRow({ scene: 'calendar-data', sheetOutsidePx: 40, allowed: 'S29 Task 7' })],
      meta,
    )
    expect(report.split('\n')[0]).toBe('# Zoom report')
    expect(report).toContain('Shots: 3')
    expect(report).toContain('Shots with horizontal scroll: 1')
    expect(report).toContain('Shots with a sheet outside the window: 1')
    expect(report).toContain('Allowed: 1')
    expect(report).toContain('| scene | mode | overflow px | sheet outside px | verdict |')
    expect(report).toContain('| exams-data | phone-200 | 0 | 0 | ok |')
    expect(report).toContain('| exams-data | desktop-200 | 12 | 0 | fail |')
    expect(report).toContain('| calendar-data | phone-200 | 0 | 40 | allowed |')
    expect(report).toContain('- horizontal scroll 12px: div.row left 0 right 652')
    expect(report).toContain('- allowed: S29 Task 7')
  })

  it('shows an act that could not run at 200% in the table, the summary and the details', () => {
    const report = formatZoomReport([zoomRow({ actError: 'no "Defer" in [role=dialog] button', failing: true })], meta)
    expect(report).toContain('Acts that could not run: 1')
    expect(report).toContain('| exams-data | phone-200 | 0 | 0 | act failed |')
    expect(report).toContain('- act could not run: no "Defer" in [role=dialog] button')
    expect(zoomExitCode([zoomRow({ actError: 'x', failing: true })], { strict: false })).toBe(0)
    expect(zoomExitCode([zoomRow({ actError: 'x', failing: true })], { strict: true })).toBe(1)
  })

  it('names the theme in the table when it is not day only', () => {
    expect(formatZoomReport([zoomRow({ theme: 'night' })], { ...meta, theme: 'night' })).toContain('| night/exams-data | phone-200 |')
  })

  it('fails a strict run on overflow or a sheet outside without allowZoom', () => {
    expect(zoomExitCode([zoomRow({ overflowPx: 3, failing: true })], { strict: true })).toBe(1)
    expect(zoomExitCode([zoomRow({ overflowPx: 3, failing: true })], { strict: false })).toBe(0)
    expect(zoomExitCode([zoomRow({ sheetOutsidePx: 40, allowed: 'x' })], { strict: true })).toBe(0)
    expect(zoomExitCode([zoomRow({ error: 'boom' })], { strict: false })).toBe(1)
    expect(zoomExitCode([zoomRow({ consoleErrors: ['boom'] })], { strict: false })).toBe(1)
  })
})
