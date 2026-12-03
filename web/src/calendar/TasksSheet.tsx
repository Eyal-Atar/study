import { Button as AriaButton } from 'react-aria-components'
import { blockMinutes, durationText } from '../board/time'
import type { Block, Today } from '../board/types'
import { en } from '../i18n/en'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { CalendarClock, FreeTimeIcon } from '../ui/icons'
import { cx, FOCUS_RING, ICON_STROKE } from '../ui/styles'
import { TodayTasks } from './TodayTasks'

export interface TasksSheetProps {
  todayData: Today
  tz: string
  onFreeTime: () => void
  onMarkBusy: () => void
  onOpenBlock: (block: Block) => void
  // Whether the sheet is open: CalendarPage holds it, so no other sheet opens over it (the closure
  // sheet of S45 waits for it to close).
  open: boolean
  onOpenChange: (open: boolean) => void
  // Without a network (S38): the checks and the two buttons are disabled; the bar still opens the list.
  readOnly?: boolean
  // A sentence of mine above the list. S59: while the first plan is still being written the list is empty,
  // and the sheet says why instead of showing a day with nothing in it.
  note?: string
}

const counts = (block: Block) => block.state !== 'missed' && block.state !== 'skipped'

// The bar above the bottom navigation on a phone (the .peek of the prototype), and the sheet it
// opens: today's blocks, then the two ways to change the day. The bar says what is left; the sheet
// is the same list as the side panel's.
// The bar ends 70px before the edge (S40): Archi's anchor stands in that corner of the same row,
// 8px from the edge and 56px wide, and 6px of air separate the two. On a phone narrower than 390px
// the count no longer fits beside the title, so it wraps under it instead of being cut.
// With large text (S29, bug 18) the bar stays a bar: one line for the title and at most one for the
// count, each cut at its end, and never taller than 6rem (max-h-24); the sheet it opens has the rest.
export function TasksSheet({
  todayData,
  tz,
  onFreeTime,
  onMarkBusy,
  onOpenBlock,
  open,
  onOpenChange: setOpen,
  readOnly = false,
  note,
}: TasksSheetProps) {
  const counted = todayData.blocks.filter(counts)
  const left = counted.filter((block) => block.status === 'planned')
  const minutes = left.reduce((sum, block) => sum + blockMinutes(block), 0)
  const then = (action: () => void) => () => {
    setOpen(false)
    action()
  }
  return (
    <>
      {/* z-[31]: the bar comes before the grid in the DOM (M16, S29), so a leaving block or a front
          ghost (z-30) would now win the tie and pass over it; one step up keeps it above them, as it
          was when it came after the grid, and still under the navigation (z-40). */}
      <div className="fixed start-2 end-[4.375rem] bottom-[calc(var(--spacing-bottombar)+env(safe-area-inset-bottom)+6px)] z-[31] rounded-sheet bg-surface shadow-sheet">
        <AriaButton
          onPress={() => {
            setOpen(true)
          }}
          className={cx('flex max-h-24 min-h-touch w-full cursor-pointer flex-col items-stretch overflow-hidden rounded-sheet px-4 pt-2 pb-2.5 text-start', FOCUS_RING)}
        >
          <span aria-hidden="true" className="mx-auto mb-2 h-1 w-9 rounded-full bg-line" />
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="max-w-full min-w-0 truncate font-semibold">{en.today.blocks}</span>
            {/* A day with no block is not "all done": the end of the bar says nothing then. */}
            {counted.length === 0 ? null : (
              <span className="max-w-full min-w-0 truncate text-small text-ink-muted tabular-nums">{en.calendar.side.peekLeft(left.length, durationText(minutes))}</span>
            )}
          </span>
        </AriaButton>
      </div>
      <Dialog title={en.today.blocks} isOpen={open} onOpenChange={setOpen}>
        <div className="flex flex-col gap-4">
          {note === undefined ? null : <p className="text-body">{note}</p>}
          <TodayTasks
            blocks={counted}
            tz={tz}
            readOnly={readOnly}
            onOpenBlock={(block) => {
              setOpen(false)
              onOpenBlock(block)
            }}
          />
          <div className="flex flex-col gap-2">
            <Button variant="secondary" className="w-full" isDisabled={readOnly} onPress={then(onFreeTime)}>
              <FreeTimeIcon size={18} className="text-brand-strong" />
              {en.calendar.side.freeTime}
            </Button>
            <Button variant="secondary" className="w-full" isDisabled={readOnly} onPress={then(onMarkBusy)}>
              <CalendarClock aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className="text-ink-muted" />
              {en.calendar.side.markBusy}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
