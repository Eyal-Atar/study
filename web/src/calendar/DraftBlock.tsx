import { formatRange } from '../board/time'
import { en } from '../i18n/en'
import { examColor } from '../ui/examColor'
import { KIND_ICON } from '../ui/icons'
import { cx, FOCUS_RING_NATIVE } from '../ui/styles'
import { UserText } from '../ui/UserText'
import { draftId, type DraftItem } from './buildingState'
import type { CalendarView } from './calendarUrl'
import { CHECK_PX, titleLines } from './geometry'

export interface DraftBlockProps {
  draft: DraftItem
  tz: string
  view: CalendarView
  top: number
  height: number
  onOpen: (draft: DraftItem) => void
}

// A block of the draft of the first days, while the plan is still being built (S59). It looks like a
// ghost (GhostBlock: a dashed outline in the exam's colour on the plain surface, nothing transparent),
// because in this product a ghost already means "not real yet" (audit guideline 10). Unlike a ghost it is
// a control: a press, or Enter, opens a short sheet about it, and a screen reader hears that it is a
// draft. It cannot be marked, moved or deferred: no check and no gestures.
//
// Two layers in one frame, as CalendarBlock (S29 Task 3): the button, which draws the box and has no
// text of its own, and over it the text, hidden from assistive technology (the button's name says all of
// it) and letting the pointer through. Text inside the button would be visible text the name does not
// hold in one piece (axe label-content-name-mismatch).
export function DraftBlock({ draft, tz, view, top, height, onOpen }: DraftBlockProps) {
  const { block } = draft
  const color = draft.colorIndex === null ? null : examColor(draft.colorIndex)
  const KindIcon = KIND_ICON[block.kind]
  const range = formatRange(block, tz)
  const showMeta = titleLines(height, view).meta
  // The day has room for the hours; a week's column says only that it is a draft (the block's place
  // already says when).
  const meta = view === 'day' ? en.calendar.building.draftMeta(range) : en.calendar.building.draftLabel
  return (
    <div data-draft={draftId(draft)} style={{ top, height }} className="absolute inset-x-[3px] z-[1] select-none">
      <button
        type="button"
        aria-label={en.calendar.building.draftBlockLabel(block.title, range, draft.examName, en.board.kinds[block.kind])}
        // Lower than 44px only because its height is its time, like any block (design language 12, short-block).
        {...(height < CHECK_PX ? { 'data-touch-exception': 'short-block' } : {})}
        onClick={() => {
          onOpen(draft)
        }}
        className={cx(
          'absolute inset-0 cursor-pointer touch-pan-y rounded-[10px] border-2 border-dashed bg-surface',
          color === null ? 'border-busy' : color.borderStrong,
          FOCUS_RING_NATIVE,
        )}
      />
      {/* The padding makes up for the thicker border, so the text sits where a block's text does. */}
      <div
        aria-hidden="true"
        className={cx(
          'pointer-events-none absolute inset-0 overflow-hidden ps-[9px] pe-[6px] text-ink',
          'text-caption leading-[0.9375rem] group-data-[view=day]/cal:text-small group-data-[view=day]/cal:leading-[1.125rem]',
          showMeta ? 'py-[5px]' : 'flex flex-col justify-center py-0',
        )}
      >
        <div className="flex items-start gap-[5px]">
          <KindIcon size={view === 'day' ? 16 : 14} aria-hidden className={cx('shrink-0', color === null ? 'text-busy' : color.text)} />
          <UserText truncate className="flex-1 font-semibold">
            {block.title}
          </UserText>
        </div>
        {showMeta ? (
          <div className={cx('truncate text-caption leading-[0.9375rem] tabular-nums', view === 'day' ? 'ps-[21px]' : 'ps-[19px]')}>{meta}</div>
        ) : null}
      </div>
    </div>
  )
}
