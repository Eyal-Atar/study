import type { CSSProperties } from 'react'
import { WnCheckIcon } from '../ui/icons/wn'
import { useSurface } from './Surface'
import { BG, cx, ROW_CHECK, SURFACES, TEXT } from './surfaces'

// The circle of one day in the row of the week, in the four looks of the canvas (Done.dc.html):
//   today                   lime, and a black check once something was done
//   another day, done       the primary fill of the surface (black, a white check)
//   a day gone by, nothing  a ring of 2px in the text colour
//   a day ahead, nothing    the same ring, dashed
// A day ahead that was already done (a block finished early) is drawn done, so the circles agree with
// the days the row names. The circle is decoration: the row around it is the one image with a name.
// It is drawn on the surfaces of DAY_MARK_SURFACES (surfaces.ts says why not on lime or ink).

export interface DayMarkProps {
  when: 'past' | 'today' | 'ahead'
  done: boolean
  /** Grows the circle in when a block is marked done (.wn-pop of motion.css), after this wait ("0.9s"). */
  pop?: string
}

const SHAPE = 'flex size-9 items-center justify-center rounded-full'
const RING = 'border-2 border-current'

export function DayMark({ when, done, pop }: DayMarkProps) {
  const surface = SURFACES[useSurface()]
  const colors =
    when === 'today'
      ? cx(BG[ROW_CHECK.bg], TEXT[ROW_CHECK.icon])
      : done
        ? cx(BG[surface.primary.bg], TEXT[surface.primary.text])
        : cx(RING, when === 'ahead' && 'border-dashed', TEXT[surface.text])
  const style = pop === undefined ? undefined : ({ '--delay': pop } as CSSProperties)
  return (
    <div aria-hidden="true" className={cx(SHAPE, colors, pop !== undefined && 'wn-pop')} style={style}>
      {done ? <WnCheckIcon size={16} strokeWidth={3} /> : null}
    </div>
  )
}
