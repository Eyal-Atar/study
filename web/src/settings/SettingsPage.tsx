import { useCallback, useEffect, useId, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useMe, type Me } from '../api/me'
import { DELETE_ACCOUNT_PATH } from '../app/routes'
import { en } from '../i18n/en'
import { NotificationSettings, type DeviceReminderStatus } from '../notifications/NotificationSettings'
import { REMINDERS_SECTION_ID } from '../notifications/paths'
import { Card } from '../ui/Card'
import { CollapsibleSection } from '../ui/CollapsibleSection'
import { ChevronRight, Download, Trash2 } from '../ui/icons'
import { PageHeader } from '../ui/PageHeader'
import { cx, FOCUS_RING, ICON_STROKE } from '../ui/styles'
import { AppearanceSection } from './AppearanceSection'
import { CommitmentsSection } from './CommitmentsSection'
import { ExportSection } from './ExportSection'
import { PreferencesForm } from './PreferencesForm'

const t = en.settings

// The id DeleteAccountPage links to ("export first"): a link with it opens the export row.
export const EXPORT_SECTION_ID = 'export'

// The preference values PreferencesForm edits: a change in any of them remounts it.
function preferencesKey(me: Me): string {
  return JSON.stringify([
    me.daily_study_minutes,
    me.study_windows,
    me.wake_time,
    me.sleep_time,
    me.study_start_delay_minutes,
    me.hobby_start,
    me.hobby_minutes,
    me.rest_days_before_exam,
  ])
}

// /settings (spec 7.9, S34 decision 15): the study preferences with their Save, then Busy time,
// Reminders (S16), Appearance (S43), and the account card with the export and the deletion.
// S58: every section after the preferences folds, with a summary in its heading row; Busy time is
// open at first (it holds "Add"), Reminders and Appearance are closed. What is open lives in the page
// only. The page has no loading or error of its own for GET /me: OnboardingGate waits for it and
// shows both, so the profile is always here (the sections that load something show it inside).
export function SettingsPage() {
  const me = useMe()
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t.title} />

      {/* The gate holds the loading and the failure; without data there is nothing to edit. A
          profile changed elsewhere remounts the form with its values (unsaved edits drop). */}
      {me.data === undefined ? null : <PreferencesForm key={preferencesKey(me.data)} me={me.data} />}

      {/* Busy time after the preferences and their Save, since it saves at once. */}
      <CommitmentsSection />

      <RemindersSection />

      {/* S43: the theme on this device, like Reminders; it applies at once, so after the Save. */}
      <AppearanceSection />

      <AccountCard />
    </div>
  )
}

// A link that names a section of this page (`#reminders`, `#export`): the section opens, comes into
// view and its first button (the heading trigger, the export row) takes the focus, so the student
// lands on it and not on the body (InstallHint, which held the focus, is gone here). On mount and on
// a hash change of the mounted page.
function useHashSection(id: string, open: () => void): void {
  const { hash } = useLocation()
  const named = hash === `#${id}`
  useEffect(() => {
    if (!named) return
    open()
    const target = document.getElementById(id)
    if (target === null) return
    // jsdom has no scrollIntoView.
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' })
    target.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  }, [named, id, open])
}

// What the folded Reminders section says about this device.
function remindersSummary(status: DeviceReminderStatus | null): string | undefined {
  if (status === 'unavailable') return en.notifications.summaryUnavailable
  if (status === 'on') return en.notifications.summaryOn
  if (status === 'off' || status === 'blocked') return en.notifications.summaryOff
  return undefined
}

// S16: reminders on this device and the lead time, in one section. Closed at first, unless the link
// came for it (InstallHint's "Show me how").
function RemindersSection() {
  const [expanded, setExpanded] = useState(false)
  const openSection = useCallback(() => {
    setExpanded(true)
  }, [])
  useHashSection(REMINDERS_SECTION_ID, openSection)
  const [status, setStatus] = useState<DeviceReminderStatus | null>(null)
  const onStatus = useCallback((next: DeviceReminderStatus) => {
    setStatus(next)
  }, [])
  return (
    <CollapsibleSection
      variant="card"
      id={REMINDERS_SECTION_ID}
      title={en.notifications.title}
      summary={remindersSummary(status)}
      isExpanded={expanded}
      onExpandedChange={setExpanded}
    >
      <p className="mb-4 max-w-prose text-small text-ink-muted">{en.notifications.intro}</p>
      <NotificationSettings variant="bare" onStatus={onStatus} />
    </CollapsibleSection>
  )
}

const ROW = cx(
  'flex min-h-touch w-full cursor-pointer items-center gap-3 rounded-control text-start text-body font-semibold',
  'hover:bg-surface-muted motion-safe:transition-colors motion-safe:duration-(--duration-fast)',
  FOCUS_RING,
)

// The account: two rows with a chevron, as in the prototype. "Export your data" opens the export
// under it, in place (a sheet would add a layer for one paragraph and one button); "Delete my
// account" goes to its page, which says what is deleted.
function AccountCard() {
  const [exportOpen, setExportOpen] = useState(false)
  const openExport = useCallback(() => {
    setExportOpen(true)
  }, [])
  useHashSection(EXPORT_SECTION_ID, openExport)
  const panelId = useId()
  return (
    <Card role="region" title={en.settingsScreen.prefs.accountTitle}>
      <div className="flex flex-col divide-y divide-line">
        <div id={EXPORT_SECTION_ID} className="scroll-mt-4">
          <button
            type="button"
            aria-expanded={exportOpen}
            aria-controls={panelId}
            onClick={() => {
              setExportOpen((open) => !open)
            }}
            className={cx(ROW, 'text-ink')}
          >
            <Download aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className="shrink-0 text-ink-muted" />
            <span className="min-w-0 flex-1">{t.export.title}</span>
            {/* The chevron turns down while the export is open under the row. */}
            <ChevronRight
              aria-hidden="true"
              size={16}
              strokeWidth={ICON_STROKE}
              className={cx(
                'shrink-0 text-ink-muted motion-safe:transition-transform motion-safe:duration-(--duration-fast)',
                exportOpen && 'rotate-90',
              )}
            />
          </button>
          <div id={panelId} hidden={!exportOpen} className="pb-3">
            <ExportSection />
          </div>
        </div>
        <Link to={DELETE_ACCOUNT_PATH} className={cx(ROW, 'text-danger')}>
          <Trash2 aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className="shrink-0" />
          <span className="min-w-0 flex-1">{t.danger.link}</span>
          <ChevronRight aria-hidden="true" size={16} strokeWidth={ICON_STROKE} className="shrink-0" />
        </Link>
      </div>
    </Card>
  )
}
