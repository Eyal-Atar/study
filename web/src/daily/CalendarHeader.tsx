import { useNavigate } from 'react-router'
import { useT } from '../i18n/LocaleProvider'
import { WnBackIcon } from '../ui/icons/wn'
import { IconButton, SegmentedToggle } from '../wn'
import { calendarPath, NEXT_PATH } from './paths'

export type CalendarView = 'day' | 'list'

// The top row of the calendar: back to the main screen at the start, and at the far end the choice
// between its two views. The views are one screen at one address, so the choice replaces ?view in
// place (Back leaves the calendar, it does not walk through the views). The chosen day stays in the
// address, so coming back from the list returns to it.
// With the text at 200% the two are wider than a phone together (in Hebrew): the row wraps, and the
// choice goes under the way back, 8px below it. At 100% they share one line and nothing changes.
export function CalendarHeader({ view, date }: { view: CalendarView; date?: string }) {
  const t = useT()
  const navigate = useNavigate()
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
      <IconButton icon={WnBackIcon} aria-label={t.calendar.back} to={NEXT_PATH} />
      <SegmentedToggle<CalendarView>
        aria-label={t.calendar.view}
        options={[
          { value: 'day', label: t.calendar.day },
          { value: 'list', label: t.calendar.list },
        ]}
        value={view}
        onChange={(next) => {
          void navigate(calendarPath({ ...(next === 'list' ? { view: 'list' as const } : {}), ...(date === undefined ? {} : { date }) }), { replace: true })
        }}
      />
    </div>
  )
}
