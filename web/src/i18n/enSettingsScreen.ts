// The texts of the settings screen of S34 (the sections as cards) and the account deletion. Added to
// as the sections arrive.
export const enSettingsScreen = {
  // The Busy time card (CommitmentsSection): the student's fixed weekly hours, a row per group.
  busy: {
    title: 'Busy time',
    add: 'Add',
    empty: 'Nothing here yet. Add your work, classes or other fixed hours, and I’ll schedule around them.',
    removed: 'Busy time removed',
    undoFailed: 'I couldn’t bring all of it back. I’ve refreshed the list, so check it and add what’s missing.',
    replanReason: 'Your busy time changed. Should I update your plan to match?',
    // S58: the summary in the folded heading row; while loading it says en.common.loading.
    summary: (count: number) => (count === 0 ? 'None yet' : count === 1 ? '1 busy time' : `${String(count)} busy times`),
    summaryError: 'I couldn’t load it',
  },
  // The rows of Study preferences (PreferencesForm) and the account card. The row title is the
  // name of what the row opens; its summary is the current value.
  prefs: {
    hours: 'Hours a day',
    when: 'When you study',
    meTime: 'Me time every day',
    rest: 'Rest days before an exam',
    day: 'Your day',
    delay: 'Time before you start studying',
    off: 'Off',
    tooManyBusy: 'You already have as many busy times as I can hold. Remove one, and I’ll save your Me time.',
    accountTitle: 'Account',
  },
  // The Appearance card (S43, AppearanceSection): Auto, Day or Dusk, kept on this device. Auto follows
  // the device's dark mode.
  appearance: {
    title: 'Appearance',
    intro: 'At night I can turn the page to warm wood and lantern light, so your eyes can rest. You choose when.',
    label: 'Theme',
    auto: 'Auto',
    day: 'Day',
    dusk: 'Dusk',
    autoNote: 'I follow your device: Dusk when it’s in dark mode, Day when it’s in light mode.',
    dayNote: 'I’ll keep Day on, even when your device is in dark mode.',
    duskNote: 'I’ll keep Dusk on, even when your device is in light mode.',
    device: 'I keep this choice on this device only.',
  },
} as const
