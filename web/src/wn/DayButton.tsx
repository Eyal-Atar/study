import { Button } from 'react-aria-components'
import { BG, cx, DAY_BUTTON, TEXT } from './surfaces'

// One day of the calendar's strip, as on the canvas (Calendar.dc.html): the letter of the day, the
// number, and a dot of 6px under them. The chosen day is white on ink; the others are see-through.
// The dot says one of two things: every block of the day is done (ink, white on the chosen day), or
// the day is today and not done yet (lime). With neither its place is kept, so the numbers of a row
// stand on one line. Made for the page (bg) alone; the colours are the DAY_BUTTON table.
// Its name is words of its own and not an aria-label: a label that leaves out the letter on screen
// fails "label in name" (axe label-content-name-mismatch). So the letter and the number are for the
// eye, and beside them the whole name is written for a screen reader alone: "Today, 16, all done".

export interface DayButtonProps {
  /** The letter of the weekday. */
  letter: string
  /** The day of the month. */
  day: number
  selected: boolean
  dot?: 'done' | 'today'
  /** What a screen reader hears in place of the letter and the number: "Today, 16, all done". */
  name: string
  onPress: () => void
}

// rounded-[1.25rem]: the 20px corners of the canvas, used by this button alone, so not a token.
const SHAPE = 'flex h-17 flex-col items-center justify-center gap-0.75 rounded-[1.25rem]'
const PRESS = 'wn-focus font-wn-sans cursor-pointer data-[pressed]:opacity-85'

export function DayButton({ letter, day, selected, dot, name, onPress }: DayButtonProps) {
  const colors = selected ? DAY_BUTTON.selected : DAY_BUTTON.rest
  const dotColor = dot === 'done' ? BG[colors.done] : dot === 'today' ? BG[DAY_BUTTON.today] : null
  return (
    <Button
      aria-pressed={selected}
      onPress={() => { onPress() }}
      className={cx(PRESS, SHAPE, selected && BG[DAY_BUTTON.selected.bg], TEXT[colors.text])}
    >
      <span className="sr-only">{name}</span>
      <span aria-hidden="true" className="text-wn-caption font-semibold">
        {letter}
      </span>
      <span aria-hidden="true" className="text-wn-lead-sm font-semibold tabular-nums">
        {day}
      </span>
      <span aria-hidden="true" className={cx('size-1.5 rounded-full', dotColor)} />
    </Button>
  )
}
