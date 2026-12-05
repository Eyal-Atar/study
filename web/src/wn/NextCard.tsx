import type { ReactNode } from 'react'
import { Surface } from './Surface'
import { BG, CARD_CIRCLES, cx, type CardTone } from './surfaces'

// The card of "the next thing": one block of colour with three areas, spread from top to bottom.
// The screen passes the label, the title and the button; the card owns the colour, the shape and
// the decoration circles. The circles are placed by logical classes, so in Hebrew they change sides
// with the rest of the screen. Each area is `relative`, which paints it over the circles.

export interface NextCardProps {
  /** lime is the next thing, coral a missed one, blue a full practice exam. */
  tone: CardTone
  header?: ReactNode
  children: ReactNode
  footer?: ReactNode
}

const SHAPE = 'relative flex flex-col justify-between overflow-hidden rounded-wn-card px-6 pt-7 pb-6'

export function NextCard({ tone, header, children, footer }: NextCardProps) {
  const circles = CARD_CIRCLES[tone]
  // A circle that text may not cross sits at the top far corner: the header is the area beside it.
  const headerClear = circles.some((circle) => circle.clearOfText === true)
  return (
    <Surface tone={tone} className={SHAPE}>
      {circles.map((circle) => (
        <div key={circle.className} aria-hidden="true" className={cx('absolute rounded-full', BG[circle.color], circle.className)} />
      ))}
      {header === undefined ? null : <div className={cx('relative', headerClear && 'max-w-37')}>{header}</div>}
      <div className="relative">{children}</div>
      {footer === undefined ? null : <div className="relative">{footer}</div>}
    </Surface>
  )
}
