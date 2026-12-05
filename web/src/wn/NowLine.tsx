import type { CSSProperties } from 'react'
import { BG, cx, NOW_LINE } from './surfaces'

// The mark of "now" on the hours of the calendar, as on the canvas (Calendar.dc.html): a dot of 12px
// and after it a line of 2px to the far edge, both in ink. It is one image whose name says the time
// ("Now, 15:20"). Where it stands belongs to whoever draws it (className, style). Made for the page
// (bg) alone; the colour is NOW_LINE.
export function NowLine({ label, className, style }: { label: string; className?: string; style?: CSSProperties }) {
  return (
    <div role="img" aria-label={label} className={cx('flex items-center', className)} style={style}>
      <div className={cx('size-3 shrink-0 rounded-full', BG[NOW_LINE])} />
      <div className={cx('h-0.5 flex-1', BG[NOW_LINE])} />
    </div>
  )
}
