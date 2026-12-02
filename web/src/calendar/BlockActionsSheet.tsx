import { Fragment, useId, useState, type ReactNode } from 'react'
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from 'react-aria-components'
import { useNavigate } from 'react-router'
import { useBlockActions } from '../board/actions'
import { actionsFor } from '../board/actionsFor'
import { useBoardUserId } from '../board/api'
import { blockName } from '../board/blockName'
import { MoveDialog } from '../board/MoveDialog'
import type { Block } from '../board/types'
import { en } from '../i18n/en'
import { useReadOnly } from '../offline/useReadOnly'
import {
  canFocus,
  canStartFive,
  clearSession,
  focusPath,
  isLive,
  useFocusSession,
  useStartFocus,
} from '../session/focusSession'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { CircleSlash, Lock, LockOpen, MoveVertical, type IconType } from '../ui/icons'
import { cx, FOCUS_RING, ICON_STROKE } from '../ui/styles'
import { whyText } from '../i18n/codes'
import { BlockCard } from './BlockCard'

export interface BlockActionsSheetProps {
  block: Block | null
  tz: string
  today: string
  now: number
  onClose: () => void
  onDefer: (block: Block) => void
}

// What a block can do: every gesture of the grid has a visible control here. Open while `block` is set.
// Three groups (C3, S58), split by a line:
//   now: Start now and Just 5 minutes, or Back to focus (S42), for a block of today that has not
//        ended; for any other block, Done, the primary. The sheet keeps one primary.
//   what happened with it: Done (when the first group is focus), Undo done, Defer, as secondary
//        buttons, two side by side.
//   changes: Move, Lock or Unlock, and Skip, as quiet rows with an icon; Skip says what it does
//        inside its own row, and the sentence is the row's accessible description (aria-describedby;
//        the aria-label stays the name).
// A group with nothing in it is not drawn.
// Each action closes the sheet; Move closes it only after the move dialog is closed, so the sheet
// steps aside (it is not open under the dialog) while the times are chosen.
// Without a network (S38) the sheet only shows the block: every action is disabled, the rows too,
// and says why, and only Back to focus (a session already on this device) stays. It reads
// useReadOnly itself, as FocusPage does: CalendarSheets, which opens it, passes no read-only state down.
export function BlockActionsSheet({ block, tz, today, now, onClose, onDefer }: BlockActionsSheetProps) {
  const actions = useBlockActions()
  const session = useFocusSession()
  const startFocus = useStartFocus()
  const navigate = useNavigate()
  const userId = useBoardUserId()
  const [moving, setMoving] = useState(false)
  const readOnly = useReadOnly()
  if (block === null) return null
  const name = blockName(block)
  const allowed = actionsFor(block)
  const focus = canFocus(block, today, now)
  const live = focus && isLive(session, block.id, now)

  function then(run: () => void) {
    run()
    onClose()
  }

  // Done or Skip here ends the block's timer too: an Undo brings the block back, not the session (M7).
  function endFocus() {
    if (live && userId !== null) clearSession(userId)
  }

  // The first group: what to do now. Start now (or Back to focus) for a block that can be focused,
  // otherwise Done is this group and its primary. Done never shows twice.
  const doneHere = allowed.includes('complete')
  const doneButton = (primary: boolean) => (
    <Button
      isDisabled={readOnly}
      variant={primary ? 'primary' : 'secondary'}
      className="w-full"
      aria-label={en.board.completeLabel(name)}
      onPress={() => {
        then(() => {
          endFocus()
          actions.complete(block)
        })
      }}
    >
      {en.board.complete}
    </Button>
  )
  let first: ReactNode = null
  if (focus && live) {
    first = (
      <Button
        variant="primary"
        className="w-full"
        onPress={() => {
          // Straight to the screen: it shows the session as it is now, also one that just ran out (M2).
          then(() => {
            void navigate(focusPath(block.id))
          })
        }}
      >
        {en.focus.resume}
      </Button>
    )
  } else if (focus) {
    first = (
      <>
        <Button
          isDisabled={readOnly}
          variant="primary"
          className="w-full"
          aria-label={en.focus.startLabel(name)}
          onPress={() => {
            then(() => {
              startFocus(block, 'full')
            })
          }}
        >
          {en.focus.start}
        </Button>
        {canStartFive(block, now) ? (
          <Button
            isDisabled={readOnly}
            variant="secondary"
            className="w-full"
            aria-label={en.focus.fiveLabel(name)}
            onPress={() => {
              then(() => {
                startFocus(block, 'five')
              })
            }}
          >
            {en.focus.five}
          </Button>
        ) : null}
      </>
    )
  } else if (doneHere) {
    first = doneButton(true)
  }

  // The second group: what happened with it, as secondary buttons, two side by side.
  const outcome: ReactNode[] = []
  if (focus && doneHere) outcome.push(<Fragment key="done">{doneButton(false)}</Fragment>)
  if (allowed.includes('uncomplete')) {
    outcome.push(
      <Button
        key="uncomplete"
        isDisabled={readOnly}
        variant="secondary"
        className="w-full"
        aria-label={en.board.uncompleteLabel(name)}
        onPress={() => {
          then(() => {
            actions.uncomplete(block)
          })
        }}
      >
        {en.board.uncomplete}
      </Button>,
    )
  }
  if (allowed.includes('defer')) {
    outcome.push(
      <Button
        key="defer"
        isDisabled={readOnly}
        variant="secondary"
        className="w-full"
        aria-label={en.board.deferLabel(name)}
        onPress={() => {
          onDefer(block)
        }}
      >
        {en.board.defer}
      </Button>,
    )
  }

  // The third group: changes to the block, as quiet rows with an icon rather than buttons. The group
  // reaches out by the rows' padding, so the icons line up with the edge of the buttons above.
  const change: ReactNode[] = []
  if (allowed.includes('move')) {
    change.push(
      <ActionRow
        key="move"
        icon={MoveVertical}
        isDisabled={readOnly}
        aria-label={en.move.moveLabel(name)}
        onPress={() => {
          setMoving(true)
        }}
      >
        {en.move.move}
      </ActionRow>,
    )
  }
  if (allowed.includes('pin') || allowed.includes('unpin')) {
    change.push(
      <ActionRow
        key="pin"
        icon={block.pinned ? LockOpen : Lock}
        isDisabled={readOnly}
        aria-label={block.pinned ? en.board.unpinLabel(name) : en.board.pinLabel(name)}
        onPress={() => {
          then(() => {
            actions.setPinned(block, !block.pinned)
          })
        }}
      >
        {block.pinned ? en.board.unpin : en.board.pin}
      </ActionRow>,
    )
  }
  if (block.state !== 'done') {
    change.push(
      <ActionRow
        key="skip"
        icon={CircleSlash}
        danger
        hint={en.calendar.sheets.actions.skipHint}
        isDisabled={readOnly}
        aria-label={en.review.skipLabel(name)}
        onPress={() => {
          then(() => {
            endFocus()
            actions.skip(block)
          })
        }}
      >
        {en.review.skip}
      </ActionRow>,
    )
  }

  const groups: [string, ReactNode][] = []
  if (first !== null) {
    groups.push([
      'now',
      <div data-action-group="now" role="group" aria-label={en.calendar.sheets.actions.groupNow} className="flex flex-col gap-2">
        {first}
      </div>,
    ])
  }
  if (outcome.length > 0) {
    groups.push([
      'outcome',
      <div
        data-action-group="outcome"
        role="group"
        aria-label={en.calendar.sheets.actions.groupOutcome}
        className={outcome.length > 1 ? 'grid grid-cols-2 gap-2' : 'flex flex-col'}>
        {outcome}
      </div>,
    ])
  }
  if (change.length > 0) {
    groups.push([
      'change',
      <div data-action-group="change" role="group" aria-label={en.calendar.sheets.actions.groupChange} className="-mx-3 flex flex-col">
        {change}
      </div>,
    ])
  }

  return (
    <>
      <Dialog
        title={en.calendar.sheets.actions.title}
        isOpen={!moving}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
      >
        <BlockCard block={block} tz={tz} />
        <BlockNotes block={block} />
        {readOnly ? <p className="text-small text-ink-muted">{en.offline.blockOnly}</p> : null}
        <div className="flex flex-col gap-3">
          {groups.map(([key, group], i) => (
            <div key={key} className={i === 0 ? undefined : 'border-t border-line pt-3'}>
              {group}
            </div>
          ))}
        </div>
      </Dialog>
      <MoveDialog
        block={block}
        tz={tz}
        isOpen={moving}
        onClose={() => {
          setMoving(false)
          onClose()
        }}
      />
    </>
  )
}

// Under the block's card: what Extra means (for an extra task), and why the block is on its day (S47).
// Each is a small heading and one sentence. No reason, or one this screen does not know, draws no
// heading: whyText gives null.
function BlockNotes({ block }: { block: Block }) {
  const why = whyText(block.why)
  if (block.task_optional !== true && why === null) return null
  return (
    <div className="flex flex-col gap-3 text-small">
      {block.task_optional === true ? <NoteBlock title={en.board.extra}>{en.board.extraHint}</NoteBlock> : null}
      {why === null ? null : <NoteBlock title={en.board.why.title}>{why}</NoteBlock>}
    </div>
  )
}

function NoteBlock({ title, children }: { title: string; children: string }) {
  return (
    <div className="flex flex-col">
      <p className="font-semibold">{title}</p>
      <p className="text-ink-muted">{children}</p>
    </div>
  )
}

interface ActionRowProps extends Omit<AriaButtonProps, 'children' | 'className'> {
  icon: IconType
  children: string
  // A second line under the label, inside the row (Skip's "The task leaves your plan.").
  hint?: string
  danger?: boolean
}

// A change to the block as a quiet row (C3, S58): the full 44px, an icon and a body-size label, no
// border; the soft fill only under the pointer. Disabled, the row is muted like a disabled button.
// The button is laid over the whole row and holds no visible text (S29 Task 3): the icon, the label and the
// hint are drawn beside it, hidden from assistive technology. Its aria-label is the name and the hint its
// description; inside the button the hint would be visible text that the name leaves out (axe
// label-content-name-mismatch). The row takes the hover, pressed and disabled looks from the button.
function ActionRow({ icon: Icon, children, hint, danger = false, ...props }: ActionRowProps) {
  const hintId = useId()
  return (
    <div
      data-action-row=""
      className={cx(
        'relative flex min-h-touch w-full items-center gap-3 rounded-button px-3 py-2 text-start text-body transition-colors duration-(--duration-fast)',
        danger
          ? 'text-danger has-[[data-hovered]]:bg-danger-soft has-[[data-pressed]]:bg-danger-soft'
          : 'text-ink has-[[data-hovered]]:bg-surface-muted has-[[data-pressed]]:bg-surface-muted',
        'has-[[data-disabled]]:bg-transparent has-[[data-disabled]]:text-ink-muted',
      )}
    >
      <Icon aria-hidden="true" size={20} strokeWidth={ICON_STROKE} className="shrink-0" />
      <span aria-hidden="true" className="flex min-w-0 flex-col">
        <span>{children}</span>
        {hint === undefined ? null : (
          <span id={hintId} className="text-small text-ink-muted">
            {hint}
          </span>
        )}
      </span>
      <AriaButton
        {...props}
        aria-describedby={hint === undefined ? undefined : hintId}
        className={cx('absolute inset-0 cursor-pointer rounded-button data-[disabled]:cursor-not-allowed', FOCUS_RING)}
      />
    </div>
  )
}
