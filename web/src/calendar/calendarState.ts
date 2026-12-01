// The home of the app (S31): the one definition. routes.tsx re-exports it; this file imports nothing
// of the routes, so the onboarding's last step can use it without a cycle (S32 plan, found 6).
export const CALENDAR_PATH = '/calendar'
