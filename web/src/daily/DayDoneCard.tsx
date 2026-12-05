import { useT } from '../i18n/LocaleProvider'
import { Label, Surface } from '../wn'
import type { Next } from './types'
import { WeekRow } from './WeekRow'

// The main screen when nothing is left today (state day_done). The canvas did not draw it; the plan
// of W04 defines it: a quiet grey card in the shape of the next card, with no button, since there is
// nothing to do. It says the day is over, how much was done, and shows the week so far.
export function DayDoneCard({ next }: { next: Next }) {
  const t = useT()
  return (
    <Surface tone="surface" className="flex flex-1 flex-col justify-between rounded-wn-card px-6 pt-7 pb-6">
      <Label>{t.dayDone.label}</Label>
      <div className="flex flex-col gap-4 py-6">
        <h1 className="font-wn-display text-wn-title font-semibold tracking-wn-title">{t.dayDone.title}</h1>
        <p className="text-wn-lead font-medium">{t.dayDone.count(next.today.done)}</p>
      </div>
      <WeekRow week={next.week} today={next.date} />
    </Surface>
  )
}
