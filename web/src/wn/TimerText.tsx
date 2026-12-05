import { useSurface } from './Surface'
import { cx, TEXT, TIMER } from './surfaces'

// The clock of the focus screen: 'mm:ss' at 112px, and from an hour 'h:mm:ss', three characters
// longer, at 88px, so both fit the 390px column. Lime on ink (TIMER); on any other surface it keeps
// the text colour of that surface, where lime would not pass.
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
    <div data-wn-timer="" className={cx(SHAPE, children.length > SHORT_MAX ? 'text-wn-timer-sm' : 'text-wn-timer', onInk && TEXT[TIMER])}>
      <span dir="ltr" aria-hidden="true">
        {children}
      </span>
    </div>
  )
}
