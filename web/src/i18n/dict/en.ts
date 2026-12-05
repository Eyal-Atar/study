// The dictionary of WhatsNext, in English. he.ts holds the same keys in Hebrew; a test checks it.
// The voice follows docs/design/design-language.md, section 8. Variable names and keys are English.
// languageName is the language named in itself, so the switch shows it without leaving its language.
import { isolate } from '../bidi'
import { INTL_LOCALE } from '../locales'

// The day names arrive ready (the caller builds them from Intl); the language joins them its own way.
const listed = new Intl.ListFormat(INTL_LOCALE.en, { type: 'conjunction' })

// The name of today inside done.weekAria, so it is lower case.
const doneToday = 'today'

export const en = {
  languageName: 'English',
  common: {
    back: 'Back',
    add: 'Add something',
    calendar: 'Calendar',
    loading: 'Loading',
    loadError: 'That didn’t load.',
    retry: 'Try again',
    offline: 'No connection. This is the last plan I saved.',
    actionError: 'That didn’t go through. Try again.',
    // Under an hour, minutes. A whole number of hours, hours. Otherwise both.
    duration: (minutes: number) => {
      if (minutes < 60) return `${String(minutes)} min`
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      return rest === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(rest)} min`
    },
  },
  // The main screen (W04): the one next thing. A label is written in plain letters; Label enlarges it.
  next: {
    label: 'Next',
    start: 'Start',
    notNow: 'Not now',
    count: (index: number, total: number) => `${String(index)} of ${String(total)} today`,
    noRoom: 'I found no other time for it.',
    // After "Not now": where the block went, later today or tomorrow, or (when that cannot be known) only that it moved.
    movedTo: (time: string) => `Moved to ${time}.`,
    movedTomorrow: (time: string) => `Moved to tomorrow, ${time}.`,
    moved: 'Moved to later.',
    part: (index: number, count: number) => `Part ${String(index)} of ${String(count)}`,
    // By the task_kind of the server.
    kind: {
      learn: 'Learn',
      practice: 'Practice',
      review: 'Review',
      simulation: 'Practice exam',
      simulation_review: 'Exam review',
      custom: 'Task',
      recall: 'Recall',
      final_review: 'Final review',
    },
    examIn: (days: number) => {
      if (days === 0) return 'Exam today.'
      if (days === 1) return 'Exam tomorrow.'
      return `Exam in ${String(days)} days.`
    },
    // By why.code of the server. The reason is put together here, with no call to the AI.
    why: {
      phase_learn: 'The material first, so there is time to practise.',
      phase_practice: 'Practice, while there is still time to fix things.',
      phase_final: 'A last pass, so it is fresh on the day.',
      recall_round: 'A short return to something already learned.',
      simulation_spread: 'A full exam, after going through the material.',
      after_simulation: 'Soon after the practice exam, while the answers are fresh.',
      catch_up: 'This one slipped earlier. I found it a new spot.',
      optional_layer: 'Extra. I had room for it here.',
    },
  },
  // A block that ended with no mark: it takes the place of the main screen.
  missed: {
    label: 'Missed one',
    title: (name: string) => `${isolate(name)} slipped.`,
    fitsToday: 'It happens. It still fits today.',
    noRoomToday: 'It happens. Do it now, or leave it for tomorrow.',
    planned: (time: string) => `Planned for ${time}`,
    plannedOn: (day: string, time: string) => `Planned for ${day}, ${time}`,
    doNow: 'Do it now',
    moveTo: (time: string) => `Move it to ${time}`,
    tomorrow: 'Tomorrow',
  },
  dayDone: {
    label: 'Today',
    title: 'That’s it for today.',
    count: (done: number) => {
      if (done === 0) return 'Nothing left for today.'
      return done === 1 ? '1 thing done today.' : `${String(done)} things done today.`
    },
  },
  // Doing the task, with the clock.
  focus: {
    now: 'Now',
    stop: 'Stop',
    done: 'Done',
    pause: 'Pause',
    resume: 'Continue',
    left: (minutes: number) => (minutes === 1 ? '1 minute left' : `${String(minutes)} minutes left`),
    // At 00:00, in place of the minutes left.
    timeUp: 'Time is up.',
  },
  // The screen after Done.
  done: {
    title: 'Done.',
    name: (name: string) => `${isolate(name)}, done.`,
    left: (count: number) => {
      if (count === 0) return 'Nothing left today.'
      return count === 1 ? 'One left today.' : `${String(count)} left today.`
    },
    weekAria: (days: string[]) => {
      if (days.length === 0) return 'This week: nothing done yet.'
      if (days.length === 1) {
        const [day = ''] = days
        return day === doneToday ? `This week: done ${doneToday}.` : `This week: done on ${day}.`
      }
      return `This week: done on ${listed.format(days)}.`
    },
    weekCount: (count: number) =>
      count === 1 ? '1 thing done this week.' : `${String(count)} things done this week.`,
    today: doneToday,
    then: 'Then',
    keepGoing: 'Keep going',
    enough: 'Enough for today',
    finish: 'That’s it for today',
  },
  calendar: {
    back: 'Back to Next',
    view: 'View',
    day: 'Day',
    list: 'List',
    today: 'Today',
    allDone: 'all done',
    now: (time: string) => `Now, ${time}`,
    busy: 'Busy',
    empty: 'Nothing planned.',
    // With no network, when this week was never opened on this device: there is nothing saved to show.
    offlineUnsaved: 'No connection, and I have no saved plan for this week.',
    state: {
      next: 'Next',
      done: 'Done',
      missed: 'Missed',
    },
  },
  // The list of the week (/calendar?view=list).
  week: {
    title: 'This week',
    today: (day: string) => `Today · ${day}`,
    rest: 'Rest. Nothing planned.',
  },
  // Without a network (W04 Task 9b): said once the Done presses kept offline were sent.
  offline: {
    // Said once to a screen reader when the network goes (the daily frame's OfflineAnnouncer).
    announce: 'No connection. You can still mark a task done, and I’ll send it when the connection is back.',
    doneSent: (n: number) =>
      n === 1 ? 'I sent the block you marked done while offline.' : `I sent the ${String(n)} blocks you marked done while offline.`,
  },
  // The time zone of the profile followed the device (TimezoneSync in the daily frame). The offer it opens is
  // the old dialog, in English, until replanning gets a screen of its own.
  timezone: {
    changed: 'I updated your time zone to match this device. It’s worth replanning your calendar so your blocks match local time.',
    showChange: 'Show the change',
  },
  // The toast region of the daily frame (DailyLayout): its name for a screen reader, and the close button
  // of each toast.
  toast: {
    region: 'Notifications',
    close: 'Close',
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
      dayMark: 'Days of the week',
      dayButton: 'Days of the calendar',
      listMark: 'Marks of the week list',
      burst: 'The mark of done',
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
