import { PRODUCT_NAME } from '../product'
import { isolate } from './bidi'
import { enClosure } from './enClosure'
import { enCommitments } from './enCommitments'
import { enControls } from './enControls'
import { enCrash } from './enCrash'
import { enEntry } from './enEntry'
import { enExams } from './enExams'
import { enOffline } from './enOffline'
import { enOnboardingFlow } from './enOnboardingFlow'
import { enPwa } from './enPwa'
import { enSettingsScreen } from './enSettingsScreen'
import { inSentence } from './locale'

// Every text the user reads or hears, in the voice of design-language.md section 8: the app speaks
// in the first person, short, and addresses the user as "you". Never "WhatsNext will", never the
// "we" of a company. One section per screen; shared pieces in `common`, `errors` and `codes`.
// A screen fills only its own section. A function that takes user content (an exam name, a task
// title, a file name) wraps it in isolate(), so a Hebrew name keeps its order inside the sentence.

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${String(n)} ${many}`)

// The rounds of a recall (en.board.why.recall_round): the planner has four.
const RECALL_ORDINALS: readonly string[] = ['first', 'second', 'third', 'fourth']

// A count of days: "1 day", "5 days". Shared by the progress board and the progress chip.
const dayCount = (n: number) => plural(n, 'day', 'days')

// The word that marks an extra task (board.extra), also the end of board.withExtra.
const EXTRA = 'Extra'

export const en = {
  appName: PRODUCT_NAME,
  tagline: 'Tell me your exams and share your materials. I’ll build your study plan, day by day.',
  common: {
    loading: 'Loading…',
    retry: 'Try again',
    undo: 'Undo',
    close: 'Close',
    back: 'Back',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    notifications: 'Messages',
    // S26
    choose: 'Choose',
  },
  // S16: the crash screen (AppErrorBoundary, and the boot fallback in index.html); texts in enCrash.ts.
  crash: enCrash,
  commitments: enCommitments,
  controls: enControls,
  entry: enEntry,
  exams: enExams,
  // S45: closing an exam and Moed B; texts in enClosure.ts.
  closure: enClosure,
  onboardingFlow: enOnboardingFlow,
  settingsScreen: enSettingsScreen,
  shell: {
    signOut: 'Sign out',
    mainNav: 'Main navigation',
    // W04 Task 15: the first destination, the new main screen (it replaced the calendar and the progress).
    next: 'Next',
    // S15
    exams: 'Exams',
    settings: 'Settings',
    // S26
    skipToContent: 'Skip to content',
    profile: 'Profile',
    // S31: the name of the progress chip in the header, a link to the progress board.
    progressChip: (streak: number, level: number) =>
      streak === 0 ? `No streak yet, level ${String(level)}` : `${String(streak)}-day streak, level ${String(level)}`,
  },
  // S31: the switch of the calendar between the day and the week.
  calendar: {
    view: 'View',
    day: 'Day',
    week: 'Week',
    // S59: the calendar while the first plan is still being built. The student is brought here as soon as
    // a draft of the first study days exists; the rest of the plan arrives a little later.
    building: {
      // My row above the calendar, while I write. `days` are the draft's study days as short dates
      // ('Wed, 25 Nov'). It does not promise whole days: the final plan adds blocks to them.
      writing: (days: readonly string[]) => {
        const [first, second] = days
        if (first === undefined) return 'I’m still writing your plan. Your first blocks will be here in a moment.'
        const started = second === undefined ? first : `${first} and ${second}`
        return `I’m still writing your plan. I’ve started with ${started}, and I’m filling in the rest now.`
      },
      // My row, when I could not reach my work on the plan for about half a minute. I keep trying;
      // the button asks me again at once.
      stalled: 'I can’t reach my work on your plan right now. I’m still trying, and you can ask me to try again.',
      retry: 'Retry',
      // On a day after the draft's days, in the place its blocks will take.
      pendingDay: 'I’m still writing this day.',
      // On a draft block, and the start of its accessible name.
      draftLabel: 'Draft',
      draftMeta: (range: string) => `Draft, ${range}`,
      // The task and the exam are user content. An exam the list does not know is left out.
      draftBlockLabel: (title: string, range: string, exam: string | null, kind: string) =>
        `Draft: ${isolate(title)}, ${range}${exam === null ? '' : `, ${isolate(exam)}`}, ${kind}`,
      draftSheetTitle: 'Draft block',
      draftSheet: 'I’m still checking this block. You can mark it once your plan is ready.',
      // My row once the final plan is on the calendar, and the button that opens its summary.
      ready: 'Your plan is ready.',
      seeSummary: 'See what I built',
      // Only when the final plan moved or dropped blocks of the draft.
      changed: (count: number) =>
        `I changed ${count === 1 ? '1 block' : `${String(count)} blocks`} in your first days after my last check.`,
      summaryClose: 'Back to my calendar',
    },
  },
  login: {
    google: 'Continue with Google',
    failed: 'I couldn’t start the sign-in. Please try again.',
  },
  callback: {
    title: 'Signing in',
    working: 'Finishing your sign-in…',
    failed: 'I couldn’t finish your sign-in. You can try again from the sign-in screen.',
    backToLogin: 'Back to sign-in',
  },
  errors: {
    generic: 'Something went wrong. Please try again in a moment.',
    unreachable: 'I couldn’t reach the server. Please try again in a moment.',
    offline: 'You’re offline, so I couldn’t save that. Try again once the connection is back.',
  },
  // The text of every code the API, the worker and the planner send (codes.ts reads it).
  // A function takes the problem's extra fields, already checked by codes.ts.
  codes: {
    // API problems
    unauthenticated: 'Please sign in again.',
    not_found: 'I couldn’t find that.',
    validation_error: 'Some of the details aren’t valid. Check them and try again.',
    database_unavailable: 'I’m not available right now. Please try again in a moment.',
    plan_conflict: 'That change clashes with another block. Refresh and try again.',
    stale_plan: 'Your plan changed in the meantime. I’m showing the latest version.',
    placement_failed: 'I couldn’t find a free spot for this task. You can ask me to replan your calendar.',
    invalid_state: 'That can’t be done right now.',
    nothing_to_undo: 'There’s nothing to undo.',
    dependency_cycle: 'That would make tasks depend on each other in a loop.',
    exam_in_past: 'That exam date has already passed. Pick a future date.',
    network: 'I couldn’t reach the server. Check your connection and try again.',
    timeout: 'The server took too long to answer. Please try again in a moment.',
    // Materials (S10)
    file_missing: 'The file didn’t reach me. Try uploading it again.',
    file_too_large: (limitMb: number | null) =>
      limitMb === null ? 'That file is too large.' : `That file is too large. I can take up to ${String(limitMb)} MB.`,
    unsupported_file: 'I can read PDF, JPG and PNG files only.',
    pdf_unreadable: 'I couldn’t read that PDF. It may be damaged or password-protected.',
    storage_unavailable: 'File storage isn’t available right now. Please try again in a moment.',
    material_missing: 'The file was deleted before I finished reading it.',
    internal_error: 'Something went wrong on my side. Please try again in a moment.',
    worker_crashed: 'I was interrupted halfway. Please try again.',
    unknown_kind: 'Something went wrong on my side. Please try again in a moment.',
    pages_truncated: 'That file is long, so I read only its first pages.',
    text_truncated: 'Some of the text is very long, so I read only its beginning.',
    too_many_materials: (limit: number | null) =>
      limit === null
        ? 'This exam has reached its file limit. Delete a file to add another.'
        : `An exam can have up to ${String(limit)} files. Delete one (a failed one counts too) to add another.`,
    already_exists: 'That file is already here.',
    // Course analysis (S11)
    exam_missing: 'The exam was deleted before I finished analysing it.',
    already_analyzed: 'I’ve already analysed this exam.',
    no_study_time:
      'There’s no study time before this exam. Check its date and your study hours, or whether your me time covers them.',
    analysis_invalid: 'I couldn’t build tasks from this exam’s materials. Please try again.',
    ai_unavailable: 'I’m handling a lot right now. Please try again in a few minutes.',
    ai_rejected: 'I couldn’t work with those materials. Try uploading different files.',
    ai_refused: 'I can’t process those materials.',
    ai_not_configured: 'Analysis isn’t set up right now. Please try again later.',
    response_truncated: 'The analysis was cut off halfway. Please try again.',
    // Analysis warnings (S11)
    under_budget: 'Your materials need less time than you have, so some time stays free.',
    trimmed_to_budget: 'There were more tasks than time, so I left out some of the practice.',
    materials_not_ready: 'Some files weren’t ready yet, so I didn’t include them.',
    scanned_pages_skipped: 'There were too many scanned pages, so I left some of them out.',
    budget_raised_to_minimum: 'The essential tasks need more time than you have before the exam, so your plan is tight.',
    // Plan generation (S12)
    ai_no_credit: 'Analysis isn’t available right now. It’s being fixed, so please try again later.',
    ai_quota_exceeded: (resetsAt: string | null) =>
      resetsAt === null
        ? 'You’ve reached today’s limit for building plans. You can try again tomorrow.'
        : `You’ve reached today’s limit for building plans. You can try again after ${resetsAt}.`,
    nothing_to_analyze: 'I’ve already analysed all your exams. You can ask me to replan your calendar.',
    materials_processing: 'I’m still reading the files you uploaded.',
    // Planner reasons: why a task is not on the calendar (S06–S08)
    no_study_days: 'There are no study days before the exam.',
    not_enough_time: 'There isn’t enough time before the exam.',
    no_contiguous_window: 'There’s no unbroken stretch of time long enough.',
    dependency_not_scheduled: 'The task it depends on isn’t on the calendar.',
    dependency_too_late: 'The task it depends on ends too late.',
    longer_than_daily_minutes: 'It’s longer than your daily study time.',
    dependent_too_early: 'A task that depends on it is already scheduled earlier.',
    // S47: an extra task that did not fit. Not a shortage, and the sentence says so.
    optional_no_time: 'It’s extra, so it’s fine that I didn’t find room for it.',
    // S18: the morning review and moving a block within its day
    no_time_today: 'There’s no free spot today that fits the whole task.',
    slot_taken: 'Another block already has that time.',
    outside_day: 'A block can only move to a free time later the same day.',
    // S35: availability, through the calendar (S32) and the settings (S34). S44: the split offer of the
    // banner. W04 Task 16 deleted the calendar's codes file (enCalendarCodes.ts) with the calendar; its
    // codes moved here word for word, since the server can still send them and codeText reads them here.
    slot_busy: 'That time overlaps busy time in your calendar.',
    event_in_past: 'That time has already passed.',
    too_many_events: 'You have too many upcoming events. Delete one to add another.',
    not_after_starts_at: 'The end time needs to come after the start time.',
    too_long: 'Busy time can be up to 14 days long.',
    nothing_to_place: 'I don’t have a task I can bring forward right now.',
    no_free_time: 'That time is already taken in your calendar.',
    too_many_commitments: (limit: number | null) =>
      limit === null
        ? 'You’ve reached the limit of weekly busy times. Delete one to add another.'
        : `You can have up to ${String(limit)} weekly busy times. Delete one to add another.`,
    too_short: 'A busy time needs to be at least 15 minutes long.',
    range_too_long: 'That’s too long a range for me to show at once.',
    already_applied: 'I’ve already saved that timetable.',
    job_not_ready: 'I haven’t finished reading that yet. Give me a moment.',
    timetable_unreadable: 'I couldn’t read a timetable in that file. Try a sharper photo or a PDF.',
    timetable_invalid: 'I couldn’t make sense of that timetable. Try again, or add your busy times by hand.',
    too_many_pages: 'That PDF has too many pages. Send me only the page with your timetable.',
    // S44: the task has no offer now (split or dismissed, a deferral undone, a block done or started, or the bites no longer fit).
    no_split_offer: 'I don’t have a split to offer for this task right now.',
    // Push reminders (S16)
    push_endpoint_invalid: 'This browser gave me a reminder address I can’t use. Try a different browser.',
    // Rate limiting (S21)
    rate_limited: 'You’re going a bit fast for me. Give me a few seconds and try again.',
  },
  // "Did not fit" reports, with the exam name (codes.ts).
  report: {
    cycle: 'It’s part of a loop of tasks that depend on each other.',
    hours: (minutes: number) => {
      const hours = Math.round((minutes / 60) * 2) / 2
      if (hours <= 0.5) return 'half an hour'
      if (hours === 1) return '1 hour'
      return `${String(hours)} hours`
    },
    shortfall: (exam: string, missing: string, daily: string | null) =>
      daily === null
        ? `I’m ${missing} short for ${isolate(exam)}. You can drop tasks, add study time or move the exam.`
        : `I’m ${missing} short for ${isolate(exam)}. You can raise your daily study time to ${daily}, or drop tasks.`,
  },
  notFound: { title: 'Page not found', body: 'This address doesn’t exist, or the page has moved.', backHome: 'Back to home' },
  config: {
    title: 'The app isn’t configured',
    body: 'Environment variables are missing from web/.env, or their values aren’t valid:',
  },
  // S13
  onboarding: {
    stepOf: (step: number, total: number) => `Step ${String(step)} of ${String(total)}`,
    stepsLabel: 'Setup steps',
    // S34 decision 4: the fourth step is the fixed hours; the build is not a numbered step.
    steps: ['Exams', 'Materials', 'Questions', 'Busy time'],
    // S28: the one button of steps 1 and 2 (step 3 says what it starts: "Build my plan").
    continue: 'Continue',
  },
  onboardingExams: {
    title: 'Which exams are coming up?',
    intro: 'Add each exam with its date and how hard it feels to you. You can change all of this later.',
    name: 'Exam name',
    namePlaceholder: 'For example: Algorithms',
    nameRequired: 'Give the exam a name.',
    nameTooLong: 'That name is too long. Keep it under 200 characters.',
    date: 'Exam date',
    dateRequired: 'Pick a full date for the exam.',
    dateTooEarly: 'Pick a date from tomorrow onwards.',
    dateTooLate: 'Pick a date within two years from today.',
    // S48: the hour the exam starts, asked after the date. It may stay empty, and the hint names no hour:
    // when I ask how the exam went is the server's to say, and it depends on this very field.
    time: 'What time does it start?',
    timeHint: 'You can leave it empty and add it later.',
    // A half-typed time (09:--) when the form is saved: neither a time nor an empty field.
    timeIncomplete: 'Finish the time, or leave it empty.',
    // The X at the end of the time field, for a screen reader: it empties the field.
    clearTime: 'Remove the start time',
    difficulty: 'How hard does this exam feel to you?',
    difficultyLevels: ['Very easy', 'Easy', 'Medium', 'Hard', 'Very hard'],
    add: 'Add exam',
    // The name of the list of added exams, for a screen reader.
    listTitle: 'Your exams',
    deleteExam: (name: string) => `Delete: ${isolate(name)}`,
    deleted: (name: string) => `Deleted ${isolate(name)}`,
    restored: (name: string) => `Restored ${isolate(name)}`,
    difficultyOf: (label: string) => `Difficulty: ${label.toLowerCase()}`,
    // The subtitle of an exam's row: "20 January 2027. Difficulty: hard".
    details: (date: string, difficulty: string) => `${date}. Difficulty: ${difficulty.toLowerCase()}`,
  },
  onboardingMaterials: {
    title: 'Do you have materials from your courses?',
    intro: 'They’re optional, but with them I can fit the plan to your course. Past exams with solutions help me the most.',
    // S28: the same button as "Continue", when no exam has a file: the skip is said in the button itself.
    continueWithout: 'Continue without materials',
    privacy: 'Your files are sent to Anthropic for processing, so I can build tasks from them.',
    fileTypes: 'PDF, JPG or PNG, up to 20 MB per file and 15 files per exam.',
    addFiles: 'Add files',
    // Starts with the visible text, so a screen reader user and a voice control user find the same button.
    addFilesFor: (exam: string) => `Add files for ${isolate(exam)}`,
    filesOf: (exam: string) => `Files for ${isolate(exam)}`,
    empty: 'No files for this exam yet.',
    noExams: 'No exams yet',
    noExamsHint: 'Go back a step to add an exam.',
    // The start of a file's subtitle, before its status: "Past exam, PDF." The kind is missing when a
    // control shows it, and the type when the name has no extension.
    fileLead: (kind: string | null, type: string | null) => {
      const parts = [kind, type].filter((part) => part !== null)
      return parts.length === 0 ? '' : `${parts.join(', ')}.`
    },
    uploading: 'Uploading…',
    processing: 'Reading the file…',
    ready: (pages: number | null) => (pages === null ? 'Ready' : `Ready, ${plural(pages, 'page', 'pages')}`),
    remove: 'Remove',
    removeNamed: (name: string) => `Remove: ${isolate(name)}`,
    retryNamed: (name: string) => `Try again: ${isolate(name)}`,
    deleteNamed: (name: string) => `Delete: ${isolate(name)}`,
    deleted: (name: string) => `Deleting ${isolate(name)}`,
    deleteFailed: (name: string) => `I couldn’t delete ${isolate(name)}.`,
    kinds: {
      syllabus: 'Syllabus',
      summary: 'Summary',
      past_exam: 'Past exam',
      solution: 'Solution',
      notes: 'Notes',
      other: 'Other',
    },
  },
  onboardingSchedule: {
    intro: 'I’ll use your answers to schedule study at the hours that suit you.',
    hoursQuestion: 'How many hours a day feels realistic for you?',
    hours: (hours: number) => plural(hours, 'hour', 'hours'),
    windowsQuestion: 'When do you like to study?',
    windowsHint: 'You can pick more than one.',
    windows: {
      morning: { label: 'Morning', range: '06:00–12:00' },
      afternoon: { label: 'Afternoon', range: '12:00–17:00' },
      evening: { label: 'Evening', range: '17:00–21:00' },
      night: { label: 'Night', range: '21:00–02:00' },
    },
    windowsRequired: 'Pick at least one time of day.',
    nightNote: 'The night before an exam or a rest day ends at midnight.',
    build: 'Build my plan',
  },
  building: {
    title: 'I’m building your plan',
    // The range comes from onboarding/buildTime.ts, by the number of exams (S59).
    introUnderMinute:
      'This usually takes under a minute. You can close the page: I’ll keep working, and your plan will be on your calendar when you’re back.',
    intro: (min: number, max: number) =>
      `This usually takes ${String(min)}–${String(max)} minutes. You can close the page: I’ll keep working, and your plan will be on your calendar when you’re back.`,
    // S58: one thing to do while waiting. The button is the settings one (notifications.enable).
    remindWhileWaiting: 'While you wait, I can remind you before each study block, even when the app is closed.',
    remindersOn: 'Reminders are on. I’ll remind you before each block.',
    waitingMaterials: 'Reading your files…',
    starting: 'Getting started…',
    progressLabel: 'Plan building progress',
    // The stages of generate_plan (spec 7.8). An unknown stage shows `starting`.
    stages: {
      reading_materials: 'Reading your materials',
      analyzing: 'Studying the material and building tasks',
      validating: 'Checking the tasks',
      saving: 'Saving the tasks',
      planning: 'Placing the tasks on your calendar',
    },
    doneTitle: 'Your plan is ready',
    examsTitle: 'Exams',
    unknownExam: 'Exam',
    examTasks: (count: number) => plural(count, 'task', 'tasks'),
    examSkipped: 'Not analysed this time. Its current tasks stay.',
    examFailed: 'Not analysed:',
    someFailed: 'I couldn’t analyse some of your exams. I built the plan from the rest, and you can try again later.',
    gapsTitle: 'Topics with no material',
    unscheduled: (count: number) => (count === 1 ? '1 task didn’t fit.' : `${String(count)} tasks didn’t fit.`),
    toToday: 'See what’s next',
    failedTitle: 'I couldn’t build your plan',
    scheduleAnalyzed: 'Schedule what’s already analysed',
    replanReason: 'I can place the tasks of the exams I’ve already analysed on your calendar.',
  },
  replan: {
    title: 'Replan your calendar',
    loading: 'Working out what would change…',
    added: (count: number) => plural(count, 'new study block', 'new study blocks'),
    removed: (count: number) => (count === 1 ? '1 block comes off the calendar' : `${String(count)} blocks come off the calendar`),
    noChange: 'Your calendar is already up to date. Nothing to change.',
    nothingToSchedule: 'There’s nothing to schedule yet: no exam has tasks.',
    unscheduledTitle: 'What didn’t fit',
    unscheduledGroup: (count: number, reason: string) => `${plural(count, 'task', 'tasks')}: ${reason}`,
    confirm: 'Confirm',
    notNow: 'Not now',
    // The only button when there is nothing to apply. Not "Close": the dialog's own close button
    // has that name, and two buttons must not share one.
    understood: 'Got it',
    applied: 'Calendar updated',
    timezoneChanged: 'I updated your time zone to match this device. It’s worth replanning your calendar so your blocks match local time.',
    timezoneReason: 'Your device’s time zone changed, so your study windows moved.',
    showChange: 'Show the change',
  },
  // S14: the pieces that the day and the week share (web/src/board).
  board: {
    kinds: {
      learn: 'Learning',
      practice: 'Practice',
      review: 'Review',
      simulation: 'Simulation',
      simulation_review: 'Simulation review',
      custom: 'Task',
      // S47: the plan's own rounds.
      recall: 'Recall',
      final_review: 'Final review',
    },
    // S47: a task that adds to the plan and is the first to go when time is short. Text after the kind in
    // the details line ("Algorithms, Recall, Extra"), never a Badge: it is not a state (design language 5.5).
    extra: EXTRA,
    withExtra: (kind: string) => `${kind}, ${EXTRA}`,
    // Under the block's card in its sheet, when the task is extra.
    extraHint: 'Extra tasks add to your plan, and I let them go first when time gets short.',
    // S47: why the block is on its day, in its sheet: a small heading and one sentence, by the code of
    // the planner (WhyCode). No sentence names the task or its topic: the title is right above it.
    why: {
      title: 'Why this day',
      phase_learn: 'I put the material itself early, so there’s time to practise it before the exam.',
      phase_practice: 'I put practice after the learning, while there’s still time to work on what it turns up.',
      phase_final: 'I keep final reviews close to the exam, so the material is fresh when you sit it.',
      // days: since the round before it (since the learning, for the first), or null when that is not known.
      recall_round: (round: number, days: number | null) => {
        const ordinal = RECALL_ORDINALS[round - 1]
        if (ordinal === undefined) return 'This is a recall of something you’ve already learned.'
        const before = round === 1 ? 'the learning' : `the ${RECALL_ORDINALS[round - 2] ?? 'last'}`
        if (days === null) return `This is your ${ordinal} recall.`
        if (days <= 0) return `This is your ${ordinal} recall, on the same day as ${before}.`
        return `This is your ${ordinal} recall, ${plural(days, 'day', 'days')} after ${before}.`
      },
      simulation_spread: 'I keep simulations to one a day, after you’ve been through the material.',
      after_simulation: 'I put this soon after its simulation, while your answers are still fresh.',
      catch_up: 'A block for this went by, so I found it a new spot.',
      // layer: 3 is an extra recall, 2 any other extra task, 4 is kept for a later scope. One sentence for
      // them all: the Extra mark and its hint are right above it, so it does not say "extra" again.
      // It still takes the layer, so a screen passes it and a layer can get words of its own here alone.
      optional_layer: ((): string => 'I had room for this one here.') as (layer: number) => string,
    },
    states: {
      in_progress: 'Now',
      overdue: 'Overdue',
      done: 'Done',
    },
    part: (index: number, count: number) => `Part ${String(index)} of ${String(count)}`,
    // blockName (blockName.ts): two parts of one task on one day must not share a button name.
    partName: (title: string, part: string) => `${isolate(title)} (${part})`,
    // The details of a block's card (calendar/BlockCard), after the time range: ", 1.5 hours.
    // Algorithms, Learning". Commas and full stops, never a middle dot (design language 5.2).
    nextMeta: (duration: string, exam: string, kind: string) => `, ${duration}. ${isolate(exam)}, ${kind}`,
    // S59: the same line for a block of the draft, whose exam the list may not know.
    draftMeta: (duration: string, exam: string | null, kind: string) =>
      `, ${duration}. ${exam === null ? '' : `${isolate(exam)}, `}${kind}`,
    // A split task adds its part to either line: ". Part 1 of 2".
    metaPart: (part: string) => `. ${part}`,
    complete: 'Done',
    uncomplete: 'Mark as not done',
    defer: 'Defer',
    pin: 'Lock',
    unpin: 'Unlock',
    // Every list has several "Done" buttons, so the accessible name says which task.
    completeLabel: (title: string) => `Done: ${isolate(title)}`,
    uncompleteLabel: (title: string) => `Mark as not done: ${isolate(title)}`,
    deferLabel: (title: string) => `Defer: ${isolate(title)}`,
    pinLabel: (title: string) => `Lock: ${isolate(title)}`,
    unpinLabel: (title: string) => `Unlock: ${isolate(title)}`,
    completed: 'Marked as done',
    uncompleted: 'Marked as not done',
    // S18: what the "done" toast adds from S19's progress, joined to the text above with ". ".
    xpGained: (xp: number) => `+${String(xp)} XP`,
    xpLost: (xp: number) => `−${String(xp)} XP`,
    levelUp: (level: number) => `You reached level ${String(level)}`,
    badgeEarned: (names: string) => `New badge: ${names}`,
    pinnedDone: 'Locked in place',
    unpinnedDone: 'Unlocked',
    deferred: (day: string, time: string) => `I moved it to ${inSentence(day)} at ${time}.`,
    deferredSomewhere: 'I deferred the task.',
    deferUndone: 'Deferral undone',
    today: 'Today',
    tomorrow: 'Tomorrow',
    yesterday: 'Yesterday',
    // durationText (time.ts): minutes under an hour, whole and half hours, else hours and minutes.
    minute: '1 min',
    minutes: (n: number) => `${String(n)} min`,
    hour: '1 hour',
    hourAndHalf: '1.5 hours',
    twoHours: '2 hours',
    hours: (n: number) => plural(n, 'hour', 'hours'),
    hoursAndMinutes: (hours: string, minutes: number) => `${hours} ${String(minutes)} min`,
    report: {
      title: 'What didn’t fit',
      loading: 'Checking why…',
      failed: 'I couldn’t check why these tasks didn’t fit.',
      tasks: 'Tasks that didn’t fit',
      task: (title: string, duration: string) => `${isolate(title)} (${duration})`,
      // After the task, when the preview said why: "Chapter 3 (1.5 hours): There isn't enough time before the exam."
      reason: (reason: string) => `: ${reason}`,
      raise: (duration: string) => `Raise to ${duration} a day`,
      raised: (duration: string) => `Your daily study time is now ${duration}. You can ask me to replan your calendar.`,
      // S47: a quiet line under the list, for the extra tasks that did not fit either (they are not in the list).
      extraLeft: (count: number) => `${plural(count, 'extra task', 'extra tasks')} didn’t fit either, and that’s fine.`,
    },
  },
  // S14
  today: {
    title: 'Today',
    progressLabel: 'Today’s progress',
    progress: (done: number, total: number) => `${String(done)} of ${plural(total, 'minute', 'minutes')}`,
    next: 'Up next',
    // The next block when it is on a later day: "Tomorrow, 09:00".
    nextAt: (day: string, time: string) => `${day}, ${time}`,
    blocks: 'Today’s blocks',
    // Today's list when the next block (today's) has its own card above it.
    moreBlocks: 'Later today',
    // A line above the next block when it is on a later day.
    noBlocksToday: 'No blocks today.',
    // The empty screen: a title, one line, and a link to the exams screen (S27 decision 11).
    noTasks: 'Your calendar is empty',
    noTasksHint: 'I build it from your exams and their materials.',
    toExams: 'Go to exams',
  },
  // S18: the morning review card (web/src/today/ReviewCard.tsx).
  review: {
    title: 'Morning review',
    // The same card from 12:00 on the profile's clock (reviewTitle, board/time.ts): "Morning" at
    // seven in the evening reads as a mistake (S29 decision D).
    titleLater: 'Earlier blocks',
    lead: (count: number) =>
      count === 1
        ? '1 block went by without a mark. What happened with it?'
        : `${String(count)} blocks went by without a mark. What happened with them?`,
    // After the last block was handled, until the screen is left: the heading keeps the focus.
    allDone: 'That’s every past block sorted.',
    // "Yesterday, 14:00–15:00".
    when: (day: string) => `${day}, `,
    // After the time range, on the same line: ". Probability" or ". Probability. Part 1 of 2".
    details: (exam: string, part: string | null) => `. ${isolate(exam)}${part === null ? '' : `. ${part}`}`,
    complete: 'Done',
    moveToday: 'Move to today',
    moving: 'Moving…',
    skip: 'Skip',
    // Every row has the same three buttons, so the accessible name says which block (and which part).
    completeLabel: (name: string) => `Done: ${isolate(name)}`,
    moveTodayLabel: (name: string) => `Move to today: ${isolate(name)}`,
    skipLabel: (name: string) => `Skip: ${isolate(name)}`,
    moved: (day: string, time: string) => `I moved it to ${inSentence(day)} at ${time}.`,
    movedSomewhere: 'I moved the task.',
    moveUndone: 'Move undone',
    // The action of the no_time_today toast: POST reschedule {today_only: false}.
    moveNext: 'Next free spot',
    skipped: (title: string) => `Skipped ${isolate(title)}`,
    skipUndone: 'Skip undone',
  },
  // S18: moving a block within its day: drag, keyboard and the "move" dialog.
  move: {
    // The action on a block (its menu), next to "Defer" and "Lock".
    move: 'Move',
    moveLabel: (name: string) => `Move: ${isolate(name)}`,
    moved: (time: string) => `I moved it to ${time} and locked it.`,
    undone: 'Move undone',
    // MoveDialog: the times on the 15-minute grid the block can move to (GET /blocks/{id}/slots).
    dialogTitle: (name: string) => `Move ${isolate(name)}`,
    dialogLead: 'Pick a free time on the same day. I’ll lock the block at its new time.',
    // Before the block's current time range.
    current: 'Current time: ',
    slotsLabel: 'Free times',
    loading: 'Looking for free times…',
    loadFailed: 'I couldn’t load the free times.',
    empty: 'There’s no other free time that day.',
    confirm: 'Move',
    cancelled: 'Move cancelled. The block stays where it was.',
    // The live region after a release on a time the block cannot take (the toast says why).
    refused: 'The block went back to its place.',
  },
  // S15: the exams list and the exam screen (Task 6); analysis and materials (Task 7).
  exam: {
    // The h1 of the exam screen until the exam itself is known (loading, failed, not found).
    title: 'Exam',
    // The exams list (/exams).
    list: {
      title: 'Exams',
      listTitle: 'Your exams',
      count: (count: number) => plural(count, 'exam', 'exams'),
      empty: 'No exams yet',
      emptyHint: 'Add your nearest exam, and I’ll build a plan for it.',
      newExam: 'New exam',
      formTitle: 'New exam',
      create: 'Add exam',
    },
    // 0 = today, 1 = tomorrow; a negative count is an exam that already took place.
    inDays: (days: number) => {
      if (days < 0) return 'already passed'
      if (days === 0) return 'today'
      if (days === 1) return 'tomorrow'
      return `in ${String(days)} days`
    },
    // S48: the note in "Until the exam" when GET /plan reports work past the student's measured pace
    // (over_pace). "About": minutes to the nearest 5 under an hour, then to the nearest half hour.
    // The plan is unchanged, and the second sentence says so. It names what it counts (all the exam's planned
    // work, not the days of the chart), so it also reads where there is no chart.
    overPace: (minutes: number) => {
      const fives = Math.max(5, Math.round(minutes / 5) * 5)
      const halves = Math.round(minutes / 30) / 2
      const length = fives < 60 ? `${String(fives)} min` : halves === 1 ? '1 hour' : `${String(halves)} hours`
      return `At your usual pace, about ${length} of what I’ve planned for this exam may not get done. I’ve kept it all on your calendar.`
    },
    notFound: 'I couldn’t find this exam',
    notFoundHint: 'It may have been deleted.',
    backToList: 'All exams',
    header: {
      editLabel: 'Edit exam details',
      // "23 November 2026, in 6 days. Difficulty: hard": the parts around the days left, which are emphasised.
      dateThen: (date: string) => `${date}, `,
      // S48: an exam that has a start time says it after the date: "16 December 2026, 09:00". The row of an
      // exam in step 1 of the onboarding uses it too.
      dateAt: (date: string, time: string) => `${date}, ${time}`,
      thenDifficulty: (difficulty: string) => `. ${difficulty}`,
      saved: 'Exam details saved',
      replanReason: 'The exam details changed, so it’s worth replanning your calendar.',
    },
    timeline: {
      title: 'Until the exam',
      listLabel: 'The days until the exam',
      // The box that scrolls the days sideways: the keyboard reaches it with Tab.
      scrollLabel: 'Days until the exam, scrollable',
      // "Tue, 17 Nov": the short weekday, then dayMonth. Used in the aria-label of a timeline column; the visible column shows the two as separate lines.
      day: (weekday: string, dayMonth: string) => `${weekday}, ${dayMonth}`,
      planned: (minutes: number) => (minutes === 0 ? 'No study planned' : `${plural(minutes, 'minute', 'minutes')} planned`),
      done: (minutes: number) => `${plural(minutes, 'minute', 'minutes')} done`,
      today: 'Today',
      restDay: 'Rest day',
      examDay: 'Exam day',
      legendPlanned: 'Planned',
      legendDone: 'Done',
      legendRest: 'Rest',
      legendExam: 'Exam',
      farNote: 'The exam is far off: the timeline shows the next 62 days.',
      noDays: 'The exam has passed, so there are no days to show.',
    },
    topics: {
      title: 'Topics and tasks',
      empty: 'No tasks for this exam yet',
      emptyHint: 'You can add a task, or let me build a plan from your materials.',
      noTopic: 'No topic',
      weight: (weight: number) => `Importance ${String(weight)} of 5`,
      weightLabel: 'Topic importance',
      evidence: 'What is this based on?',
      editNamed: (name: string) => `Edit: ${isolate(name)}`,
      name: 'Topic name',
      nameRequired: 'Give the topic a name.',
      saved: 'Topic saved',
      gapsTitle: 'Topics with no material',
      },
    tasks: {
      kinds: {
        learn: 'Learning',
        practice: 'Practice',
        review: 'Review',
        simulation: 'Simulation',
        simulation_review: 'Simulation review',
        custom: 'Task',
        // S47: the plan's own rounds. Not in the form: the API takes only the six kinds above from the user.
        recall: 'Recall',
        final_review: 'Final review',
      },
      // The badge of a skipped task. A done task is the filled check and the struck-through title.
      skipped: 'Skipped',
      minutes: (minutes: number) => `${String(minutes)} min`,
      focus: (focus: number) => `Focus ${String(focus)}/10`,
      next: (when: string) => `On the calendar: ${when}`,
      notOnBoard: 'Not on the calendar yet',
      // The subtitle of a row: "Learning, 60 min. Focus 3/10".
      details: (kind: string, minutes: string, focus: string) => `${kind}, ${minutes}. ${focus}`,
      reason: 'Why this task?',
      hideReason: 'Hide the reason',
      skip: 'Skip',
      backToTodo: 'Undo skip',
      edit: 'Edit',
      delete: 'Delete',
      // The two controls of a row name the task, so a screen reader user knows which row they act
      // on: the check button (pressed = done) and the menu with the rest of the actions.
      markDoneNamed: (title: string) => `Done: ${isolate(title)}`,
      actionsNamed: (title: string) => `Actions: ${isolate(title)}`,
      formLabel: (title: string) => `Edit the task ${isolate(title)}`,
      title: 'Task name',
      titleRequired: 'Give the task a name.',
      minutesLabel: 'Length in minutes',
      minutesRange: 'Between 5 and 600 minutes.',
      kind: 'Type',
      focusLabel: 'Focus needed (1–10)',
      focusRange: 'Between 1 and 10.',
      topic: 'Topic',
      saved: 'Saved',
      placed: 'Saved. I placed the task on your calendar again.',
      notPlaced: (reason: string) => `Saved, but the task didn’t fit on your calendar: ${reason}`,
      notPlacedNoReason: 'Saved, but the task didn’t fit on your calendar.',
      deleted: 'Task deleted',
      restored: 'Task restored',
      undone: 'Change undone',
      add: 'Add task',
      addTitle: 'New task',
      added: 'Task added',
      addedPlaced: 'Task added and placed on your calendar',
    },
    // The analysis part of the exam screen (Task 7): build the plan, reanalyze, the draft's preview.
    analysis: {
      title: 'Materials analysis',
      buildTitle: 'A plan for this exam',
      buildIntro: 'This exam has no tasks from your materials yet. I’ll build them from the files you uploaded and place them on your calendar.',
      build: 'Build a plan for this exam',
      reanalyze: 'Analyse again',
      reanalyzeIntro:
        'I’ll build new tasks from your materials in place of the ones you haven’t started. Whatever you finished, started or added yourself stays. You’ll see what changes before you confirm. Up to 3 analyses a day.',
      starting: 'Getting started…',
      // The summary at the end of the section's heading row, while something in it needs attention.
      summaryRunning: 'Running now',
      summaryFailed: 'Didn’t work',
      summaryDraft: 'Waiting for you',
      failedTitle: 'The analysis didn’t work',
      built: 'Your plan for this exam is ready, and I placed its tasks on your calendar.',
      draftWaiting: 'A new analysis is waiting for you',
      draftHint: 'You can see what changes before you confirm.',
      showDraft: 'Show the change',
      draftGone: 'This analysis is no longer current: it was confirmed, replaced by a newer one or cancelled.',
      replanReason: 'This exam already has tasks. I can place them on your calendar again.',
      replan: 'Replan your calendar',
      // The preview dialog.
      previewTitle: 'The new analysis',
      previewLoading: 'Working out what would change…',
      replaced: (count: number) => (count === 1 ? '1 task will be replaced' : `${String(count)} tasks will be replaced`),
      kept: (count: number) =>
        count === 0 ? 'No current task stays' : count === 1 ? '1 task stays as it is' : `${String(count)} tasks stay as they are`,
      added: (count: number) => plural(count, 'new task', 'new tasks'),
      addedListLabel: 'New tasks',
      replacedListLabel: 'Tasks that will be replaced',
      taskMeta: (kind: string, minutes: string) => `${kind}, ${minutes}`,
      boardTitle: 'On the calendar',
      noBoardChange: 'The blocks on your calendar don’t change.',
      applied: 'The new analysis is in your plan.',
      undone: 'I went back to your previous plan.',
    },
    // The materials part of the exam screen (Task 7): the S13 list and upload, and the kind of each file.
    materials: {
      title: 'Materials',
      kindLabel: (name: string) => `File type: ${isolate(name)}`,
      kindSaved: 'File type saved',
      // S28: the summary of the collapsed section.
      count: (count: number) => (count === 0 ? 'No files' : plural(count, 'file', 'files')),
      reanalyzeHint: 'Your materials changed. If you analyse again, I’ll use them to build the tasks.',
    },
  },
  // S15: settings, export, account deletion and the goodbye page (Task 8).
  settings: {
    title: 'Settings',
    // A length of time: the start delay, the me time, and a daily study time that is not a whole hour.
    duration: (minutes: number) => {
      const named: Record<number, string> = { 60: '1 hour', 90: '1.5 hours', 120: '2 hours' }
      return named[minutes] ?? plural(minutes, 'minute', 'minutes')
    },
    preferences: {
      title: 'Study preferences',
      intro: 'I schedule your study by what you set here. After you save, I’ll offer to update your plan.',
      hoursQuestion: 'How many hours a day feels realistic for you?',
      windowsQuestion: 'When do you like to study?',
      windowsHint: 'You can pick more than one.',
      windowsRequired: 'Pick at least one time of day.',
      wakeTime: 'Wake-up time',
      sleepTime: 'Bedtime',
      sameTimes: 'Your bedtime needs to be different from your wake-up time.',
      afterMidnight: 'Your bedtime is earlier than your wake-up time, so it counts as after midnight.',
      nightShiftRest: 'When there are rest days before an exam, the last study day ends at your bedtime.',
      delayQuestion: 'How soon after waking up can you start studying?',
      delayNow: 'Right away',
      hobbyLabel: 'Me time every day',
      hobbyHint: 'A fixed time each day when I won’t schedule any study.',
      hobbyStart: 'When it starts',
      hobbyMinutes: 'How long',
      restQuestion: 'How many rest days before an exam?',
      restDays: (days: number) => (days === 0 ? 'None' : dayCount(days)),
      save: 'Save',
      saved: 'Saved',
      replanReason: 'Your preferences changed. Should I update your plan to match?',
      invalidField: 'This value isn’t valid.',
    },
    // S48: the last row of Study preferences, a sentence with no control. I measure how much of the planned
    // time gets marked done (GET /me pace, 50 to 100 in steps of 5; null until there are enough study
    // days). The pace never changes the plan, so no text here may say that it does.
    pace: {
      title: 'How much you finish',
      // The server holds the number between 50 and 100, so the two ends are words: 50 can stand for less.
      summary: (percent: number) => (percent >= 100 ? 'All of it' : percent <= 50 ? 'Up to half' : `About ${String(percent)}%`),
      summaryNone: 'Too early to say',
      measured: (percent: number) => {
        const share = percent >= 100 ? 'all' : percent <= 50 ? 'up to half' : `about ${String(percent)}%`
        return `You usually finish ${share} of what I plan, going by the blocks you mark done.`
      },
      fullHours: 'I still plan your full hours. When that’s more than your usual pace covers for an exam, I’ll say so on its page.',
      fullHoursCovered: 'I plan your full hours, and your usual pace covers them.',
      mostDone: (window: 'morning' | 'afternoon' | 'evening' | 'night') =>
        `You get the most done ${window === 'night' ? 'at night' : `in the ${window}`}.`,
      none: 'Once I’ve seen a few recent study days, I’ll tell you here how much of my plan you usually finish. I go by the blocks you mark done, and I plan your full hours either way.',
    },
    export: {
      title: 'Export your data',
      description:
        'A JSON file with your profile, exams, tasks, calendar, topics, the details of your materials (not the files themselves), the analyses and the AI usage log.',
      button: 'Download the file',
    },
    danger: {
      link: 'Delete my account',
    },
    deleteAccount: {
      title: 'Delete your account',
      intro: 'I delete everything the moment you confirm. There’s no way to undo it and no grace period.',
      whatTitle: 'What I’ll delete',
      what: [
        'Your profile and preferences',
        'Your exams, tasks and plan',
        'Your topics and analyses',
        'The files you uploaded',
        'The usage log',
        'Your sign-in account',
      ],
      exportFirst: 'Want to keep a copy? I can give you your data first.',
      exportLink: 'Export your data',
      confirmWord: 'delete',
      confirmLabel: 'To confirm, type the word “delete”',
      submit: 'Delete my account for good',
      back: 'Back to settings',
    },
    goodbye: {
      title: 'Your account is deleted',
      body: 'I’ve deleted all your data.',
      login: 'Back to sign-in',
    },
  },
  // S16: push reminders (web/src/notifications).
  notifications: {
    title: 'Reminders',
    intro: 'I’ll remind you before each study block, even when the app is closed.',
    deviceTitle: 'Reminders on this device',
    notConfigured: 'Reminders aren’t available on this site yet.',
    unsupported: 'This browser doesn’t support reminders. Try a recent version of Chrome, Edge, Firefox or Safari.',
    iosTitle: 'On iPhone and iPad, reminders work only when you open the app from your Home Screen.',
    iosSteps: [
      'In Safari, tap the Share button (a square with an arrow pointing up).',
      'Choose “Add to Home Screen”, then tap “Add”.',
      `Open the app from the ${PRODUCT_NAME} icon on your Home Screen.`,
      'Come back to this screen and turn reminders on.',
    ],
    blockedTitle: 'Notifications are blocked in this browser.',
    blockedBrowser: 'In the browser: click the lock or settings icon next to the address, allow “Notifications”, and reload the page.',
    blockedApp: `In the app installed on your phone: open your phone’s Settings, then ${PRODUCT_NAME}, then “Notifications”.`,
    checking: 'Checking your reminders…',
    off: 'Reminders are off on this device.',
    on: 'Reminders are on for this device.',
    enable: 'Turn on reminders',
    disable: 'Turn off',
    enabled: 'Reminders are on for this device.',
    disabled: 'Reminders are off on this device.',
    notAllowed: 'You didn’t allow notifications, so reminders stay off.',
    enableFailed: 'I couldn’t turn reminders on. Please try again.',
    disableFailed: 'I couldn’t turn reminders off. Please try again.',
    leadLabel: 'When to remind you',
    leadHint: 'Applies to every device where reminders are on.',
    // S58 S3: in place of leadHint where this device gets no reminders (the lead time is kept on the server).
    leadHintOtherDevices: 'This applies on your other devices where reminders are on.',
    // S58: the summary of the folded Reminders section in the settings.
    summaryOn: 'On',
    summaryOff: 'Off',
    summaryUnavailable: 'Not on this device',
    lead0: 'When the block starts',
    lead5: '5 minutes before',
    lead10: '10 minutes before',
    lead15: '15 minutes before',
    leadSaved: 'Reminder time saved',
    installTitle: 'Want a reminder before each block?',
    installText: 'On iPhone, reminders work only after you add the app to your Home Screen.',
    installHow: 'Show me how',
    installDismiss: 'Got it',
  },
  // S16: the service worker's texts live in enPwa.ts, so sw.js does not bundle this file.
  pwa: enPwa,
  // S38: without a network, the read-only state; texts in enOffline.ts.
  offline: enOffline,
  // S19: the progress board (web/src/progress).
  progress: {
    title: 'Progress',
    // Numbers are formatted by the caller (progress/format.ts), so 10000 reads "10,000".
    level: {
      title: 'Level',
      level: (level: number) => `Level ${String(level)}`,
      totalXp: (xp: string) => `${xp} XP in total`,
      barValue: (done: string, total: string) => `${done} of ${total} XP`,
      max: 'This is the highest level.',
      blocksDone: (count: number) =>
        count === 0 ? 'No blocks done yet' : count === 1 ? '1 block done' : `${String(count)} blocks done`,
    },
    streak: {
      title: 'Study streak',
      current: 'Current streak',
      longest: 'Longest streak',
      days: dayCount,
      start: 'Today is a good day to start.',
      studiedToday: 'You studied today.',
      keepGoing: 'One block today keeps your streak going.',
    },
    days: {
      summary: (studied: number, total: number) =>
        studied === 0
          ? `No study days in the last ${String(total)} days yet.`
          : `${plural(studied, 'study day', 'study days')} in the last ${String(total)} days.`,
      // Sunday first, as Date.getUTCDay() counts.
      weekdayLetters: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
    },
    badges: {
      title: 'Badges',
      summary: (earned: number, total: number) => `${String(earned)} of ${String(total)} earned`,
      earnedOn: (date: string) => `Earned on ${date}`,
      // An earned badge whose date is missing.
      earned: 'Earned',
      notEarned: 'Not earned yet',
      towards: (current: string, threshold: string) => `${current} of ${threshold}`,
      earnedTitle: 'Earned',
      nextTitle: 'Next up',
      seeAll: (total: number) => `See all ${String(total)} badges`,
      none: 'No badges yet. I’ll set a stone in your garden for each one you earn.',
      progressTo: (name: string) => `Progress to ${name}`,
      groups: {
        first: 'Getting started',
        blocks: 'Blocks done',
        streak: 'Study streak',
        level: 'Levels',
        xp: 'XP',
      },
      // By badge key (api/app/domain/gamification): a name and a short line on what earns it.
      items: {
        first_task: { name: 'First step', description: 'Your first block done' },
        task_master_10: { name: '10 blocks', description: '10 study blocks done' },
        task_master_20: { name: '20 blocks', description: '20 study blocks done' },
        task_master_50: { name: '50 blocks', description: '50 study blocks done' },
        task_master_100: { name: '100 blocks', description: '100 study blocks done' },
        iron_will_7: { name: 'A week straight', description: 'A 7-day study streak' },
        iron_will_10: { name: '10 days straight', description: 'A 10-day study streak' },
        iron_will_14: { name: 'Two weeks straight', description: 'A 14-day study streak' },
        iron_will_30: { name: '30 days straight', description: 'A 30-day study streak' },
        iron_will_100: { name: '100 days straight', description: 'A 100-day study streak' },
        knowledge_seeker_5: { name: 'Level 5', description: 'Level 5 reached' },
        knowledge_seeker_10: { name: 'Level 10', description: 'Level 10 reached' },
        knowledge_seeker_20: { name: 'Level 20', description: 'Level 20 reached' },
        knowledge_seeker_25: { name: 'Level 25', description: 'Level 25 reached' },
        knowledge_seeker_50: { name: 'Level 50', description: 'The highest level reached' },
        xp_1000: { name: '1,000 XP', description: '1,000 XP in total' },
        xp_5000: { name: '5,000 XP', description: '5,000 XP in total' },
        xp_10000: { name: '10,000 XP', description: '10,000 XP in total' },
      },
      // A key the web does not know yet (a newer API): shown by its threshold.
      unknown: { name: 'Badge' },
    },
  },
  // S31: Archi, the cut-paper character. The accessible name of each mood's illustration: a
  // description of the picture, so here (and only here) the name is the subject.
  archie: {
    alt: {
      intentions: 'Archi watering a pot with books sprouting from it',
      eureka: 'Archi meditating, with a golden stone',
      wisdom: 'Archi writing calligraphy on a scroll',
      flow: 'Archi raking spirals in the sand of a zen garden',
      rest: 'Archi at a tea ceremony',
      joy: 'Archi smiling, with a golden stone in hand',
    },
  },
} as const
