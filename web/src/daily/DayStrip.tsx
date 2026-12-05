import { useAppLocale, useT } from '../i18n/LocaleProvider'
import { DayButton } from '../wn'
import { weekdayNarrow } from './time'

export interface StripDay {
  /** 'YYYY-MM-DD'. */
  date: string
  /** Every block of the day is done, and there is at least one. */
  allDone: boolean
}

// The seven days of the week, Sunday to Saturday, as on the canvas (Calendar.dc.html): a button for
// each (DayButton of the kit), the chosen one pressed. The grid follows the direction of the
// language, so in Hebrew Sunday is on the right. A screen reader hears "Today", the number and "all
// done" ("Today, 16, all done"); the dot says the same to the eye: every block done, or today still open.
export function DayStrip({ days, today, selected, onSelect }: { days: readonly StripDay[]; today: string; selected: string; onSelect: (date: string) => void }) {
  const t = useT()
  const { locale } = useAppLocale()
  return (
    <div className="grid grid-cols-7 gap-1">
      {days.map((day) => {
        const number = Number(day.date.slice(8))
        const isToday = day.date === today
        return (
          <DayButton
            key={day.date}
            letter={weekdayNarrow(day.date, locale)}
            day={number}
            selected={day.date === selected}
            {...(day.allDone ? { dot: 'done' as const } : isToday ? { dot: 'today' as const } : {})}
            name={[isToday ? t.calendar.today : null, String(number), day.allDone ? t.calendar.allDone : null].filter((part) => part !== null).join(', ')}
            onPress={() => {
              onSelect(day.date)
            }}
          />
        )
      })}
    </div>
  )
}
