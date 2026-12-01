// What Archi says from his place at the bottom of every screen (S40): the anchor and his sheet.
// Part of en as en.companion (en.ts). Every sentence about a screen says only what that screen does.
export const enCompanion = {
  // The accessible name of the anchor. The one place the name is said: as an object, never a subject.
  anchor: 'Ask Archi',
  home: {
    title: 'How can I help?',
    screen: 'What’s on this screen',
    screenHint: 'I’ll walk you through it.',
    tip: 'A study tip',
    tipHint: 'One small thing to try today.',
    freeTimeHint: 'I’ll see what I can bring forward to now.',
    freeTimeOffline: 'I can do this once you’re back online.',
    // The locked row of the free tier (S56): Pro is coming, and there is nothing to press yet.
    pro: { title: 'Talk with me', description: 'Coming with Pro. Soon you’ll be able to ask me anything here.' },
  },
  // What he brings up first. The sentences themselves are en.review.lead, en.calendar.side.banner.report
  // and en.garden.celebrate.dayTitle; the names of the first two cards are en.review.title (titleLater
  // from noon) and en.board.report.title.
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
  // The entry to the conversation of the Pro tier. The conversation itself is S20: until then this
  // is a marked placeholder that no one on the free tier reaches.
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
    // What both calendars say read only (S38): no gesture that cannot be made without a network.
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
        // The days ahead, not every day that is left: the timeline shows at most 62 (exam/timelineDays.ts).
        'Until the exam shows the days ahead, one by one: what’s planned and what’s done.',
        // "build": the section is there, empty, before anything was built for a new exam.
        'Topics and tasks is what I build from your materials. You can edit a task or add your own.',
        'Materials holds your files. When they change, I can analyse them again.',
      ],
    },
    progress: {
      title: 'This is your progress',
      points: [
        // As en.garden.story.tree says it: a leaf for every 100 XP of a level, nine at most (garden/model.ts).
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
} as const
