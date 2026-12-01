import { useRef, type CSSProperties, type DOMAttributes, type KeyboardEvent } from 'react'
import { useBlockActions } from '../board/actions'
import { blockName } from '../board/blockName'
import { formatRange } from '../board/time'
import type { Block } from '../board/types'
import { noteXpOrigin } from '../board/xpEvents'
import { en } from '../i18n/en'
import { BlockCheck } from '../ui/BlockCheck'
import { examColor } from '../ui/examColor'
import { KIND_ICON, Lock, MoveVertical } from '../ui/icons'
import { cx, FOCUS_RING_NATIVE } from '../ui/styles'
import { UserText } from '../ui/UserText'
import type { CalendarView } from './calendarUrl'
import { CHECK_PX, checkReach, titleLines, type CheckReach } from './geometry'

// The one element of the grid that holds the keyboard instructions; every block points at it.
export const GRID_INSTRUCTIONS_ID = 'calendar-grid-instructions'

// The week is narrow and dense, the day is wide: the sizes of the prototype's .blk and .ph .blk.
// `title` keeps the name clear of the check's square. In the week it keeps only the square clear,
// since a column is about 130px wide; in the day it keeps the whole 44px of the check clear.
// Sizes are the text scale; the line heights are fixed to the 48/64px hour grid, in rem so that they grow
// with bigger text and the lines never overlap (S29 Task 12: 15px and 18px at 16px), and `metaLine` is
// the meta's line height in numbers, for placing the check's square. `squareTop` is where the square
// sits under the top of a block that has its padding: on the title's line.
const LOOK = {
  week: {
    text: 'text-caption leading-[0.9375rem]',
    meta: 'text-caption leading-[0.9375rem]',
    metaLine: 15,
    icon: 14,
    indent: 'ps-[19px]',
    gutter: 'w-[14px]',
    title: 'pe-[27px]',
    square: '[&>span]:me-[6px]',
    squareTop: 3,
    // Under this height the title, the time and the padding do not fit (2 + 4 + 15 + 2 + 15 + 4): the
    // lines are stacked without padding and centred, and one line alone is centred too (S58).
    compact: 42,
  },
  day: {
    text: 'text-small leading-[1.125rem]',
    meta: 'text-caption leading-[0.9375rem]',
    metaLine: 15,
    icon: 16,
    indent: 'ps-[21px]',
    gutter: 'w-[16px]',
    title: 'pe-[44px]',
    square: '[&>span]:me-[8px]',
    squareTop: 4,
    // Under this height a line of text and the padding do not fit: the line is centred instead.
    compact: 27,
  },
} as const

// The block's 1px border, top and bottom: what is placed inside it is placed in the height less these.
const BORDERS = 2
// The check is 44px high (design language 5.8). A block lower than that, with its borders, cannot hold
// it inside them: the check then reaches past the block's edges, into the free space around it (S58, C8).
const CHECK_FITS = CHECK_PX + BORDERS
const UNBOUNDED: CheckReach = { up: Infinity, down: Infinity }

// Where the check's square goes, from the top of the check: on the title's line. `checkTop` is where the
// check starts, from the top of the block's padding box. A number and not a class, because it moves with
// every height.
function squareTop(look: (typeof LOOK)[CalendarView], inner: number, checkTop: number, compact: boolean, meta: boolean): number {
  // A centred block centres its lines: the title is half a meta line above the middle.
  const square = compact ? inner / 2 - (meta ? look.metaLine / 2 : 0) - 8 : look.squareTop
  return square - checkTop
}

const STATE_TEXT = {
  in_progress: en.board.states.in_progress,
  overdue: en.board.states.overdue,
  done: en.board.states.done,
} as const

function stateOf(block: Block): string | null {
  return block.state === 'in_progress' || block.state === 'overdue' || block.state === 'done' ? STATE_TEXT[block.state] : null
}

// The gestures of the grid (Task 8, useBlockDrag and useSwipe), laid on the block by TimeGrid.
export type BlockGestures = Pick<
  DOMAttributes<HTMLDivElement>,
  'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture' | 'onKeyDown' | 'onBlur'
>

export interface CalendarBlockProps {
  block: Block
  tz: string
  view: CalendarView
  top: number
  height: number
  onOpen: (block: Block) => void
  // Held by a drag: raised above the grid.
  lifted?: boolean
  // About to be moved by a change that is still a preview (new busy time over it).
  leaving?: boolean
  style?: CSSProperties
  gestures?: BlockGestures | undefined
  // Without a network (S38): the check is disabled.
  readOnly?: boolean
  // The free space past the block's edges that a short block's check may take (TimeGrid). Without it,
  // a block alone: the check is 44px, centred.
  reach?: CheckReach | undefined
}

// A study block on the grid (decision 4, audit guideline 13): the colour says which exam, the icon
// at the start says which kind of work, and the check at the end marks it done. Nothing is
// transparent: a done block is muted and struck through, an overdue one is outlined in dashes.
//
// Three layers in one positioned frame (S29 Task 3): the block itself, a div with role="button" that draws
// the box (its fill, border and stripe) and takes the press, the keys and the gestures; over it the text,
// hidden from assistive technology (the button's name says all of it) and letting the pointer through;
// and the check, a sibling of the button and never inside it. Inside, it would be a control in a control,
// since the children of a button are presentational (axe nested-interactive); and the text inside would be
// visible text that the name does not hold in one piece (axe label-content-name-mismatch). The text and
// the check sit in a layer with the box's borders, so they are placed in its padding box as before.
export function CalendarBlock({ block, tz, view, top, height, onOpen, lifted = false, leaving = false, style, gestures, readOnly = false, reach = UNBOUNDED }: CalendarBlockProps) {
  const actions = useBlockActions()
  const frameRef = useRef<HTMLDivElement>(null)
  const color = examColor(block.exam_color_index)
  const look = LOOK[view]
  const name = blockName(block)
  const range = formatRange(block, tz)
  const done = block.status === 'done'
  const overdue = block.state === 'overdue'
  const state = stateOf(block)
  const KindIcon = KIND_ICON[block.task_kind]

  // "Will move" takes the meta line (38px in the day, 32px in the week).
  const showMeta = titleLines(height, view).meta
  const compact = height < look.compact
  const checkFits = height >= CHECK_FITS
  // A short block's check is placed from the outer edges, past the 1px borders, as far as `reach` lets it.
  const past = checkReach(height, reach)
  const checkTop = checkFits ? 0 : -(1 + past.up)
  // Documented exceptions to the 44px target (design-language section 12): the body of a block lower
  // than 44px (its actions are in its sheet and on the keyboard), and a check its neighbours keep under 44px.
  const shortBody = height < CHECK_PX
  const checkShort = !checkFits && height + past.up + past.down < CHECK_PX
  const checkVars = {
    '--check-square': `${String(squareTop(look, height - BORDERS, checkTop, compact, showMeta))}px`,
    ...(checkFits ? {} : { '--check-top': `${String(checkTop)}px`, '--check-bottom': `${String(-(1 + past.down))}px` }),
  }

  // The day has room for the kind, the hours, the state and the lock in words. A week's column
  // does not: there the state takes the place of the hours, which the block's position already
  // says, and the lock is its icon alone. The accessible name carries all of it either way.
  const stateWord = block.state === 'in_progress' ? STATE_TEXT.in_progress : overdue ? STATE_TEXT.overdue : null
  const metaText = leaving
    ? en.calendar.grid.ghostLeaving
    : view === 'day'
      ? en.calendar.grid.meta(en.board.kinds[block.task_kind], range) +
        (stateWord === null ? '' : en.calendar.grid.metaState(stateWord)) +
        (block.pinned ? en.calendar.grid.metaLocked : '')
      : (stateWord ?? range)
  const MetaIcon = leaving ? MoveVertical : block.pinned ? Lock : null

  const titleLook = cx('flex-1', done ? 'font-normal text-ink-muted line-through' : 'font-semibold text-ink')

  function open() {
    onOpen(block)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // A key the move took (an arrow, or Enter while moving) is not a press on the block.
    gestures?.onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onOpen(block)
  }

  return (
    <div
      ref={frameRef}
      data-block-frame=""
      style={{ top, height, ...checkVars, ...style }}
      className={cx(
        'absolute inset-x-[3px] select-none',
        // The colour of the exam is the frame's currentColor: the stripe, the icon and the check's square.
        color.text,
        // A leaving block lies under the ghost of what pushes it out, so it is raised above the ghosts.
        // A short block is not raised: its check reaches only into free space, over no other item.
        lifted ? 'z-10' : leaving ? 'z-30' : 'z-[1]',
      )}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={en.calendar.grid.blockLabel(name, range, block.exam_name, en.board.kinds[block.task_kind], state, block.pinned)}
        aria-describedby={GRID_INSTRUCTIONS_ID}
        data-block-id={block.id}
        {...(shortBody ? { 'data-touch-exception': 'short-block' } : {})}
        {...(lifted ? { 'data-lifted': '' } : {})}
        {...gestures}
        onClick={open}
        onKeyDown={onKeyDown}
        className={cx(
          // pan-y: a finger scrolls the day over a block, and a sideways one is the block's (Task 8).
          'calendar-block absolute inset-0 cursor-pointer touch-pan-y rounded-[10px] border border-s-4 border-s-current',
          'transition-[color,background-color,border-color,box-shadow] duration-(--duration-base) motion-reduce:transition-none',
          look.text,
          done ? 'bg-surface-muted' : overdue ? 'bg-surface' : color.soft,
          leaving ? color.borderStrong : done ? 'border-line' : color.line,
          (leaving || overdue) && 'border-dashed',
          lifted && 'shadow-lift',
          FOCUS_RING_NATIVE,
        )}
      />
      {/* The box's borders, transparent, so the text and the check are placed in its padding box. */}
      <div className={cx('pointer-events-none absolute inset-0 border border-s-4 border-transparent ps-[7px] pe-0', look.text)}>
        {/* Not positioned: the check's place is the layer, so the body clips the text and not the check. */}
        <div data-block-body="" aria-hidden="true" className={cx('h-full overflow-hidden', compact ? 'flex flex-col justify-center py-0' : 'py-1')}>
          <div className={cx('flex items-start gap-[5px]', look.title)}>
            <KindIcon size={look.icon} aria-hidden className="shrink-0" />
            {/* One line in the day and in the week, cut at its end (S58: two lines broke words). */}
            <UserText truncate className={titleLook}>
              {block.task_title}
            </UserText>
          </div>
          {showMeta ? (
            <div data-block-meta="" className={cx('flex items-center gap-[5px]', !compact && 'mt-0.5', look.meta, done ? 'text-ink-muted' : 'text-ink', MetaIcon === null && look.indent)}>
              {MetaIcon === null ? null : (
                <span className={cx('flex shrink-0 justify-center', look.gutter)}>
                  <MetaIcon size={14} aria-hidden />
                </span>
              )}
              <span className="min-w-0 flex-1 truncate tabular-nums">{metaText}</span>
            </div>
          ) : null}
        </div>
        {/* Laid over the end of the block, beside its button: 44px wide, as high as the block, and on
            a shorter block 44px high where the free space around it allows. The square stays on the
            title's line. */}
        <BlockCheck
          isDone={done}
          onChange={(next) => {
            if (next) {
              // The XP chip rises from this box, not from another of the same block (S29 Task 12).
              const box = frameRef.current?.querySelector('[data-check]') ?? null
              if (box !== null) noteXpOrigin(block.id, box)
              actions.complete(block)
            } else actions.uncomplete(block)
          }}
          aria-label={done ? en.board.uncompleteLabel(name) : en.board.completeLabel(name)}
          isDisabled={readOnly || actions.pending(block.id)}
          dataId={block.id}
          touchException={checkShort ? 'block-check-reach' : undefined}
          className={cx(
            'pointer-events-auto absolute end-0 z-[2] [&>span]:ms-auto [&>span]:mt-(--check-square) [&>span]:self-start',
            checkFits ? 'inset-y-0' : 'top-(--check-top) bottom-(--check-bottom)',
            // Drawn inside the check, which lies over the block's border and the gaps beside it.
            'data-[focus-visible]:ring-inset data-[focus-visible]:ring-offset-0',
            look.square,
          )}
        />
      </div>
    </div>
  )
}
