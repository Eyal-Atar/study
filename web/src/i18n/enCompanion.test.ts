// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { en } from './en'
import { enCompanion } from './enCompanion'

// The texts of Archi's anchor and of his sheet (S40): the exact wording, and the rules of his voice
// on every one of them. Each sentence about a screen was read against that screen's code; the three
// that differ from the plan's first wording say why, next to them.

const EXPECTED = {
  anchor: 'Ask Archi',
  home: {
    title: 'How can I help?',
    screen: 'What’s on this screen',
    screenHint: 'I’ll walk you through it.',
    tip: 'A study tip',
    tipHint: 'One small thing to try today.',
    freeTimeHint: 'I’ll see what I can bring forward to now.',
    freeTimeOffline: 'I can do this once you’re back online.',
    pro: { title: 'Talk with me', description: 'Coming with Pro. Soon you’ll be able to ask me anything here.' },
  },
  lead: {
    onCalendar: 'I’ll open it on your calendar.',
    day: 'Today’s summary',
    dayHint: 'What you got done today.',
  },
  tip: {
    title: 'Here’s something to try',
    another: 'Another tip',
  },
  tips: [
    'Starting is the hard part. Open one of today’s blocks and choose Just 5 minutes. If you stay, I’ll keep the timer going.',
    'A long block that keeps slipping is probably too big. After you defer the same task three times in a row, I’ll offer to split it into smaller bites.',
    'After 90 minutes in a row, take five minutes away from the screen.',
    'Mark your busy time before the week starts, and I’ll plan around it.',
    'Found a gap in your day? Tell me you have free time, and I’ll bring your next block forward.',
    'Sit a simulation the way you’ll sit the exam: in one go, with a clock and only what you’re allowed to bring.',
    'Go over a simulation soon after you sit it. That’s what the simulation review is for.',
    'One block a day keeps your streak going. Small days count too.',
    'Each morning, tell me what happened with yesterday’s blocks, and I’ll find a new spot for what you move to today.',
  ],
  coach: {
    title: 'What would you like to ask me?',
    body: 'This is where we’ll talk. It isn’t ready yet.',
    more: 'Other things I can do',
  },
  screens: {
    calendarPhone: {
      title: 'This is your calendar',
      points: [
        'Each block is one stretch of study. Tap a block to mark it done, defer it, move it or skip it.',
        'The strip at the top is your week. Tap a day to open it.',
        'Swipe a block to the left to defer or skip it.',
        'The hatched areas are your busy time. Tap an empty spot to mark more.',
      ],
    },
    calendarDesktop: {
      title: 'This is your calendar',
      points: [
        'Each block is one stretch of study. Click a block to mark it done, defer it, move it or skip it.',
        'Drag a block up or down to move it within its day. I’ll lock it at its new time.',
        'The hatched areas are your busy time. Click or drag on an empty spot to mark more.',
        'The side panel has your next block, today’s progress and your exams.',
      ],
    },
    calendarOffline: {
      title: 'This is your calendar',
      points: [
        'You’re offline, so I can only show what’s already on this device.',
        'You can look through your blocks and your week.',
        'Marking, moving and deferring will work again once you’re back online.',
      ],
    },
    exams: {
      title: 'These are your exams',
      points: [
        'Each row is one exam, with its date and how much of its plan is done.',
        'Open an exam to see its topics, its tasks and its materials.',
        'Add your next exam with New exam, and I’ll build a plan for it.',
      ],
    },
    exam: {
      title: 'This is one exam, from today to exam day',
      points: [
        // Not "every day that's left": an exam 62 days away or more shows only the next 62 (timelineDays.ts).
        'Until the exam shows the days ahead, one by one: what’s planned and what’s done.',
        // "build", not "built": a new exam has this section before anything was built for it.
        'Topics and tasks is what I build from your materials. You can edit a task or add your own.',
        'Materials holds your files. When they change, I can analyse them again.',
      ],
    },
    progress: {
      title: 'This is your progress',
      points: [
        // A leaf for every 100 XP of the level, nine at most, and they start over at the next level (garden/model.ts).
        'The garden grows as you study. Every 100 XP of a level adds a leaf, up to nine, and the plant at the centre changes as your level rises.',
        'Tap anything in the garden, and I’ll tell you what it stands for.',
        'Your streak counts the days in a row on which you studied.',
        'Each badge is a stone. One you haven’t earned yet shows how far along you are.',
      ],
    },
    settings: {
      title: 'These are your settings',
      points: [
        'Study preferences is how many hours a day I plan, and when. After you save, I’ll offer to update your plan.',
        'Busy time is your work, classes and other fixed hours. I schedule around them.',
        'Reminders lets me remind you before each block. You turn them on for each device.',
        'Appearance switches between Day and Dusk, or lets me follow your device’s dark mode.',
      ],
    },
  },
}

// calendarOffline is not a screen of its own: it is what the two calendars say read only (S29).
const SCREENS = ['calendarPhone', 'calendarDesktop', 'calendarOffline', 'exams', 'exam', 'progress', 'settings'] as const

// Every text of the file with its path: "home.title", "tips[3]", "screens.exam.points[0]".
function texts(value: unknown, path = ''): [string, string][] {
  if (typeof value === 'string') return [[path, value]]
  if (Array.isArray(value)) return (value as unknown[]).flatMap((item, i) => texts(item, `${path}[${String(i)}]`))
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, item]) => texts(item, path === '' ? key : `${path}.${key}`))
  }
  throw new Error(`Not a text: ${path}`)
}

const ALL = texts(enCompanion)

// What Archi says in full: a sentence, so it ends with a full stop or a question mark.
const isSentence = (key: string) =>
  key.startsWith('tips[') ||
  key.includes('.points[') ||
  key.endsWith('Hint') ||
  key === 'coach.body' ||
  key === 'home.freeTimeOffline' ||
  key === 'home.pro.description' ||
  key === 'lead.onCalendar'
const SENTENCES = ALL.filter(([key]) => isSentence(key))

// Buttons, labels and titles: no full stop.
const LABEL_KEYS = [
  'anchor',
  'home.screen',
  'home.tip',
  'home.pro.title',
  'lead.day',
  'tip.title',
  'tip.another',
  'coach.more',
  ...SCREENS.map((screen) => `screens.${screen}.title`),
]
const LABELS = ALL.filter(([key]) => LABEL_KEYS.includes(key))

// A title that is a question of Archi's keeps its mark.
const QUESTION_KEYS = ['home.title', 'coach.title']
const QUESTIONS = ALL.filter(([key]) => QUESTION_KEYS.includes(key))

describe('enCompanion: the exact texts', () => {
  it('says every text as it was agreed', () => {
    expect(enCompanion).toEqual(EXPECTED)
  })

  it('has nine tips, each one once', () => {
    expect(enCompanion.tips).toHaveLength(9)
    expect(new Set(enCompanion.tips).size).toBe(9)
  })

  it('explains exactly the six screens, and the calendar without a network', () => {
    expect(Object.keys(enCompanion.screens).sort()).toEqual([...SCREENS].sort())
  })

  it.each(SCREENS)('%s has three or four points', (screen) => {
    const count = enCompanion.screens[screen].points.length
    expect(count).toBeGreaterThanOrEqual(3)
    expect(count).toBeLessThanOrEqual(4)
  })
})

describe('enCompanion: Archi’s voice', () => {
  it('every text is a sentence, a label or a question, and only one of them', () => {
    const grouped = [...SENTENCES, ...LABELS, ...QUESTIONS].map(([key]) => key)
    expect(LABELS).toHaveLength(LABEL_KEYS.length)
    expect(QUESTIONS).toHaveLength(QUESTION_KEYS.length)
    expect([...grouped].sort()).toEqual(ALL.map(([key]) => key).sort())
    expect(new Set(grouped).size).toBe(grouped.length)
  })

  it.each(SENTENCES)('%s ends with a full stop or a question mark', (_key, text) => {
    expect(text).toMatch(/[.?]$/)
  })

  it.each(LABELS)('%s is a button, a label or a title without a full stop', (_key, text) => {
    expect(text).not.toMatch(/[.?]$/)
  })

  it.each(QUESTIONS)('%s is a question', (_key, text) => {
    expect(text).toMatch(/\?$/)
  })

  it.each(ALL)('%s has no "!", no straight apostrophe, no middle dot and no Hebrew letter', (_key, text) => {
    expect(text).not.toContain('!')
    expect(text).not.toContain("'")
    expect(text).not.toContain('·')
    expect(text).not.toMatch(/[֐-׿יִ-ﭏ]/)
  })

  it('says the name once, in the accessible name of the anchor, and never as a subject', () => {
    expect(enCompanion.anchor).toBe('Ask Archi')
    expect(ALL.filter(([, text]) => /archi/i.test(text)).map(([key]) => key)).toEqual(['anchor'])
  })

  it('never speaks as a company or about itself from outside', () => {
    expect(ALL.filter(([, text]) => /\b(the app|the system|our)\b/i.test(text))).toEqual([])
    // "we" only where it is Archi and the student together: the conversation to come.
    expect(ALL.filter(([, text]) => /\bwe\b|\bwe’/i.test(text)).map(([key]) => key)).toEqual(['coach.body'])
  })
})

describe('enCompanion: part of en', () => {
  it('is en.companion', () => {
    expect(en.companion.anchor).toBe('Ask Archi')
    expect(en.companion).toBe(enCompanion)
  })
})
