import { useSurface } from './Surface'
import { cx, TEXT, TIMER } from './surfaces'

// The clock of the focus screen: 'mm:ss' at 112px, and from an hour 'h:mm:ss', three characters
// longer, at 88px, so both fit the 390px column. Lime on ink (TIMER); on any other surface it keeps
// the text colour of that surface, where lime would not pass.
// It is never wider than its place: the two sizes are held under a share of the width of the box
// around the clock (cqi in wn.css, measured against this @container), so in a narrow place, or with
// the text at 200%, the clock shrinks until all its digits fit. A size container has no width of its
// own, so it takes the whole width of its place (w-full); the digits follow the text alignment there.
// The digits are always left to right, each as wide as the others so the clock does not shake as it
// runs, and hidden from a screen reader, which would read them out every second: whoever draws the
// clock says the time left in words beside it.
// tracking-[-0.04em] is the one arbitrary class here: the canvas (Focus.dc.html) sets the clock
// tighter than a title (tracking-wn-title is -0.03em), and nothing else uses the value.
const SHAPE = 'font-wn-display font-semibold tabular-nums tracking-[-0.04em]'
const SHORT_MAX = 'mm:ss'.length

export function TimerText({ children }: { children: string }) {
  const onInk = useSurface() === 'ink'
  return (
    <div className="@container w-full">
      <div data-wn-timer="" className={cx(SHAPE, children.length > SHORT_MAX ? 'text-wn-timer-sm' : 'text-wn-timer', onInk && TEXT[TIMER])}>
        <span dir="ltr" aria-hidden="true">
          {children}
        </span>
      </div>
    </div>
  )
}
