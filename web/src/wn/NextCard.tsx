import type { ReactNode } from 'react'
import { Surface } from './Surface'
import { BG, CARD_CIRCLES, cx, type CardTone } from './surfaces'

// The card of "the next thing": one block of colour with three areas, spread from top to bottom.
// The screen passes the label, the chip, the title and the button; the card owns the colour, the
// shape and the decoration circles. The circles are placed by logical classes, so in Hebrew they
// change sides with the rest of the screen. Each area is `relative`, which paints it over the circles.
//
// The blue card: white text cannot cross its lime circle (1.29:1). The circle fills the far top
// corner, 170px in from the far side and 170px down from the top (250px, 80px of it outside). So:
// - the header is held to 148px and wraps, which keeps it short of the circle at the card's
//   narrowest (350px on a 390px screen); the circle does not move (the owner's decision of 5.12.2026);
// - the chip is black, so it sits at the far end, on the circle, as on the canvas;
// - the body is not held back: it relies on the card being tall enough that the body, pushed down
//   by justify-between, starts below those 170px. The canvas card is about 690px tall. A screen that
//   draws a short blue card (under about 400px with a long title) has to check this in a screenshot.

export interface NextCardProps {
  /** lime is the next thing, coral a missed one, blue a full practice exam. */
  tone: CardTone
  /** The start of the top row: the label. */
  header?: ReactNode
  /** The far end of the top row: a StatusChip (a length). */
  chip?: ReactNode
  children: ReactNode
  footer?: ReactNode
  /** Layout from the screen (flex-1 to fill the height). Not for colour. */
  className?: string
}

const SHAPE = 'relative flex flex-col justify-between overflow-hidden rounded-wn-card px-6 pt-7 pb-6'

export function NextCard({ tone, header, chip, children, footer, className }: NextCardProps) {
  const circles = CARD_CIRCLES[tone]
  const headerClear = circles.some((circle) => circle.clearOfText === true)
  return (
    <Surface tone={tone} className={cx(SHAPE, className)}>
      {circles.map((circle, index) => (
        // The list of a tone is fixed, so the place in it is a stable key.
        <div key={`${String(index)}-${circle.color}`} aria-hidden="true" className={cx('absolute rounded-full', BG[circle.color], circle.className)} />
      ))}
      {header === undefined && chip === undefined ? null : (
        <div className="relative flex items-center justify-between gap-3">
          {/* Always drawn, so a chip with no header still sits at the far end. */}
          <div className={cx('min-w-0', headerClear && 'max-w-37')}>{header}</div>
          {chip === undefined ? null : <div className="shrink-0">{chip}</div>}
        </div>
      )}
      <div className="relative">{children}</div>
      {footer === undefined ? null : <div className="relative">{footer}</div>}
    </Surface>
  )
}
