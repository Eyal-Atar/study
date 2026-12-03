import { useMe } from '../api/me'
import { blockMinutes, durationText, formatRange } from '../board/time'
import { whyText } from '../i18n/codes'
import { en } from '../i18n/en'
import { planSentence } from '../onboarding/planResult'
import { PlanChips, PlanSummary } from '../onboarding/PlanSummary'
import type { Exam, GenerateResult } from '../onboarding/types'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { examColor } from '../ui/examColor'
import { KIND_ICON } from '../ui/icons'
import { cx, ICON_STROKE } from '../ui/styles'
import { UserText } from '../ui/UserText'
import type { DraftItem } from './buildingState'

// The two sheets of a calendar whose first plan is still being built (S59). Neither writes anything.

// What a press on a draft block opens: the block (as BlockCard shows a real one), what I say about a
// draft, and why it is on its day when the planner gave a reason (the same heading and sentence as the
// sheet of a real block). Nothing to do with it but read and close: no Done, no Defer, no Move.
export function DraftSheet({ draft, tz, onClose }: { draft: DraftItem | null; tz: string; onClose: () => void }) {
  if (draft === null) return null
  const { block } = draft
  const KindIcon = KIND_ICON[block.kind]
  const why = whyText(block.why)
  const kind = en.board.kinds[block.kind]
  return (
    <Dialog
      title={en.calendar.building.draftSheetTitle}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <div className="flex items-start gap-2">
        <KindIcon
          aria-hidden="true"
          size={16}
          strokeWidth={ICON_STROKE}
          className={cx('mt-1 shrink-0', draft.colorIndex === null ? 'text-busy' : examColor(draft.colorIndex).text)}
        />
        <div className="flex min-w-0 flex-col">
          {/* As BlockCard: one line, cut at its end, so a Hebrew title starts beside the icon like any other. */}
          <UserText truncate className="font-semibold">
            {block.title}
          </UserText>
          <span className="text-small text-ink-muted tabular-nums">
            {formatRange(block, tz)}
            {en.board.draftMeta(durationText(blockMinutes(block)), draft.examName, kind)}
          </span>
        </div>
      </div>
      <p className="text-body">{en.calendar.building.draftSheet}</p>
      {why === null ? null : (
        <div className="flex flex-col text-small">
          <p className="font-semibold">{en.board.why.title}</p>
          <p className="text-ink-muted">{why}</p>
        </div>
      )}
    </Dialog>
  )
}

// What "See what I built" opens: the summary the onboarding's ready screen shows (PlanSummary.tsx), for a
// student who was already on the calendar when the plan was finished. Closing it, by its button, the X,
// Escape or a press outside, ends the build: `onClose` is the row's dismiss.
export function PlanReadySheet({ result, exams, isOpen, onClose }: { result: GenerateResult; exams: Exam[]; isOpen: boolean; onClose: () => void }) {
  const me = useMe()
  return (
    <Dialog
      title={en.building.doneTitle}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      footer={
        <Button className="flex-1" onPress={onClose}>
          {en.calendar.building.summaryClose}
        </Button>
      }
    >
      <p className="text-body tabular-nums">{planSentence(result, exams, me.data?.timezone)}</p>
      <PlanSummary result={result} exams={exams} />
      <PlanChips result={result} />
    </Dialog>
  )
}
