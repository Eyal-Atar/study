import { useNavigate, useSearchParams } from 'react-router'
import { usePlan } from '../board/api'
import { formatDayLong } from '../i18n/format'
import { useAppLocale, useT } from '../i18n/LocaleProvider'
import { useReadOnly } from '../offline/useReadOnly'
import { SecondaryButton } from '../wn'
import { useNext } from './api'
import { CalendarHeader } from './CalendarHeader'
import { DayStrip, type StripDay } from './DayStrip'
import { DayView } from './DayView'
import { calendarPath } from './paths'
import { Screen } from './Screen'
import { StatusLine } from './StatusLine'
import { todayIn, useTimezone } from './time'
import { useMinute } from './useMinute'
import { WeekList } from './WeekList'

const DAY_MS = 86_400_000
// A calendar date 'YYYY-MM-DD' at noon UTC, so no timezone moves its day.
const noon = (date: string) => new Date(`${date}T12:00:00Z`)

// The week of a day: its Sunday (the day itself, or the last one before it) and the six days after.
function weekOf(today: string): string[] {
  const sunday = noon(today).getTime() - noon(today).getUTCDay() * DAY_MS
  return Array.from({ length: 7 }, (_, index) => new Date(sunday + index * DAY_MS).toISOString().slice(0, 10))
}

// One day of this week on its hours. The week is asked once (GET /plan, Sunday to Saturday) and kept
// on the device like the rest of the board; choosing a day only changes which part of it is drawn.
function DayCalendar({ week, today, selected, now }: { week: string[]; today: string; selected: string; now: Date }) {
  const t = useT()
  const { locale } = useAppLocale()
  const tz = useTimezone()
  const navigate = useNavigate()
  const readOnly = useReadOnly()
  const plan = usePlan(week[0], week[6], { keepPrevious: true })
  // The block the main screen shows now: drawn lime here.
  const nextId = useNext().data?.block?.id

  const days: StripDay[] = week.map((date) => {
    // A missed or skipped block was replaced by another, so it does not hold a day back.
    const live = (plan.data?.blocks ?? []).filter((block) => block.study_date === date && (block.status === 'planned' || block.status === 'done'))
    return { date, allDone: live.length > 0 && live.every((block) => block.status === 'done') }
  })

  return (
    <Screen compact>
      <CalendarHeader view="day" {...(selected === today ? {} : { date: selected })} />
      {/* wrap-anywhere: with the text at 200% one word ("Wednesday") is wider than a phone, and breaks instead of widening the page. */}
      <h1 className="px-1 font-wn-display text-wn-title-xs font-semibold tracking-wn-title wrap-anywhere">{formatDayLong(noon(selected), locale, 'UTC')}</h1>
      <DayStrip
        days={days}
        today={today}
        selected={selected}
        onSelect={(date) => {
          // In place: the days are one screen, and Back leaves the calendar. Today is the plain address.
          void navigate(calendarPath(date === today ? {} : { date }), { replace: true })
        }}
      />
      {readOnly ? (
        // With no network the saved week is shown. A week that was never opened on this device has
        // nothing saved: the line says that, and nothing under it waits for an answer.
        <StatusLine offline>{plan.data === undefined ? t.calendar.offlineUnsaved : t.common.offline}</StatusLine>
      ) : null}
      {plan.data !== undefined ? (
        <DayView date={selected} blocks={plan.data.blocks} busy={plan.data.busy} nextId={nextId} tz={tz} now={selected === today ? now : null} />
      ) : plan.isError ? (
        // An alert: the failure is read out when it appears, as on every other screen of the app.
        <div role="alert" className="flex flex-col gap-5 px-1 pt-1">
          <p className="text-wn-lead font-medium">{t.common.loadError}</p>
          <SecondaryButton
            onPress={() => {
              void plan.refetch()
            }}
          >
            {t.common.retry}
          </SecondaryButton>
        </div>
      ) : readOnly ? null : (
        <p className="sr-only">{t.common.loading}</p>
      )}
    </Screen>
  )
}

// The calendar (W04): one address with two views, chosen by ?view (decision 12). The day view shows
// this week alone, Sunday to Saturday, with no way to another week (decision 13); ?date names the
// chosen day when it is in this week, and anything else is today. ?view=list is the list of the
// next seven days (WeekList), with the chosen day kept in the address for the way back.
export function CalendarPage() {
  const [params] = useSearchParams()
  const tz = useTimezone()
  const now = useMinute()
  const today = todayIn(tz, now)
  const week = weekOf(today)
  const asked = params.get('date')
  const selected = asked !== null && week.includes(asked) ? asked : today

  if (params.get('view') === 'list') {
    return (
      <Screen wide>
        <CalendarHeader view="list" {...(selected === today ? {} : { date: selected })} />
        <WeekList today={today} />
      </Screen>
    )
  }
  return <DayCalendar week={week} today={today} selected={selected} now={now} />
}
