import { useId, type CSSProperties } from 'react'
import { en } from '../i18n/en'
import { enGarden } from '../i18n/enGarden'
import { StreakLeafIcon, TeaCupIcon } from '../ui/icons'
import { SectionHeading } from '../ui/SectionHeading'
import { cx } from '../ui/styles'
import { weekdayOf } from './format'
import type { Progress } from './types'

const t = en.progress.days

const LEAF_SIZE = 20
const LEAF_FIT = 'size-4.5 min-[360px]:size-5'

// The last 14 study days as a row of leaves (plan decision 18): a day with XP is a filled leaf in
// green ("done"), a day without is the outline of a leaf in muted ink (never red, spec 7.9), and
// today has a line under it. Filled, outlined and underlined differ in shape, not only in colour.
// Today is also a soft column (S60): the line carries the meaning and the background only helps the
// eye find it; every other day has the same padding, so the row does not jump.
//
// On the way into the board the leaf of each studied day grows in its turn, left to right (S60):
// `--i` is the place of the day in the strip, and progress.css turns it into a delay. The grow is on
// a wrapper of the icon alone, so today's line under it stays still.
//
// The icon is 20px, and 18px below 360px: at 320px a column is about 18.7px wide, and a 20px leaf
// would run over its neighbours. The class sets the size; LEAF_SIZE is what the svg asks for without it.
//
// A day with no XP and no block at all in the plan (a rest day, a Saturday, the day before an exam)
// is a tea cup, not an empty leaf: it was not a day she skipped (S56). While the plan is unknown
// (loading, failed, not saved offline) `planned` is null and every such day stays the empty leaf.
// The leaves are decoration for the eye; the sentence beside the title says the same for a screen
// reader and names the 14 days.
export type DayMark = 'studied' | 'rest' | 'open'

// XP always wins; then a day the plan holds no block for is rest; an unknown plan is open.
// eslint-disable-next-line react-refresh/only-export-components
export function dayMark(day: { date: string; xp: number }, planned: ReadonlySet<string> | null): DayMark {
  if (day.xp > 0) return 'studied'
  if (planned !== null && !planned.has(day.date)) return 'rest'
  return 'open'
}

export function DayStrip({
  days,
  planned,
  today,
}: {
  days: Progress['days']
  planned: ReadonlySet<string> | null
  today: string
}) {
  const titleId = useId()
  const studied = days.filter((d) => d.xp > 0).length
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <SectionHeading id={titleId}>{enGarden.days.title}</SectionHeading>
        <p className="text-small text-ink-muted">{t.summary(studied, days.length)}</p>
      </div>
      <ol aria-hidden="true" className="grid grid-cols-14 gap-0.5">
        {days.map((day, index) => {
          const mark = dayMark(day, planned)
          const isToday = day.date === today
          return (
            <li
              key={day.date}
              data-day={mark}
              {...(isToday ? { 'data-today': '' } : {})}
              className={cx('flex flex-col items-center gap-1 py-1', isToday && 'rounded-control bg-brand-soft')}
            >
              {/* The paper layer of the icon is the first path; "studied" fills it solid. */}
              <span className={cx('flex flex-col items-center pb-0.5', isToday && 'border-b-2 border-brand')}>
                {mark === 'rest' ? (
                  <TeaCupIcon size={LEAF_SIZE} className={cx(LEAF_FIT, 'text-ink-muted')} />
                ) : mark === 'studied' ? (
                  <span className="progress-day-grow flex" style={{ '--i': index } as CSSProperties}>
                    <StreakLeafIcon
                      size={LEAF_SIZE}
                      className={cx(LEAF_FIT, 'text-success [&_path:first-child]:fill-current [&_path:first-child]:[fill-opacity:1]')}
                    />
                  </span>
                ) : (
                  <StreakLeafIcon size={LEAF_SIZE} className={cx(LEAF_FIT, 'text-ink-muted')} />
                )}
              </span>
              <span className={cx('text-small', isToday ? 'text-ink' : 'text-ink-muted')}>{t.weekdayLetters[weekdayOf(day.date)]}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
