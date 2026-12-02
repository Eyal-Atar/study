import { useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from 'react'
import { cx } from './styles'
import { fitText, observeWidth, textMeasure } from './truncate'

// Below this much of a pixel short, a cut text could still overflow by the rounding of the layout
// and get a second ellipsis from CSS: the cut leaves it as room.
const ROUNDING_ROOM = 0.5

// User content: an exam name, a task title, a topic, a file name, an event, a note written from
// the user's materials. The product speaks English, left to right; this text is in the user's
// language, often Hebrew. Every place that shows it renders it through this one component, so the
// rule lives in one place (S39, audit section 1):
// - default: <bdi dir="auto">, inline. The text takes its own direction (a Hebrew name with a
//   number or brackets reads in the right order) and is isolated, so it never reorders the
//   English around it. It stays on the line's start edge, like the rest of the interface.
// - truncate: a block that cuts a long title with an ellipsis at the END of the text (in an LTR
//   block a cut Hebrew title would lose its beginning). Still on the interface's edge. A plain
//   string is cut here, on its logical characters (truncate.ts, S29): CSS cuts the physical edge,
//   which in a Hebrew name can be the middle of an English word ("…lloc" for "malloc…"). A cut
//   name is aria-hidden, with the whole name beside it for a screen reader and in its title.
//   Before the first measure, and with no layout (tests), the whole name and the CSS ellipsis.
// - clamp: the same, over two lines at most (a task's name in its row, S58): the ellipsis is at the
//   end of the text on the second line, a Hebrew name included.
// - prose: a paragraph of the user's content (a task's reason, a topic's evidence). A paragraph
//   reads from its own side, so it is aligned by its own direction.
// In a plain string (an aria-label, a toast) use isolate() from i18n/bidi.ts.
export function UserText({
  children,
  as,
  truncate = false,
  clamp = false,
  prose = false,
  className,
  id,
}: {
  children: ReactNode
  as?: ElementType
  truncate?: boolean
  clamp?: boolean
  prose?: boolean
  className?: string
  id?: string
}) {
  // A cut name is aria-hidden, with the whole name in a sr-only span beside it: `truncate` with `as`
  // (a heading) or `id` (an aria-labelledby target) would lose that role and that name. No caller
  // combines them today.
  const Tag: ElementType = as ?? (truncate || clamp || prose ? 'span' : 'bdi')
  const text = typeof children === 'string' ? children : typeof children === 'number' ? String(children) : null
  const ref = useRef<HTMLElement>(null)
  // The cut text, or null while the whole name is shown.
  const [cut, setCut] = useState<{ of: string; shown: string } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!truncate || text === null || el === null) return
    return observeWidth(el, (width) => {
      const measure = width > 0 ? textMeasure(el) : null
      if (measure === null || measure(text) <= width) {
        setCut(null)
        return
      }
      const shown = fitText(text, width - ROUNDING_ROOM, measure)
      setCut((prev) => (prev?.of === text && prev.shown === shown ? prev : { of: text, shown }))
    })
  }, [truncate, text])

  const shown = truncate && text !== null && cut?.of === text ? cut.shown : null
  return (
    <>
      <Tag
        ref={ref}
        id={id}
        dir="auto"
        data-user-text=""
        className={cx(truncate && 'user-text-truncate', clamp && 'line-clamp-2 user-text-clamp', prose && 'block text-start', className)}
        {...(shown === null ? {} : { 'aria-hidden': 'true', title: text })}
      >
        {shown === null ? (
          children
        ) : (
          <>
            {/* The cut text is drawn by CSS from data-cut (.user-text-cut), not written in the DOM:
                a button labelled with the whole name would otherwise hold a visible word ("mal") that
                its name does not (axe label-content-name-mismatch). */}
            <span className="user-text-cut" data-cut={shown} />
            {/* The whole name, invisible and no height: the element keeps the width it had with
                it, so a cut text does not shrink its own box (and with it the next measure). */}
            <span className="user-text-sizer">{text}</span>
          </>
        )}
      </Tag>
      {shown === null ? null : <span dir="auto" className="sr-only">
          {text}
        </span>}
    </>
  )
}
