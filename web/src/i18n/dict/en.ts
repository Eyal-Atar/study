// The dictionary of WhatsNext, in English. he.ts holds the same keys in Hebrew; a test checks it.
// The voice follows docs/design/design-language.md, section 8. Variable names and keys are English.
// languageName is the language named in itself, so the switch shows it without leaving its language.
export const en = {
  languageName: 'English',
  common: {
    back: 'Back',
    add: 'Add something',
  },
  // The gallery of the kit (/dev/gallery, W03): the page of every new component, and the gate of the
  // scope. The samples are the words of the canvas, so the components are seen with real text.
  gallery: {
    title: 'Components',
    language: 'Language',
    sections: {
      surfaces: 'Surfaces',
      primary: 'Primary button',
      secondary: 'Secondary button',
      text: 'Text button',
      iconButton: 'Round button',
      nextCard: 'The next card',
      listRow: 'List row',
      segmented: 'View switch',
      notification: 'Notification',
      chip: 'Chip',
      icons: 'Icons',
      dates: 'Dates and times',
      type: 'Type',
    },
    sample: {
      primaryText: 'Main text',
      mutedText: 'Secondary text',
      start: 'Start',
      google: 'Continue with Google',
      done: 'Done',
      addPastExams: 'Add past exams',
      addShort: 'Add',
      notNow: 'Not now',
      calendar: 'Calendar',
      typeInstead: 'I’d rather type',
      next: 'Next',
      missed: 'Missed one',
      // The label of the canvas's practice exam card. Long on purpose: on blue it wraps at 148px, short of the lime circle.
      practiceExam: 'Next · Practice exam',
      duration: '45 min',
      cardTitle: 'Practice shortest paths.',
      cardWhat: 'Questions 3 to 5',
      cardWhy: 'Exam in 51 days. This topic comes back every year.',
      pastExams: '14 past exams',
      noneYet: 'None yet. I’ll plan a full exam block anyway.',
      view: 'View',
      day: 'Day',
      list: 'List',
      screenshot: 'Your screenshot',
      notificationTitle: 'Time for shortest paths.',
      notificationBody: '45 min. I kept it small.',
      notificationTime: '16:00',
    },
  },
} as const
