import type { IconType } from '../ui/icons'
import { Surface } from './Surface'
import { BG, cx, SURFACES, TEXT, TILE_TONES, type TileTone } from './surfaces'
import { Wordmark } from './Wordmark'

// A notification as the phone shows it: a white block with a coloured icon tile, the name of the
// app, the time, a title and a line. It is a picture of a notification, so it holds no control.
// title and body come from the dictionary; a course name inside them is wrapped by the caller with
// isolate(). The time is digits, so it stays left to right in Hebrew.

export interface NotificationCardProps {
  tone: TileTone
  icon: IconType
  /** Already formatted (i18n/format.ts), 24 hours. */
  time: string
  title: string
  body: string
}

const MUTED = TEXT[SURFACES.white.muted]
// Wordmark carries the size and face of the logo; here the name is one more word of a small grey
// line. Both sets of classes are on the element, so the ones of the line are marked important:
// which of two font sizes wins would otherwise depend on their order in the built CSS.
const NAME_IN_LINE = 'font-wn-sans! text-wn-caption! font-normal! tracking-normal!'

export function NotificationCard({ tone, icon: Icon, time, title, body }: NotificationCardProps) {
  const tile = TILE_TONES[tone]
  return (
    <Surface tone="white" className="flex items-center gap-3.5 rounded-wn-row px-4 py-3.5">
      <div
        aria-hidden="true"
        className={cx('flex size-11 shrink-0 items-center justify-center rounded-wn-tile', BG[tile.bg], TEXT[tile.icon])}
      >
        <Icon size={22} strokeWidth={2.3} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className={cx('flex justify-between gap-2 text-wn-caption', MUTED)}>
          <Wordmark className={NAME_IN_LINE} />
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
