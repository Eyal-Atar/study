import type { ReactNode } from 'react'
import { cx } from './surfaces'

// The small spaced label over a card or a list ("NEXT"). The capitals come from CSS, not from the
// dictionary, so a screen reader says "next" and does not spell it out. Hebrew has no capitals and
// is drawn as written. It takes the text colour of its surface.
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('text-wn-label font-semibold tracking-wn-label uppercase', className)}>{children}</span>
}
