import { cx } from './surfaces'

// A line of 1px in the line colour of the page (the hour lines of the calendar). Decoration: it says
// nothing to a screen reader. Its length belongs to whoever places it (className: flex-1, w-full).
export function Rule({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('h-px bg-wn-line', className)} />
}
