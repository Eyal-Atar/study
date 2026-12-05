import { useT } from '../i18n/LocaleProvider'
import { WnArrowIcon } from '../ui/icons/wn'
import { UserText } from '../ui/UserText'
import { Label, NextCard, PrimaryButton, StatusChip } from '../wn'
import { cx } from '../wn/surfaces'
import { focusPath } from './paths'
import type { NextBlock } from './types'
import { whyText } from './whyText'

// Up to this many characters the title is drawn at 52px, as on the canvas; a longer one a size down
// (44px), so three or four lines of it still leave the card its air.
const LARGE_TITLE_MAX = 28

// The lime card of "the next thing": what to do, what it is, why now, and the one button that starts
// it. A full practice exam is drawn the same way until W07 gives it its own card.
// The title is the student's own content (the AI writes it in the language of the material), so it
// goes through UserText and takes its own direction; the frame around it speaks the app's language.
export function TaskCard({ block, isDisabled = false }: { block: NextBlock; isDisabled?: boolean }) {
  const t = useT()
  const why = whyText(t, block)
  return (
    <NextCard
      tone="lime"
      className="flex-1"
      header={<Label>{t.next.label}</Label>}
      chip={<StatusChip>{t.common.duration(block.minutes)}</StatusChip>}
      footer={
        <PrimaryButton to={focusPath(block.id)} iconEnd={WnArrowIcon} isDisabled={isDisabled}>
          {t.next.start}
        </PrimaryButton>
      }
    >
      {/* py-6: when a long title fills the card, the body keeps clear of the top row and of the button. */}
      <div className="flex flex-col gap-4 py-6">
        <h1 className={cx('font-wn-display font-semibold tracking-wn-title wrap-anywhere', block.task_title.length <= LARGE_TITLE_MAX ? 'text-wn-title' : 'text-wn-title-sm')}>
          <UserText>{block.task_title}</UserText>
        </h1>
        <p className="text-wn-lead font-medium wrap-anywhere">
          {t.next.kind[block.task_kind]}
          {' · '}
          {block.part_count > 1 ? `${t.next.part(block.part_index, block.part_count)} · ` : null}
          <UserText>{block.exam_name}</UserText>
        </p>
        {why === '' ? null : <p className="text-wn-body">{why}</p>}
      </div>
    </NextCard>
  )
}
