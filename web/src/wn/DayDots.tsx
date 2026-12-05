import { useSurface } from './Surface'
import { BG, cx, DOTS } from './surfaces'

// Where a day stands: a dot for each of its parts, the current one drawn long, as on the canvas.
// One image for a screen reader, with the name it was given ("2 of 3 today"). The order is the order
// of the day in both languages (dir="ltr"). The two colours come from the table, by the surface.

export interface DayDotsProps {
  /** The place of the current part, from 0. */
  current: number
  total: number
  /** The same fact in words, for a screen reader. */
  label: string
}

export function DayDots({ current, total, label }: DayDotsProps) {
  const colors = DOTS[useSurface()]
  return (
    <div dir="ltr" role="img" aria-label={label} className="flex items-center gap-1.5">
      {Array.from({ length: total }, (_, index) => (
        // The dots of a day are told apart by place alone.
        <div key={index} className={cx('h-1.5 rounded-full', index === current ? cx('w-5.5', BG[colors.current]) : cx('w-1.5', BG[colors.rest]))} />
      ))}
    </div>
  )
}
