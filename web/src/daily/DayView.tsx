import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { Block, Plan } from '../board/types'
import { isolate, ltr } from '../i18n/bidi'
import { formatTime, formatTimeRange } from '../i18n/format'
import { useAppLocale, useT } from '../i18n/LocaleProvider'
import { WnCheckIcon, WnReturnIcon } from '../ui/icons/wn'
import { UserText } from '../ui/UserText'
import { MutedText, NowLine, Rule, Surface } from '../wn'
import { boxOf, dayGrid, HOUR, hoursOf, nowTop, openingScroll, type Span } from './dayGeometry'

type Busy = Plan['busy'][number]

// What a block looks like, by its state and never by its course (decision 15): coral is kept for
// "needs attention", so it cannot be the colour of a course too.
//   missed   planned, and ended with no mark: coral, the return mark
//   next     the block the main screen shows: lime
//   planned  still ahead: lilac
//   done     grey, a check
// Missed is asked first: when the main screen shows a missed block, that block is its "next" one, and
// here it is still the one that needs attention.
type Look = 'next' | 'planned' | 'missed' | 'done'

const TONE = { next: 'lime', planned: 'lilac', missed: 'coral', done: 'surface' } as const

function lookOf(block: Block, nextId: string | undefined): Look | null {
  if (block.status === 'done') return 'done'
  // A missed or skipped block was already replaced by another: it is not part of the day any more.
  if (block.status !== 'planned') return null
  if (block.state === 'overdue') return 'missed'
  return block.id === nextId ? 'next' : 'planned'
}

type Item = { key: string; span: Span; startsAt: string; endsAt: string } & ({ kind: 'block'; block: Block; look: Look } | { kind: 'busy'; title: string | null })

// What one day holds, in the order of its hours: its blocks that are still part of the plan, and
// the busy time that starts on it.
function itemsOf(date: string, blocks: readonly Block[], busy: readonly Busy[], nextId: string | undefined, tz: string): Item[] {
  const spanOf = (startsAt: string, endsAt: string): Span => ({ start: hoursOf(startsAt, date, tz), end: hoursOf(endsAt, date, tz) })
  const items: Item[] = []
  for (const block of blocks) {
    if (block.study_date !== date) continue
    const look = lookOf(block, nextId)
    if (look === null) continue
    items.push({ kind: 'block', key: `block-${block.id}`, span: spanOf(block.starts_at, block.ends_at), startsAt: block.starts_at, endsAt: block.ends_at, block, look })
  }
  for (const taken of busy) {
    const span = spanOf(taken.starts_at, taken.ends_at)
    if (span.start < 0 || span.start >= 24) continue
    items.push({ kind: 'busy', key: `busy-${taken.source}-${taken.id}-${taken.starts_at}`, span, startsAt: taken.starts_at, endsAt: taken.ends_at, title: taken.title })
  }
  return items.sort((a, b) => a.span.start - b.span.start)
}

const minutesOf = (item: Item) => Math.round((Date.parse(item.endsAt) - Date.parse(item.startsAt)) / 60_000)

// One item on the hours. It cannot be pressed (decision 14): what can be done with a block is done
// on the main screen. Its place says when it is only to the eye, so it is one image whose name says
// everything: the state, the title, the exam, the length and the hours. It is drawn above the line of
// now (z-1): the line stops at the edge of a block that is running, and never strikes its title.
function DayItem({ item, first, tz }: { item: Item; first: number; tz: string }) {
  const t = useT()
  const { locale } = useAppLocale()
  const box = boxOf(item.span, first)
  const style: CSSProperties = { top: box.top, height: box.height }
  const range = formatTimeRange(new Date(item.startsAt), new Date(item.endsAt), locale, tz)
  const TITLE = 'min-w-0 flex-1 text-wn-small font-semibold'
  const SHAPE = 'flex h-full flex-col justify-center gap-0.5 overflow-hidden rounded-xl px-3'

  if (item.kind === 'busy') {
    const label = [t.calendar.busy, item.title === null ? null : isolate(item.title), range].filter((part) => part !== null).join(', ')
    return (
      <div role="img" aria-label={label} data-day-item="" className="absolute z-1 start-13 end-0" style={style}>
        <Surface tone="surface" className={SHAPE}>
          <div className="flex min-w-0 items-center">
            <MutedText className={`block truncate ${TITLE}`}>{item.title === null ? t.calendar.busy : <UserText truncate>{item.title}</UserText>}</MutedText>
          </div>
        </Surface>
      </div>
    )
  }

  const { block, look } = item
  const duration = t.common.duration(minutesOf(item))
  const state = look === 'planned' ? null : t.calendar.state[look]
  const label = [state, isolate(block.task_title), isolate(block.exam_name), duration, range].filter((part) => part !== null).join(', ')
  const Icon = look === 'missed' ? WnReturnIcon : look === 'done' ? WnCheckIcon : null
  return (
    <div role="img" aria-label={label} data-day-item="" className="absolute z-1 start-13 end-0" style={style}>
      <Surface tone={TONE[look]} className={SHAPE}>
        <div className="flex min-w-0 items-center gap-1.5">
          {Icon === null ? null : <Icon size={14} className="shrink-0" />}
          <UserText truncate className={TITLE}>
            {block.task_title}
          </UserText>
        </div>
        {box.tall ? (
          <div className="truncate text-wn-label">
            <UserText>{block.exam_name}</UserText>
            {' · '}
            {duration}
          </div>
        ) : null}
      </Surface>
    </div>
  )
}

// One day on its hours, as on the canvas (Calendar.dc.html): a line for every hour with its label
// at the start side, the items of the day from 52px in to the far edge, and among them the mark of
// "now" when the day is today (`now`). The hours are a scale for the eye and say nothing to a screen
// reader: every item names its own hours. So the items are a list in the order of their hours, and
// "now" is one of its items, in its place between what was and what is ahead.
function DayHours({ date, items, tz, now }: { date: string; items: readonly Item[]; tz: string; now: Date | null }) {
  const t = useT()
  const { locale } = useAppLocale()
  const nowHours = now === null ? null : hoursOf(now, date, tz)
  const grid = dayGrid(
    items.map((item) => item.span),
    nowHours ?? undefined,
  )
  const nowAt = nowHours === null ? null : nowTop(nowHours, grid)
  // How many items come before now in the order of reading: those that started already.
  const before = nowHours === null ? 0 : items.filter((item) => item.span.start <= nowHours).length

  // Where the page stands when the day opens: on now when the day is today, on its first item on
  // another day (openingScroll). At once, with no animation: the one motion of the app is "done".
  // Once for a day: when the screen opens and when a day is chosen, and not when the minute changes.
  // The place is read from the page itself, so the top part above the hours can be any height.
  const hours = useRef<HTMLDivElement>(null)
  const opened = useRef<string | null>(null)
  useLayoutEffect(() => {
    // Once for a day, also when the effect itself runs twice (StrictMode).
    if (opened.current === date) return
    opened.current = date
    const target = hours.current?.querySelector('[data-day-now] > *') ?? hours.current?.querySelector('[data-day-item]')
    if (target === null || target === undefined) return
    const top = openingScroll(Math.round(target.getBoundingClientRect().top + window.scrollY), window.innerHeight)
    // Back to the top when the page stays: a day chosen after a scroll, or a screen entered scrolled.
    window.scrollTo({ top: top ?? 0, behavior: 'instant' })
  }, [date])

  const mark =
    now === null || nowAt === null ? null : (
      <div key="now" role="listitem" data-day-now="">
        {/* start-9.5: 38px in, so the dot stands on the edge of the labels, as on the canvas. */}
        <NowLine label={t.calendar.now(ltr(formatTime(now, locale, tz)))} className="absolute start-9.5 end-0" style={{ top: nowAt }} />
      </div>
    )
  const entries = items.map((item) => (
    <div key={item.key} role="listitem">
      <DayItem item={item} first={grid.first} tz={tz} />
    </div>
  ))

  return (
    <div ref={hours} data-day-view="" className="relative shrink-0" style={{ height: grid.height }}>
      <div aria-hidden="true">
        {grid.hours.map((hour, index) => (
          // The hours of a day are told apart by place alone (an hour comes twice in a day that runs past midnight).
          <div key={index} className="absolute inset-x-0 flex items-start" style={{ top: index * HOUR }}>
            {/* -translate-y-1.75: the label is lifted 7px, so its middle sits on its line. */}
            <div className="w-11 shrink-0 -translate-y-1.75 text-wn-caption tabular-nums">
              <span dir="ltr">
                <MutedText>{`${String(hour)}:00`}</MutedText>
              </span>
            </div>
            <Rule className="flex-1" />
          </div>
        ))}
      </div>
      {/* The list has no box of its own: its items are placed on the hours above. Now comes last in
          the source of what stands at its time, so it is drawn over an item that it crosses. */}
      <div role="list">{[...entries.slice(0, before), mark, ...entries.slice(before)]}</div>
    </div>
  )
}

// A day with nothing on it says so in place of the hours.
export function DayView({ date, blocks, busy, nextId, tz, now }: { date: string; blocks: readonly Block[]; busy: readonly Busy[]; nextId: string | undefined; tz: string; now: Date | null }) {
  const t = useT()
  const items = itemsOf(date, blocks, busy, nextId, tz)
  if (items.length === 0) {
    return (
      <p className="px-1 text-wn-lead">
        <MutedText>{t.calendar.empty}</MutedText>
      </p>
    )
  }
  return <DayHours date={date} items={items} tz={tz} now={now} />
}
