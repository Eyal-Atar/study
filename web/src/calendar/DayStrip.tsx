import { useEffect, useRef, type KeyboardEvent } from 'react'
import { addDays } from '../board/time'
import type { Block } from '../board/types'
import { en } from '../i18n/en'
import { examColor } from '../ui/examColor'
import { StreakLeafIcon } from '../ui/icons'
import { cx } from '../ui/styles'
import { dayDots, weekdayShort } from './days'

export interface DayStripProps {
  days: string[]
  selected: string
  today: string
  blocks: Block[]
  // The days that kept the streak: a past one shows a leaf instead of its dots.
  streakDays: Set<string>
  onSelect: (date: string) => void
  // S59, while the first plan is still being built: the blocks of the draft, which have a dot and are
  // counted like any block (the student finds the first days of the plan from the strip).
  drafts?: { date: string; colorIndex: number | null }[]
}

const NO_DRAFTS: { date: string; colorIndex: number | null }[] = []

const counts = (block: Block) => block.state !== 'missed' && block.state !== 'skipped'

// The week as seven buttons (the .strip of the prototype): the weekday, the date, and under them
// the colours of that day's exams, or a leaf for a past day that kept the streak. One tab stop (the
// selected day); the arrow keys move between days and select them, and past either end of the
// week select the day beyond it (the strip then shows that day's week, and the focus follows).
export function DayStrip({ days, selected, today, blocks, streakDays, onSelect, drafts = NO_DRAFTS }: DayStripProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  // The day an arrow key went to across the week's end: its button exists only once the strip
  // shows the next week.
  const pendingFocus = useRef<string | null>(null)
  useEffect(() => {
    if (pendingFocus.current === null) return
    const index = days.indexOf(pendingFocus.current)
    if (index === -1) return
    pendingFocus.current = null
    refs.current[index]?.focus()
  }, [days])
  const move = (event: KeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    const step = event.key === 'ArrowRight' ? 1 : -1
    const day = days[index]
    if (day === undefined) return
    event.preventDefault()
    const target = days[index + step]
    if (target === undefined) {
      const beyond = addDays(day, step)
      pendingFocus.current = beyond
      onSelect(beyond)
      return
    }
    refs.current[days.indexOf(target)]?.focus()
    onSelect(target)
  }
  return (
    <div role="group" aria-label={en.calendar.side.stripLabel} className="flex gap-[3px] px-3 pb-2.5">
      {days.map((date, index) => {
        const isSelected = date === selected
        const draftsOfDay = drafts.filter((d) => d.date === date)
        const draftColors = draftsOfDay.flatMap((d) => (d.colorIndex === null ? [] : [d.colorIndex]))
        const dots = [...new Set([...dayDots(blocks, date), ...draftColors])].slice(0, 4)
        const leaf = date < today && streakDays.has(date)
        const count = blocks.filter((b) => b.study_date === date && counts(b)).length + draftsOfDay.length
        return (
          <button
            key={date}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            tabIndex={isSelected ? 0 : -1}
            aria-pressed={isSelected}
            aria-current={date === today ? 'date' : undefined}
            // The name starts with what the button shows, "Tue 24" (S29 Task 3: the label in the name, WCAG 2.5.3).
            aria-label={en.calendar.side.stripDay(weekdayShort(date), Number(date.slice(8)), count)}
            onClick={() => {
              onSelect(date)
            }}
            onKeyDown={(event) => {
              move(event, index)
            }}
            className={cx(
              'min-h-touch flex-1 cursor-pointer rounded-[13px] py-1.5 text-center outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
              isSelected ? 'bg-inverse text-on-inverse' : 'text-ink',
            )}
          >
            <span aria-hidden="true" className="block">
              <span className={cx('block text-[12px]', !isSelected && 'text-ink-muted')}>{weekdayShort(date)}</span>
              {/* A space between the two lines, so the text reads "Tue 24" and not "Tue24". */}{' '}
              <span className="block text-[16px] font-semibold tabular-nums">{Number(date.slice(8))}</span>
              <span className="mt-0.5 flex h-3 items-center justify-center gap-[3px]">
                {leaf ? (
                  <span data-streak-leaf="" className={isSelected ? 'text-on-inverse' : 'text-brand-strong'}>
                    <StreakLeafIcon size={12} />
                  </span>
                ) : (
                  dots.map((color) => (
                    <i key={color} data-dot="" className={cx('size-[5px] rounded-full', examColor(color).solid)} />
                  ))
                )}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
