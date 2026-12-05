import { useAppLocale, useT } from '../i18n/LocaleProvider'
import { WnArrowIcon } from '../ui/icons/wn'
import { UserText } from '../ui/UserText'
import { cx, Label, NextCard, PrimaryButton, SecondaryButton } from '../wn'
import { focusPath } from './paths'
import { dayOf, timeOf, useTimezone } from './time'
import type { Next, NextBlock } from './types'

// Up to this many characters of the task's name the title is drawn at 52px, as on the canvas; a
// longer one a size down (44px). The same limit as the lime card.
const LARGE_TITLE_MAX = 28

// The coral card of a block that ended with no mark (Missed.dc.html): what slipped, whether it still
// fits today, when it was planned, and the ways on: do it now, or move it to the hour the server
// found later today. The server finds no such hour (move_to is null) when the day is full, and also
// whenever a later block of the same exam is still ahead today, so the card is often drawn with the
// one button. "Tomorrow" sits under the card, with the screen.
// The task's name is the student's own content: inside the sentence of the title it is isolated
// (the dictionary does it), and the exam's name goes through UserText.
export function MissedCard({
  next,
  block,
  isDisabled = false,
  canMove = true,
  onMoveToday,
}: {
  next: Next
  block: NextBlock
  /** A request is out: nothing on the card can be pressed. */
  isDisabled?: boolean
  /** False without a network: the move is off, "Do it now" stays on. */
  canMove?: boolean
  onMoveToday: () => void
}) {
  const t = useT()
  const { locale } = useAppLocale()
  const tz = useTimezone()
  const time = timeOf(block.starts_at, locale, tz)
  // A block of an earlier day (they come one after another, newest first) names its day too.
  const planned = block.study_date === next.date ? t.missed.planned(time) : t.missed.plannedOn(dayOf(block.study_date, locale), time)
  return (
    <NextCard
      tone="coral"
      className="flex-1"
      header={<Label>{t.missed.label}</Label>}
      footer={
        <div className="flex flex-col gap-2.5">
          <PrimaryButton to={focusPath(block.id)} iconEnd={WnArrowIcon} isDisabled={isDisabled}>
            {t.missed.doNow}
          </PrimaryButton>
          {next.move_to === null ? null : (
            <SecondaryButton isDisabled={isDisabled || !canMove} onPress={onMoveToday}>
              {t.missed.moveTo(timeOf(next.move_to, locale, tz))}
            </SecondaryButton>
          )}
        </div>
      }
    >
      {/* py-6: when a long name fills the card, the body keeps clear of the label and of the buttons. */}
      <div className="flex flex-col gap-4 py-6">
        <h1 className={cx('font-wn-display font-semibold tracking-wn-title wrap-anywhere', block.task_title.length <= LARGE_TITLE_MAX ? 'text-wn-title' : 'text-wn-title-sm')}>
          {t.missed.title(block.task_title)}
        </h1>
        <p className="text-wn-lead font-medium">{next.move_to === null ? t.missed.noRoomToday : t.missed.fitsToday}</p>
        <p className="text-wn-body wrap-anywhere">
          {planned}
          {' · '}
          <UserText>{block.exam_name}</UserText>
          {' · '}
          {t.common.duration(block.minutes)}
        </p>
      </div>
    </NextCard>
  )
}
