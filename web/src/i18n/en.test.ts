// @vitest-environment node
/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { en } from './en'

// What the dictionary does with counts (singular and plural) and with user content (a name that
// can be Hebrew is isolated, so it keeps its own order inside an English sentence). The exact text
// of every count is pinned here, so a change of wording shows up in the review.

const FSI = '⁨'
const PDI = '⁩'
// A Hebrew exam name with brackets and a digit: the case where bidi reordering bites.
const NAME = 'חדו״א 1 (מועד ב׳)'
const ISOLATED = `${FSI}${NAME}${PDI}`

describe('en: counts', () => {
  it.each([
    ['building.examTasks', en.building.examTasks, 0, '0 tasks'],
    ['building.examTasks', en.building.examTasks, 1, '1 task'],
    ['building.examTasks', en.building.examTasks, 2, '2 tasks'],
    ['building.unscheduled', en.building.unscheduled, 1, '1 task didn’t fit.'],
    ['building.unscheduled', en.building.unscheduled, 2, '2 tasks didn’t fit.'],
    ['replan.added', en.replan.added, 1, '1 new study block'],
    ['replan.added', en.replan.added, 4, '4 new study blocks'],
    ['replan.removed', en.replan.removed, 1, '1 block comes off the calendar'],
    ['replan.removed', en.replan.removed, 2, '2 blocks come off the calendar'],
    ['review.lead', en.review.lead, 1, '1 block went by without a mark. What happened with it?'],
    ['review.lead', en.review.lead, 3, '3 blocks went by without a mark. What happened with them?'],
    ['exam.list.count', en.exam.list.count, 1, '1 exam'],
    ['exam.list.count', en.exam.list.count, 2, '2 exams'],
    ['exam.analysis.replaced', en.exam.analysis.replaced, 1, '1 task will be replaced'],
    ['exam.analysis.replaced', en.exam.analysis.replaced, 2, '2 tasks will be replaced'],
    ['exam.analysis.kept', en.exam.analysis.kept, 0, 'No current task stays'],
    ['exam.analysis.kept', en.exam.analysis.kept, 1, '1 task stays as it is'],
    ['exam.analysis.kept', en.exam.analysis.kept, 2, '2 tasks stay as they are'],
    ['exam.analysis.added', en.exam.analysis.added, 1, '1 new task'],
    ['exam.analysis.added', en.exam.analysis.added, 2, '2 new tasks'],
    ['progress.streak.days', en.progress.streak.days, 1, '1 day'],
    ['progress.streak.days', en.progress.streak.days, 5, '5 days'],
    ['progress.level.blocksDone', en.progress.level.blocksDone, 0, 'No blocks done yet'],
    ['progress.level.blocksDone', en.progress.level.blocksDone, 1, '1 block done'],
    ['progress.level.blocksDone', en.progress.level.blocksDone, 12, '12 blocks done'],
    ['progress.days.summary', (n: number) => en.progress.days.summary(n, 30), 0, 'No study days in the last 30 days yet.'],
    ['progress.days.summary', (n: number) => en.progress.days.summary(n, 30), 1, '1 study day in the last 30 days.'],
    ['progress.days.summary', (n: number) => en.progress.days.summary(n, 30), 9, '9 study days in the last 30 days.'],
    ['onboardingMaterials.ready', en.onboardingMaterials.ready, null, 'Ready'],
    ['onboardingMaterials.ready', en.onboardingMaterials.ready, 1, 'Ready, 1 page'],
    ['onboardingMaterials.ready', en.onboardingMaterials.ready, 12, 'Ready, 12 pages'],
    ['onboardingSchedule.hours', en.onboardingSchedule.hours, 1, '1 hour'],
    ['onboardingSchedule.hours', en.onboardingSchedule.hours, 4, '4 hours'],
    ['settings.preferences.restDays', en.settings.preferences.restDays, 0, 'None'],
    ['settings.preferences.restDays', en.settings.preferences.restDays, 1, '1 day'],
    ['settings.preferences.restDays', en.settings.preferences.restDays, 5, '5 days'],
    ['exam.inDays', en.exam.inDays, 0, 'today'],
    ['exam.inDays', en.exam.inDays, 1, 'tomorrow'],
    ['exam.inDays', en.exam.inDays, 6, 'in 6 days'],
    ['exam.inDays', en.exam.inDays, -2, 'already passed'],
  ] as const)('%s(%s) = "%s"', (_name, fn, arg, expected) => {
    expect((fn as (n: number | null) => string)(arg as number | null)).toBe(expected)
  })

  it('the progress chip names the streak and the level', () => {
    expect(en.shell.progressChip(1, 4)).toBe('1-day streak, level 4')
    expect(en.shell.progressChip(12, 4)).toBe('12-day streak, level 4')
    expect(en.shell.progressChip(0, 1)).toBe('No streak yet, level 1')
  })

  it('the file count of an exam names zero, one and many', () => {
    expect(en.exam.materials.count(0)).toBe('No files')
    expect(en.exam.materials.count(1)).toBe('1 file')
    expect(en.exam.materials.count(3)).toBe('3 files')
  })


  it('limits of files and sizes have a text with the number and one without', () => {
    expect(en.codes.file_too_large(20)).toContain('20 MB')
    expect(en.codes.file_too_large(null)).not.toMatch(/\d/)
    expect(en.codes.too_many_materials(15)).toContain('15 files')
    expect(en.codes.too_many_materials(null)).not.toMatch(/\d/)
  })

  it('lengths of time: whole and half hours have their own words, the rest are numbers', () => {
    expect(en.report.hours(30)).toBe('half an hour')
    expect(en.report.hours(60)).toBe('1 hour')
    expect(en.report.hours(90)).toBe('1.5 hours')
    expect(en.report.hours(240)).toBe('4 hours')
    expect(en.settings.duration(60)).toBe('1 hour')
    expect(en.settings.duration(90)).toBe('1.5 hours')
    expect(en.settings.duration(30)).toBe('30 minutes')
  })
})

describe('en: user content in a sentence', () => {
  it.each([
  ])('%s isolates both the topic and the note', (_name, text) => {
    expect(text).toBe(`${ISOLATED}: ${ISOLATED}`)
  })

  it.each([
    ['onboardingExams.deleteExam', en.onboardingExams.deleteExam(NAME), `Delete: ${ISOLATED}`],
    ['onboardingExams.deleted', en.onboardingExams.deleted(NAME), `Deleted ${ISOLATED}`],
    ['onboardingExams.restored', en.onboardingExams.restored(NAME), `Restored ${ISOLATED}`],
    ['onboardingMaterials.deleteNamed', en.onboardingMaterials.deleteNamed(NAME), `Delete: ${ISOLATED}`],
    ['onboardingMaterials.removeNamed', en.onboardingMaterials.removeNamed(NAME), `Remove: ${ISOLATED}`],
    ['onboardingMaterials.retryNamed', en.onboardingMaterials.retryNamed(NAME), `Try again: ${ISOLATED}`],
    ['board.completeLabel', en.board.completeLabel(NAME), `Done: ${ISOLATED}`],
    ['board.deferLabel', en.board.deferLabel(NAME), `Defer: ${ISOLATED}`],
    ['board.pinLabel', en.board.pinLabel(NAME), `Lock: ${ISOLATED}`],
    ['board.partName', en.board.partName(NAME, 'Part 1 of 2'), `${ISOLATED} (Part 1 of 2)`],
    ['report.shortfall', en.report.shortfall(NAME, '2 hours', null).slice(0, 40), `I’m 2 hours short for ${ISOLATED}`.slice(0, 40)],
  ])('%s wraps the name in an isolate', (_name, text, expected) => {
    expect(text).toBe(expected)
  })

  it('a name keeps its brackets and digit untouched inside the isolate', () => {
    const text = en.board.completeLabel(NAME)
    expect(text.startsWith(`Done: ${FSI}`)).toBe(true)
    expect(text.endsWith(PDI)).toBe(true)
    expect(text).toContain('(מועד ב׳)')
    expect(text).toContain(' 1 ')
  })

  // Every function of en.ts that receives user content, with its arguments (NAME where the user
  // content goes). The count check below fails when a new isolate() call appears in en.ts without a
  // row here.
  const NAMED: [string, (...args: string[]) => string, string[]][] = [
    ['onboardingExams.deleteExam', en.onboardingExams.deleteExam, [NAME]],
    ['onboardingExams.deleted', en.onboardingExams.deleted, [NAME]],
    ['onboardingExams.restored', en.onboardingExams.restored, [NAME]],
    ['onboardingMaterials.addFilesFor', en.onboardingMaterials.addFilesFor, [NAME]],
    ['onboardingMaterials.filesOf', en.onboardingMaterials.filesOf, [NAME]],
    ['onboardingMaterials.removeNamed', en.onboardingMaterials.removeNamed, [NAME]],
    ['onboardingMaterials.retryNamed', en.onboardingMaterials.retryNamed, [NAME]],
    ['onboardingMaterials.deleteNamed', en.onboardingMaterials.deleteNamed, [NAME]],
    ['onboardingMaterials.deleted', en.onboardingMaterials.deleted, [NAME]],
    ['onboardingMaterials.deleteFailed', en.onboardingMaterials.deleteFailed, [NAME]],
    ['board.completeLabel', en.board.completeLabel, [NAME]],
    ['board.deferLabel', en.board.deferLabel, [NAME]],
    ['board.pinLabel', en.board.pinLabel, [NAME]],
    ['board.partName', en.board.partName, [NAME, 'Part 1 of 2']],
    ['board.nextMeta', en.board.nextMeta, ['1.5 hours', NAME, 'Practice']],
    ['board.uncompleteLabel', en.board.uncompleteLabel, [NAME]],
    ['board.unpinLabel', en.board.unpinLabel, [NAME]],
    ['board.report.task', en.board.report.task, [NAME, '1.5 hours']],
    ['review.details', en.review.details, [NAME, 'Part 1 of 2']],
    ['review.completeLabel', en.review.completeLabel, [NAME]],
    ['review.moveTodayLabel', en.review.moveTodayLabel, [NAME]],
    ['review.skipLabel', en.review.skipLabel, [NAME]],
    ['review.skipped', en.review.skipped, [NAME]],
    ['move.moveLabel', en.move.moveLabel, [NAME]],
    ['move.dialogTitle', en.move.dialogTitle, [NAME]],
    ['exam.topics.editNamed', en.exam.topics.editNamed, [NAME]],
    ['exam.tasks.markDoneNamed', en.exam.tasks.markDoneNamed, [NAME]],
    ['exam.tasks.actionsNamed', en.exam.tasks.actionsNamed, [NAME]],
    ['exam.tasks.formLabel', en.exam.tasks.formLabel, [NAME]],
    ['exam.materials.kindLabel', en.exam.materials.kindLabel, [NAME]],
  ]

  it.each(NAMED)('%s isolates the name exactly once', (_path, fn, args) => {
    const text = fn(...args)
    expect(text).toContain(ISOLATED)
    // Nothing of the name outside the isolate.
    expect(text.split(ISOLATED).join('')).not.toContain(NAME)
    expect(text.split(FSI)).toHaveLength(2)
  })

  it('the function table above covers every isolate() call of en.ts', () => {
    const source = readFileSync(new URL('./en.ts', import.meta.url), 'utf8')
    const calls = source.split('\n').filter((line) => line.includes('${isolate(')).length
    // The shortfall (two lines, one function) and the draft block's label (one line, two names) are tested apart.
    const covered = NAMED.length + 2 /* the two shortfall lines */ + 1 /* calendar.building.draftBlockLabel */ + 1 /* board.draftMeta */
    expect(calls).toBe(covered)
  })

  // S59: the label of a draft block holds two pieces of user content, the task and the exam.
  it('calendar.building.draftBlockLabel isolates the task and the exam, and leaves out an exam it does not know', () => {
    const label = en.calendar.building.draftBlockLabel
    expect(label(NAME, '09:00–10:00', 'Algebra', 'Learning')).toBe(`Draft: ${ISOLATED}, 09:00–10:00, ${FSI}Algebra${PDI}, Learning`)
    expect(label('Integrals', '09:00–10:00', NAME, 'Learning')).toBe(`Draft: ${FSI}Integrals${PDI}, 09:00–10:00, ${ISOLATED}, Learning`)
    expect(label(NAME, '09:00–10:00', null, 'Learning')).toBe(`Draft: ${ISOLATED}, 09:00–10:00, Learning`)
  })

  // The line under a draft block's title in its sheet: as board.nextMeta, and without an exam the list does not know.
  it('board.draftMeta isolates the exam, and leaves out one it does not know', () => {
    expect(en.board.draftMeta('1.5 hours', NAME, 'Practice')).toBe(en.board.nextMeta('1.5 hours', NAME, 'Practice'))
    expect(en.board.draftMeta('1.5 hours', null, 'Practice')).toBe(', 1.5 hours. Practice')
  })

  it('calendar.building.writing names the days it has, and promises nothing when it has none', () => {
    const writing = en.calendar.building.writing
    expect(writing([])).toBe('I’m still writing your plan. Your first blocks will be here in a moment.')
    expect(writing(['Wed, 25 Nov'])).toBe('I’m still writing your plan. I’ve started with Wed, 25 Nov, and I’m filling in the rest now.')
    expect(writing(['Wed, 25 Nov', 'Thu, 26 Nov'])).toBe(
      'I’m still writing your plan. I’ve started with Wed, 25 Nov and Thu, 26 Nov, and I’m filling in the rest now.',
    )
  })

  it('calendar.building.changed counts one block and many', () => {
    expect(en.calendar.building.changed(1)).toBe('I changed 1 block in your first days after my last check.')
    expect(en.calendar.building.changed(3)).toBe('I changed 3 blocks in your first days after my last check.')
  })
})

describe('en: a day inside a sentence', () => {
  it('"Tomorrow" is lower case, a date keeps its capital', () => {
    expect(en.board.deferred('Tomorrow', '14:00')).toBe('I moved it to tomorrow at 14:00.')
    expect(en.board.deferred('Today', '09:00')).toBe('I moved it to today at 09:00.')
    expect(en.board.deferred('Sun, 22 Nov', '14:00')).toBe('I moved it to Sun, 22 Nov at 14:00.')
  })
})

// The prototype and the glossary (archi-voice.md) name the hours a student cannot study "busy time",
// in the calendar and in the settings alike: no student-facing text says "commitment".
describe('en: one word for busy time', () => {
  const literals = (source: string) => source.match(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g) ?? []
  const files = readdirSync(new URL('.', import.meta.url)).filter((name) => /^en[A-Za-z]*\.ts$/.test(name))
  it('reads every text file of the dictionary', () => {
    expect(files).toEqual(expect.arrayContaining(['en.ts', 'enCommitments.ts', 'enSettingsScreen.ts']))
  })
  it.each(files)('%s has no "commitment" inside a text', (name) => {
    const source = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '')
    expect(literals(source).filter((text) => /\bcommitments?\b/i.test(text))).toEqual([])
  })
  it('reads single, double and template strings alike', () => {
    expect(literals(`a: 'one', b: "two commitment", c: \`three\``)).toEqual(["'one'", '"two commitment"', '`three`'])
    expect(literals(`b: "Your commitments"`).filter((text) => /\bcommitments?\b/i.test(text))).toHaveLength(1)
  })
})

// S48 Task 10: the pace. The note of the exam screen says a rounded length ("about"), in the units of
// archi-voice.md; the settings never show the planner's default pace, and never say the plan was changed.
describe('en: the usual pace', () => {
  it.each([
    [1, '5 min'],
    [20, '20 min'],
    [37, '35 min'],
    [45, '45 min'],
    [58, '1 hour'],
    [60, '1 hour'],
    [70, '1 hour'],
    [90, '1.5 hours'],
    [100, '1.5 hours'],
    [180, '3 hours'],
    [200, '3.5 hours'],
  ])('%i minutes over the pace reads "about %s"', (minutes, text) => {
    expect(en.exam.overPace(minutes)).toBe(`At your usual pace, about ${text} of what I’ve planned for this exam may not get done. I’ve kept it all on your calendar.`)
  })
  it('the summary of the settings row: a percent, and words at the two ends of the scale', () => {
    expect(en.settings.pace.summary(70)).toBe('About 70%')
    expect(en.settings.pace.summary(55)).toBe('About 55%')
    // The server never reports under 50 or over 100: the ends are "or less" and "all".
    expect(en.settings.pace.summary(50)).toBe('Up to half')
    expect(en.settings.pace.summary(100)).toBe('All of it')
    expect(en.settings.pace.measured(70)).toContain('about 70%')
    expect(en.settings.pace.measured(50)).toBe('You usually finish up to half of what I plan, going by the blocks you mark done.')
    expect(en.settings.pace.measured(100)).not.toMatch(/\d/)
  })
  // The card's first line stands over a closed row that says "About 70%": it must not read as if I schedule by the pace.
  it('the intro of Study preferences speaks only of what the student sets', () => {
    expect(en.settings.preferences.intro).toBe('I schedule your study by what you set here. After you save, I’ll offer to update your plan.')
  })
  it('every time of day has its sentence', () => {
    expect(en.settings.pace.mostDone('morning')).toBe('You get the most done in the morning.')
    expect(en.settings.pace.mostDone('afternoon')).toBe('You get the most done in the afternoon.')
    expect(en.settings.pace.mostDone('evening')).toBe('You get the most done in the evening.')
    expect(en.settings.pace.mostDone('night')).toBe('You get the most done at night.')
  })
  const texts = (): string[] => {
    const p = en.settings.pace
    const windows = (['morning', 'afternoon', 'evening', 'night'] as const).map((w) => p.mostDone(w))
    const paces = [50, 55, 70, 95, 100].flatMap((n) => [p.summary(n), p.measured(n)])
    return [p.title, p.summaryNone, p.none, p.fullHours, p.fullHoursCovered, ...windows, ...paces, en.exam.overPace(180)]
  }
  it('no text holds the planner’s default pace, 85', () => {
    for (const text of texts()) expect(text).not.toMatch(/85/)
    const source = readFileSync(new URL('./en.ts', import.meta.url), 'utf8')
    const start = source.indexOf('    pace: {')
    expect(start).toBeGreaterThan(0)
    expect(source.slice(start, source.indexOf('\n    },', start))).not.toMatch(/85/)
  })
  it('speaks in the first person, with no exclamation mark and no middle dot', () => {
    for (const text of texts()) {
      expect(text).not.toMatch(/Archi|!|·|\bwe\b/i)
    }
  })
  it('never says the plan was fitted to the pace: the full hours stay planned', () => {
    for (const text of texts()) expect(text).not.toMatch(/within|fit|adjust|trim|shorter|lighter|reduce/i)
    expect(en.settings.pace.fullHours).toMatch(/full hours/)
    expect(en.settings.pace.none).toMatch(/full hours/)
    // What the number comes from, so a student who studies without marking knows what puts it right.
    expect(en.settings.pace.measured(70)).toMatch(/mark done/)
    expect(en.settings.pace.none).toMatch(/mark done/)
  })
})

// S29, the copy pass: a term of the glossary (archi-voice.md) has a capital only where a sentence or a label
// starts, or where it names a type. Inside a sentence it is lower case: "your me time", "busy time".
// S48 Task 15: the hour an exam starts. The form never names an hour of its own: when the question about the exam
// comes is the server's to say (two hours after the start, or 19:00 with no start time).
describe('en: the start time of an exam', () => {
  const x = en.onboardingExams

  it('the field is a question, and its hint says it may stay empty, with no hour in it', () => {
    expect(x.time).toBe('What time does it start?')
    expect(x.timeHint).toBe('You can leave it empty and add it later.')
    expect(x.timeHint).not.toMatch(/\d{1,2}:\d{2}/)
  })

  it('a half-typed time is asked to be finished or emptied, calmly', () => {
    expect(x.timeIncomplete).toBe('Finish the time, or leave it empty.')
  })

  it('no text of the field has an exclamation mark, a middle dot or a straight apostrophe', () => {
    for (const text of [x.time, x.timeHint, x.timeIncomplete, x.clearTime]) expect(text).not.toMatch(/[!·']/)
  })

  it('the date of an exam with a time: "16 December 2026, 09:00", in the header and in the row of step 1', () => {
    expect(en.exam.header.dateAt('16 December 2026', '09:00')).toBe('16 December 2026, 09:00')
    expect(x.details(en.exam.header.dateAt('20 January 2027', '09:00'), 'Hard')).toBe('20 January 2027, 09:00. Difficulty: hard')
  })
})

describe('en: a glossary term inside a sentence is lower case', () => {
  const TERMS = /[a-z,] (Me time|Busy time|Calendar|Timetable|Exam|Task|Block|Plan|Streak|Level|Badge|Materials|Reminders|Morning review|Retake)\b/
  const literals = (source: string) => source.match(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g) ?? []
  // enGarden.ts belongs to the progress session (.superpowers/s29/progress-deferred.md).
  const files = readdirSync(new URL('.', import.meta.url)).filter((name) => /^en[A-Za-z]*\.ts$/.test(name) && name !== 'enGarden.ts')
  it('the pattern catches a capital after a lower-case word, and not at the start', () => {
    expect(TERMS.test('I’ll save your Me time.')).toBe(true)
    expect(TERMS.test('Me time every day')).toBe(false)
    expect(TERMS.test('Saved. Busy time is your work.')).toBe(false)
    expect(TERMS.test('your me time covers them')).toBe(false)
  })
  it.each(files)('%s', (name) => {
    const source = readFileSync(new URL(`./${name}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '')
    expect(literals(source).filter((text) => TERMS.test(text))).toEqual([])
  })
  it('the full busy-time list of the settings names me time as the other sentences do', () => {
    expect(en.settingsScreen.prefs.tooManyBusy).toBe('You already have as many busy times as I can hold. Remove one, and I’ll save your me time.')
  })
})

// S29 Task 8: no dead key. Every leaf of the dictionary (a string, a function or a list) is read
// by some product file: one under src that is neither a test nor a dictionary file (i18n/en*.ts).
// A leaf counts as read when a file holds its last two path parts together ("timeline.scrollLabel"),
// or, for a file that took the parent into a short name (`const t = en.exam.timeline`, then
// `t.scrollLabel`), holds the parent (".timeline") and ".scrollLabel" both. The last name alone
// would not do: title, label and intro stand in dozens of places, and a dead key with such a name
// would never be found.
//
// A KNOWN LIMIT: this reads text, it does not analyse the code. A dead key whose own name and whose
// parent's name happen to stand in one file for another reason is not caught. The test catches most
// dead keys, not all of them.
describe('en: no dead key', () => {
  const SRC = fileURLToPath(new URL('..', import.meta.url))
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name)
      return entry.isDirectory() ? walk(path) : [path]
    })
  const PRODUCT = walk(SRC)
    .map((path) => relative(SRC, path).split(sep).join('/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('test/') && !/^i18n\/en[A-Za-z]*\.ts$/.test(file))
    .map((file) => ({ file, text: readFileSync(join(SRC, file), 'utf8') }))

  const leaves = (value: unknown, path: string[] = []): string[][] =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.entries(value).flatMap(([key, child]) => leaves(child, [...path, key]))
      : [path]

  // Keys read by a dynamic index (en.board.kinds[kind]), which no text search can see: the whole
  // section is allowed, and the line says where it is read. A new entry needs a place that reads it.
  const DYNAMIC: [string, string][] = [
    ['archie.alt', 'archie/Archie.tsx: en.archie.alt[mood]'],
    ['codes', 'i18n/codes.ts: en.codes[code] for every error code of the API'],
    ['board.kinds', 'TodayTasks, NextCard, CalendarBlock, BlockCard, FocusPage: en.board.kinds[block.task_kind]'],
    ['building.stages', 'BuildingStep, AnalysisSection: en.building.stages[stage]'],
    ['commitments.kinds', 'commitments/CommitmentDialog.tsx: en.commitments.kinds[k]'],
    ['exam.tasks.kinds', 'exam/TaskRow.tsx, TaskForm.tsx, AnalysisPreview.tsx: t.kinds[kind]'],
    ['onboardingMaterials.kinds', 'onboarding/MaterialItem.tsx, exam/MaterialsSection.tsx: t.kinds[kind]'],
    ['onboardingSchedule.windows', 'onboarding/ScheduleStep.tsx, settings/PreferencesForm.tsx: t.windows[window]'],
  ]
  // W04 Task 16 deleted the old daily screens, the gamification, the garden and the companion, and these keys
  // lost their last reader with them. en.ts beyond the lines that joined the deleted files waits for Task 19,
  // which deletes these keys and this list together. The list is exact: a key that is read again, or that is
  // gone, fails the check below, so it cannot hide a new dead key.
  const LEFT_FOR_TASK_19 = new Set([
    'board.badgeEarned', 'board.complete', 'board.completeLabel', 'board.completed', 'board.defer', 'board.deferLabel', 'board.deferUndone',
    'board.deferred', 'board.deferredSomewhere', 'board.draftMeta', 'board.extra', 'board.extraHint', 'board.levelUp', 'board.metaPart',
    'board.nextMeta', 'board.part', 'board.partName', 'board.pin', 'board.pinLabel', 'board.pinnedDone', 'board.report.failed',
    'board.report.loading', 'board.report.raise', 'board.report.raised', 'board.report.reason', 'board.report.task', 'board.report.tasks',
    'board.report.title', 'board.states.done', 'board.states.in_progress', 'board.states.overdue', 'board.uncomplete',
    'board.uncompleteLabel', 'board.uncompleted', 'board.unpin', 'board.unpinLabel', 'board.unpinnedDone', 'board.why.title',
    'board.xpGained', 'board.xpLost', 'calendar.building.changed', 'calendar.building.draftBlockLabel', 'calendar.building.draftLabel',
    'calendar.building.draftMeta', 'calendar.building.draftSheet', 'calendar.building.draftSheetTitle', 'calendar.building.pendingDay',
    'calendar.building.ready', 'calendar.building.retry', 'calendar.building.seeSummary', 'calendar.building.stalled',
    'calendar.building.summaryClose', 'calendar.building.writing', 'calendar.week', 'closure.progress.retake',
    'closure.progress.retakeLabel', 'closure.progress.summary', 'closure.row.open', 'closure.row.say', 'closure.row.sayMany',
    'move.cancelled', 'move.confirm', 'move.current', 'move.dialogLead', 'move.dialogTitle', 'move.empty', 'move.loadFailed',
    'move.loading', 'move.move', 'move.moveLabel', 'move.moved', 'move.refused', 'move.slotsLabel', 'move.undone', 'offline.blockOnly',
    'offline.doneQueued', 'offline.focusDone', 'progress.badges.earned', 'progress.badges.earnedOn', 'progress.badges.earnedTitle',
    'progress.badges.groups.blocks', 'progress.badges.groups.first', 'progress.badges.groups.level', 'progress.badges.groups.streak',
    'progress.badges.groups.xp', 'progress.badges.items.first_task.description', 'progress.badges.items.first_task.name',
    'progress.badges.items.iron_will_10.description', 'progress.badges.items.iron_will_10.name',
    'progress.badges.items.iron_will_100.description', 'progress.badges.items.iron_will_100.name',
    'progress.badges.items.iron_will_14.description', 'progress.badges.items.iron_will_14.name',
    'progress.badges.items.iron_will_30.description', 'progress.badges.items.iron_will_30.name',
    'progress.badges.items.iron_will_7.description', 'progress.badges.items.iron_will_7.name',
    'progress.badges.items.knowledge_seeker_10.description', 'progress.badges.items.knowledge_seeker_10.name',
    'progress.badges.items.knowledge_seeker_20.description', 'progress.badges.items.knowledge_seeker_20.name',
    'progress.badges.items.knowledge_seeker_25.description', 'progress.badges.items.knowledge_seeker_25.name',
    'progress.badges.items.knowledge_seeker_5.description', 'progress.badges.items.knowledge_seeker_5.name',
    'progress.badges.items.knowledge_seeker_50.description', 'progress.badges.items.knowledge_seeker_50.name',
    'progress.badges.items.task_master_10.description', 'progress.badges.items.task_master_10.name',
    'progress.badges.items.task_master_100.description', 'progress.badges.items.task_master_100.name',
    'progress.badges.items.task_master_20.description', 'progress.badges.items.task_master_20.name',
    'progress.badges.items.task_master_50.description', 'progress.badges.items.task_master_50.name',
    'progress.badges.items.xp_1000.description', 'progress.badges.items.xp_1000.name', 'progress.badges.items.xp_10000.description',
    'progress.badges.items.xp_10000.name', 'progress.badges.items.xp_5000.description', 'progress.badges.items.xp_5000.name',
    'progress.badges.nextTitle', 'progress.badges.none', 'progress.badges.notEarned', 'progress.badges.progressTo',
    'progress.badges.seeAll', 'progress.badges.summary', 'progress.badges.title', 'progress.badges.towards', 'progress.badges.unknown.name',
    'progress.days.summary', 'progress.days.weekdayLetters', 'progress.level.barValue', 'progress.level.blocksDone', 'progress.level.level',
    'progress.level.max', 'progress.level.title', 'progress.level.totalXp', 'progress.streak.current', 'progress.streak.days',
    'progress.streak.keepGoing', 'progress.streak.longest', 'progress.streak.start', 'progress.streak.studiedToday',
    'progress.streak.title', 'review.allDone', 'review.complete', 'review.completeLabel', 'review.details', 'review.lead',
    'review.moveNext', 'review.moveToday', 'review.moveTodayLabel', 'review.moveUndone', 'review.moved', 'review.movedSomewhere',
    'review.moving', 'review.skip', 'review.skipLabel', 'review.skipUndone', 'review.skipped', 'review.when', 'shell.progressChip',
    'today.blocks', 'today.moreBlocks', 'today.next', 'today.nextAt', 'today.noBlocksToday', 'today.noTasks', 'today.noTasksHint',
    'today.progress', 'today.progressLabel', 'today.toExams',
  ])
  const isDynamic = (path: string[]) =>
    DYNAMIC.some(([section]) => path.join('.') === section || path.join('.').startsWith(`${section}.`))

  // A file reads a key when it names the last two parts together, or takes the parent whole into a
  // short name (`en.exam.timeline` not followed by a member or an index) and names `.key` too. A file
  // that only reads other keys of the parent (`en.common.loading`) does not take it whole.
  const isRead = (path: string[], files = PRODUCT) => {
    const key = path[path.length - 1] ?? ''
    const parent = (path.length > 1 ? path[path.length - 2] : 'en') ?? 'en'
    const whole = new RegExp(`\\ben(\\.\\w+)*\\.${parent}\\b(?!\\s*[.\\[])`)
    return files.some(
      ({ text }) =>
        text.includes(`${parent}.${key}`) ||
        text.includes(`en${parent.charAt(0).toUpperCase()}${parent.slice(1)}.${key}`) ||
        (whole.test(text) && text.includes(`.${key}`)),
    )
  }

  it('the search finds a key that is read and one that is not', () => {
    const sample = [{ file: 'a.tsx', text: 'const t = en.exam.timeline\nreturn t.scrollLabel' }]
    expect(isRead(['exam', 'timeline', 'scrollLabel'], sample)).toBe(true)
    expect(isRead(['exam', 'timeline', 'gone'], sample)).toBe(false)
    expect(isRead(['exam', 'other', 'scrollLabel'], sample)).toBe(false)
    expect(isRead(['exam', 'timeline', 'scrollLabel'], [{ file: 'b.tsx', text: 'en.exam.timeline.scrollLabel' }])).toBe(true)
    // a file that reads other keys of the parent does not read this one
    expect(isRead(['common', 'next'], [{ file: 'd.tsx', text: 'en.common.loading, x.next' }])).toBe(false)
    expect(isRead(['common', 'next'], [{ file: 'e.tsx', text: 'const c = en.common\nc.next' }])).toBe(true)
    expect(isRead(['pwa', 'fallback'], [{ file: 'f.ts', text: 'enPwa.fallback' }])).toBe(true)
    // the name alone is not enough
    expect(isRead(['exam', 'timeline', 'title'], [{ file: 'c.tsx', text: 'x.title' }])).toBe(false)
  })

  it('reads the product files and the leaves it is meant to read', () => {
    const names = PRODUCT.map((item) => item.file)
    expect(names).toContain('app/AppShell.tsx')
    expect(names).not.toContain('i18n/en.ts')
    const all = leaves(en).map((path) => path.join('.'))
    expect(all).toContain('exam.timeline.scrollLabel')
    expect(all).toContain('settingsScreen.prefs.tooManyBusy')
    expect(all.length).toBeGreaterThan(500)
  })

  it('every key of the dictionary is read somewhere in the product', () => {
    const dead = leaves(en)
      .filter((path) => !isDynamic(path))
      .filter((path) => !isRead(path))
      .map((path) => path.join('.'))
    expect(dead.filter((key) => !LEFT_FOR_TASK_19.has(key))).toEqual([])
  })

  it('every key left for Task 19 is still in the dictionary and still unread', () => {
    const all = new Set(leaves(en).map((path) => path.join('.')))
    expect([...LEFT_FOR_TASK_19].filter((key) => !all.has(key))).toEqual([])
    expect([...LEFT_FOR_TASK_19].filter((key) => isRead(key.split('.')))).toEqual([])
  })

  it('the dynamic sections are still read by an index', () => {
    expect(isDynamic(['board', 'kinds', 'learn'])).toBe(true)
    expect(isDynamic(['board', 'kindsOther'])).toBe(false)
    const unread = DYNAMIC.filter(([section]) => {
        const last = section.split('.').pop() ?? section
        return !PRODUCT.some(({ text }) => new RegExp(`\\b${last}\\[`).test(text))
      })
      .map(([section]) => section)
    expect(unread).toEqual([])
  })
})
