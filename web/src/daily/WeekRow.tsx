import { useAppLocale, useT } from '../i18n/LocaleProvider'
import { DayMark } from '../wn'
import { weekdayLong, weekdayNarrow } from './time'
import type { Next } from './types'

// The wait of the circle that grows in on the screen after "Done": after the big check and the text.
const POP_DELAY = '0.9s'

// The week at a glance, Sunday to Saturday: a circle for each day (DayMark of the kit) with the
// letter of the day under it, and the count of the week in words. One image for a screen reader,
// which hears the days that had something done ("This week: done on Sunday, Tuesday and today.").
// Shared by the "day is done" card and the screen after "Done" (pop: the day the block was counted on,
// usually today, and an earlier day for a missed block done now; its circle grows in).
// The grid follows the direction of the language, so in Hebrew Sunday is on the right.
export function WeekRow({ week, today, pop }: { week: Next['week']; today: string; pop?: string | null }) {
  const t = useT()
  const { locale } = useAppLocale()
  const doneDays = week.days.filter((day) => day.done > 0).map((day) => (day.date === today ? t.done.today : weekdayLong(day.date, locale)))
  return (
    <div className="flex flex-col gap-2.5">
      <div role="img" aria-label={t.done.weekAria(doneDays)} className="grid grid-cols-7 gap-1.5">
        {week.days.map((day) => {
          // Dates are 'YYYY-MM-DD', so the order of the strings is the order of the days.
          const when = day.date === today ? 'today' : day.date < today ? 'past' : 'ahead'
          return (
            <div key={day.date} className="flex flex-col items-center gap-1.5">
              <DayMark when={when} done={day.done > 0} {...(day.date === pop ? { pop: POP_DELAY } : {})} />
              <span className="text-wn-caption font-semibold">{weekdayNarrow(day.date, locale)}</span>
            </div>
          )
        })}
      </div>
      <p className="text-wn-body">{t.done.weekCount(week.done)}</p>
    </div>
  )
}
