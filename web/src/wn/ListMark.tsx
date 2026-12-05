import { BG, cx, LIST_MARK, TEXT } from './surfaces'

// The mark in front of a line of the week list (Week.dc.html): a ring of 2px in a circle of 12. The
// next block is lime with a ring in ink; every other line is only a faint ring. It is decoration:
// the line around it says what it is (the next one has a word for a screen reader). It is drawn on
// the page itself, where the list is.

export function ListMark({ current = false }: { current?: boolean }) {
  const look = current ? LIST_MARK.current : LIST_MARK.rest
  return (
    <div
      aria-hidden="true"
      className={cx('size-3 shrink-0 rounded-full border-2 border-current', TEXT[look.ring], look.fill !== undefined && BG[look.fill])}
    />
  )
}
