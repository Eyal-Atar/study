import type { ReactNode } from 'react'
import { WnCheckIcon } from '../ui/icons'
import { UserText } from '../ui/UserText'
import { Pressable } from './Pressable'
import { Surface, SurfaceScope } from './Surface'
import { BG, cx, ROW_CHECK, SURFACES, TEXT } from './surfaces'

// A row of a list (a past exam, something found in a screenshot): a grey block with a title, a line
// under it and one thing at its end. The title is the user's content, so it goes through UserText.
// The whole row is one control (a button, or a link with `to`) only when it holds no action of its
// own: a button inside a button is not allowed, and the types refuse it.

/** A lime circle with a check. With a label it is an image with that name; without, decoration. */
export interface CheckTrailing {
  kind: 'check'
  label?: string
}

/** A control of the row's own, usually a small SecondaryButton. */
export interface ActionTrailing {
  kind: 'action'
  node: ReactNode
}

interface RowContent {
  /** The user's content (the name of an exam, of a file): drawn through UserText. */
  title: string
  /** A plain string of the dictionary. User content put inside it (a course name beside a time) is wrapped by the caller with isolate(). */
  subtitle?: string
}

export type ListRowProps = RowContent &
  (
    | { onPress?: undefined; to?: undefined; trailing?: CheckTrailing | ActionTrailing }
    | { onPress: () => void; to?: string; trailing?: CheckTrailing }
    | { to: string; onPress?: () => void; trailing?: CheckTrailing }
  )

const ROW = SURFACES.surface
const SHAPE = 'flex min-h-18 items-center gap-3.5 rounded-wn-row px-4.5 py-3.5'

function Trailing({ trailing }: { trailing: CheckTrailing | ActionTrailing }) {
  if (trailing.kind === 'action') return <span className="flex shrink-0 items-center">{trailing.node}</span>
  const a11y =
    trailing.label === undefined ? ({ 'aria-hidden': true } as const) : ({ role: 'img', 'aria-label': trailing.label } as const)
  return (
    <span className={cx('flex size-8 shrink-0 items-center justify-center rounded-full', BG[ROW_CHECK.bg], TEXT[ROW_CHECK.icon])} {...a11y}>
      <WnCheckIcon size={16} strokeWidth={3} />
    </span>
  )
}

export function ListRow({ title, subtitle, trailing, onPress, to }: ListRowProps) {
  // Spans all the way down: the same content sits inside a button, which holds phrasing content alone.
  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-wn-lead font-semibold leading-tight">
          <UserText>{title}</UserText>
        </span>
        {subtitle === undefined ? null : <span className={cx('text-wn-body', TEXT[ROW.muted])}>{subtitle}</span>}
      </span>
      {trailing === undefined ? null : <Trailing trailing={trailing} />}
    </>
  )
  if (onPress === undefined && to === undefined) {
    return (
      <Surface tone="surface" className={SHAPE}>
        {content}
      </Surface>
    )
  }
  // The control itself is the grey block, so the pressed state dims the whole row. Its focus ring is
  // drawn 2px outside it, on the surface under the row, so the row does not set the colour of the
  // ring: it keeps the one of that surface (white on ink, ink on a light one).
  return (
    <SurfaceScope tone="surface">
      <Pressable
        {...(to === undefined ? {} : { to })}
        {...(onPress === undefined ? {} : { onPress })}
        className={cx(SHAPE, 'w-full text-start', BG[ROW.bg], TEXT[ROW.text])}
      >
        {content}
      </Pressable>
    </SurfaceScope>
  )
}
