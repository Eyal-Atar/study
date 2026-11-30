import { en } from '../i18n/en'
import { cx } from '../ui/styles'
import { Skeleton } from '../ui/states'
import { HOURS_PX } from './TimeGrid'

// The calendar while it loads (S58, C1): the grid it will be, not a card. The hours' column with a
// short bar in place of each hour, six hour lines, and three blocks of an hour at fixed places, so
// the screen does not jump when the plan arrives. A status like LoadingState: a screen reader hears
// "Loading…", and the drawing is hidden from it. The pulse is Skeleton's (stopped by the global
// prefers-reduced-motion rule).

const HOURS = 6
// [column, hour] of each block, the hour counted from the first line. On one day every block is in
// its only column.
const BLOCKS = [
  [0, 1],
  [2, 3],
  [4, 4],
] as const

export function GridSkeleton({ hourPx, days }: { hourPx: number; days: number }) {
  const height = HOURS * hourPx
  const columns = Math.max(1, days)
  return (
    <div role="status" data-grid-skeleton="">
      <span className="sr-only">{en.common.loading}</span>
      {/* The room above the first line: its hour's bar sits across the line, half above it. */}
      <div
        aria-hidden="true"
        className="grid pt-2"
        style={{ gridTemplateColumns: `${String(HOURS_PX)}px repeat(${String(columns)}, minmax(0, 1fr))` }}
      >
        <div className="relative" style={{ height }}>
          {Array.from({ length: HOURS }, (_, hour) => (
            // Where TimeGrid writes the hour: at the line, against the column's end.
            <span key={hour} className="absolute end-2" style={{ top: hour * hourPx }}>
              <Skeleton className="h-3 w-7 -translate-y-1.5" />
            </span>
          ))}
        </div>
        {Array.from({ length: columns }, (_, column) => (
          <div key={column} className={cx('relative border-s border-line', column === 0 ? 'bg-canvas' : 'bg-surface')} style={{ height }}>
            {Array.from({ length: HOURS }, (_, hour) => (
              <div key={hour} className="absolute inset-x-0 border-t border-line" style={{ top: hour * hourPx }} />
            ))}
            {BLOCKS.filter(([at]) => (columns === 1 ? true : at === column)).map(([at, hour]) => (
              // A block's place on the grid: 1px under its line, 2px short of the next (TimeGrid's slot).
              // 10px corners, as CalendarBlock.
              <div key={`${String(at)}-${String(hour)}`} className="absolute inset-x-1" style={{ top: hour * hourPx + 1, height: hourPx - 3 }}>
                <Skeleton className="size-full rounded-[10px]" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
