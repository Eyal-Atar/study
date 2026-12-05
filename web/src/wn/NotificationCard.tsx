import type { IconType } from '../ui/icons'
import { Surface } from './Surface'
import { BG, cx, SURFACES, TEXT, TILE_TONES, type TileTone } from './surfaces'
import { Wordmark } from './Wordmark'

// A notification as the phone shows it: a white block with a coloured icon tile, the name of the
// app, the time, a title and a line. It is a picture of a notification, so it holds no control.
// title and body come from the dictionary; a course name inside them is wrapped by the caller with
// isolate(). The time is digits, so it stays left to right in Hebrew.
// With the text enlarged to 200% on a phone the card wraps instead of spilling: the text column drops
// below the tile once less than 8rem is left for it (basis-32), and the time drops under the wordmark.
// At 100% there is room for both, and nothing wraps.

export interface NotificationCardProps {
  tone: TileTone
  icon: IconType
  /** Already formatted (i18n/format.ts), 24 hours. */
  time: string
  title: string
  body: string
}

const MUTED = TEXT[SURFACES.white.muted]

export function NotificationCard({ tone, icon: Icon, time, title, body }: NotificationCardProps) {
  const tile = TILE_TONES[tone]
  return (
    <Surface tone="white" className="flex flex-wrap items-center gap-3.5 rounded-wn-row px-4 py-3.5">
      <div
        aria-hidden="true"
        className={cx('flex size-11 shrink-0 items-center justify-center rounded-wn-tile', BG[tile.bg], TEXT[tile.icon])}
      >
        <Icon size={22} strokeWidth={2.3} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
        <div className={cx('flex flex-wrap justify-between gap-x-2 text-wn-caption', MUTED)}>
          <Wordmark plain />
          <span dir="ltr" className="tabular-nums">
            {time}
          </span>
        </div>
        <div className="text-wn-action font-semibold leading-tight">{title}</div>
        <div className={cx('text-wn-small', MUTED)}>{body}</div>
      </div>
    </Surface>
  )
}
