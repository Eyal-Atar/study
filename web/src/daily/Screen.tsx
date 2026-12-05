import type { ReactNode } from 'react'
import { Surface } from '../wn'

// The frame of one daily screen: the colour of the whole window, and inside it the column of the
// canvas: 390px wide at most (centred on a computer), 28px above and below, 20px at the sides, 20px
// between the parts. The safe areas of a phone (notch, home indicator) are added to the padding.
//
// Until W04 Task 15 the daily screens are drawn inside the old AppShell, whose <main> already wraps
// them, so this is a div: a second <main> inside it fails axe (landmark-no-duplicate-main). Task 15
// takes the screens out of the shell and makes this the <main>.
const COLUMN =
  'mx-auto flex min-h-dvh w-full max-w-97.5 flex-col gap-5 ' +
  'px-[max(1.25rem,env(safe-area-inset-left),env(safe-area-inset-right))] ' +
  'pt-[calc(1.75rem+env(safe-area-inset-top))] pb-[calc(1.75rem+env(safe-area-inset-bottom))]'

export function Screen({ tone = 'bg', children }: { tone?: 'bg' | 'ink' | 'lilac'; children: ReactNode }) {
  return (
    <Surface tone={tone} className="min-h-dvh">
      <div className={COLUMN}>{children}</div>
    </Surface>
  )
}
