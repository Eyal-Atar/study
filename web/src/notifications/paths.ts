// Where the reminder settings live: S15's settings screen hosts NotificationSettings. In its own
// file so InstallHint (rendered by AppShell) can link here without importing routes.tsx, which
// imports AppShell: a cycle.
export const NOTIFICATIONS_PATH = '/settings'

// The anchor of the Reminders section, which is closed until asked for (S58): a link with it opens
// the section, so "Show me how" lands on the steps.
export const REMINDERS_SECTION_ID = 'reminders'
export const REMINDERS_LINK = `${NOTIFICATIONS_PATH}#${REMINDERS_SECTION_ID}`
