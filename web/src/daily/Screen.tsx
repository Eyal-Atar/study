import type { ReactNode } from 'react'
import { cx, Surface } from '../wn'

// The frame of one daily screen: the colour of the whole window, and inside it the column of the
// canvas: 390px wide at most (centred on a computer), 28px above and below, 20px at the sides, 20px
// between the parts. The safe areas of a phone (notch, home indicator) are added to the padding.
//
// Until W04 Task 15 the daily screens are drawn inside the old AppShell, whose <main> already wraps
// them, so this is a div: a second <main> inside it fails axe (landmark-no-duplicate-main). Task 15
// takes the screens out of the shell and makes this the <main>.
const COLUMN =
  'mx-auto flex min-h-dvh w-full max-w-97.5 flex-col ' +
  'px-[max(1.25rem,env(safe-area-inset-left),env(safe-area-inset-right))] ' +
  'pt-[calc(1.75rem+env(safe-area-inset-top))]'
const ROOMY = 'gap-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))]'
// The calendar of the canvas (Calendar.dc.html) is the one screen with 16px between its parts and
// 20px under them: its day runs to the bottom of the screen.
const COMPACT = 'gap-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]'

// The week list of the canvas (Week.dc.html) has 24px between its parts, and the padding under them of the others.
const WIDE = 'gap-6 pb-[calc(1.75rem+env(safe-area-inset-bottom))]'

export function Screen({
  tone = 'bg',
  compact = false,
  wide = false,
  children,
}: {
  tone?: 'bg' | 'ink' | 'lilac'
  compact?: boolean
  wide?: boolean
  children: ReactNode
}) {
  return (
    <Surface tone={tone} className="min-h-dvh">
      <div className={cx(COLUMN, compact ? COMPACT : wide ? WIDE : ROOMY)}>{children}</div>
    </Surface>
  )
}
