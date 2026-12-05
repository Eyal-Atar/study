import { usePlan } from '../board/api'
import type { Block } from '../board/types'
import { useAppLocale, useT } from '../i18n/LocaleProvider'
import { useReadOnly } from '../offline/useReadOnly'
import { UserText } from '../ui/UserText'
import { Label, ListMark, MutedText, SecondaryButton } from '../wn'
import { useNext } from './api'
import { StatusLine } from './StatusLine'
import { dayShort } from './time'

const DAY_MS = 86_400_000

// The seven days of the list: today and the six after it, as calendar dates 'YYYY-MM-DD'.
function sevenDays(today: string): string[] {
  const start = Date.parse(`${today}T12:00:00Z`)
  return Array.from({ length: 7 }, (_, index) => new Date(start + index * DAY_MS).toISOString().slice(0, 10))
}

const minutesOf = (block: Block) => Math.round((Date.parse(block.ends_at) - Date.parse(block.starts_at)) / 60_000)

function Line({ block, next }: { block: Block; next: boolean }) {
  const t = useT()
  return (
    <li className="flex min-h-11 items-center gap-3.5">
      <ListMark current={next} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="text-wn-lead-sm font-semibold wrap-anywhere">
          <UserText>{block.task_title}</UserText>
        </div>
        <MutedText className="block text-wn-small wrap-anywhere">
          <UserText>{block.exam_name}</UserText>
        </MutedText>
      </div>
      <MutedText className="text-wn-small font-medium whitespace-nowrap">{t.common.duration(minutesOf(block))}</MutedText>
      {next ? <span className="sr-only">{t.calendar.state.next}</span> : null}
    </li>
  )
}

// What is planned in the seven days from today (Week.dc.html), grouped by day: the plan with no range is
// today and the six after it. Only blocks that are still ahead are listed (a done, missed or skipped block
// is not "planned"), by their day and then their hour. A day with nothing is one line of rest. The next
// block, the one the main screen shows, has the lime mark. Nothing on the list can be pressed (decision 14).
export function WeekList({ today }: { today: string }) {
  const t = useT()
  const { locale } = useAppLocale()
  const readOnly = useReadOnly()
  const plan = usePlan()
  const nextId = useNext().data?.block?.id

  return (
    <>
      <h1 className="px-1 font-wn-display text-wn-title-sm font-semibold tracking-wn-title">{t.week.title}</h1>
      {readOnly ? <StatusLine offline>{t.common.offline}</StatusLine> : null}
      {plan.data !== undefined ? (
        <div className="flex flex-col gap-5.5 px-1">
          {sevenDays(today).map((date) => {
            const blocks = plan.data.blocks
              .filter((block) => block.status === 'planned' && block.study_date === date)
              .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
            const label = dayShort(date, locale)
            return (
              <section key={date} className="flex flex-col gap-2.5">
                <h2>
                  <Label>
                    <MutedText>{date === today ? t.week.today(label) : label}</MutedText>
                  </Label>
                </h2>
                <ul className="flex flex-col">
                  {blocks.length === 0 ? (
                    <li className="flex min-h-11 items-center gap-3.5">
                      <ListMark />
                      <span className="text-wn-lead-sm font-semibold">{t.week.rest}</span>
                    </li>
                  ) : (
                    blocks.map((block) => <Line key={block.id} block={block} next={block.id === nextId} />)
                  )}
                </ul>
              </section>
            )
          })}
        </div>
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
      ) : (
        <p className="sr-only">{t.common.loading}</p>
      )}
    </>
  )
}
