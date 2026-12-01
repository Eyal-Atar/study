import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { blockName } from '../board/blockName'
import { formatRange } from '../board/time'
import type { Block, TaskKind } from '../board/types'
import { en } from '../i18n/en'
import { makeBlock, makeMe, makePlan, makeToday, renderBoard } from '../test/boardFixtures'
import { createFakeApi } from '../test/fakeApi'
import { KIND_ICON } from '../ui/icons'
import { CalendarBlock } from './CalendarBlock'
import type { CalendarView } from './calendarUrl'

const TZ = 'Asia/Jerusalem'
const TITLE = 'למידה: גרפים ו-BFS'

interface Options {
  view?: CalendarView
  height?: number
  lifted?: boolean
  leaving?: boolean
  reach?: { up: number; down: number }
}

function setup(block: Block, { view = 'week', height = 69, lifted = false, leaving = false, reach }: Options = {}) {
  const onOpen = vi.fn()
  const fake = createFakeApi()
    .on('GET /me', makeMe(TZ))
    .on('GET /today', makeToday([block]))
    .on({ method: 'GET', path: /^\/plan/ }, makePlan([block]))
    .on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, { block: { ...block, status: 'done', state: 'done' }, task_status: 'done' })
  renderBoard(
    <div className="relative">
      <CalendarBlock block={block} tz={TZ} view={view} top={40} height={height} onOpen={onOpen} lifted={lifted} leaving={leaving} {...(reach === undefined ? {} : { reach })} />
    </div>,
    { api: fake.api },
  )
  const el = document.querySelector<HTMLElement>(`[data-block-id="${block.id}"]`)
  if (el === null) throw new Error('the block is not drawn')
  return { el, onOpen, fake }
}

// The frame that holds the block's button, its text and its check, side by side (S29 Task 3): it is placed by
// top and height, and the text and the check are in it.
function frameOf(el: HTMLElement): HTMLElement {
  const frame = el.parentElement
  if (frame === null || !frame.hasAttribute('data-block-frame')) throw new Error('the block has no frame')
  return frame
}

function titleOf(el: HTMLElement): HTMLElement {
  const title = frameOf(el).querySelector<HTMLElement>('[data-user-text]')
  if (title === null) throw new Error('the block has no title')
  return title
}

function labelOf(block: Block, state: string | null): string {
  return en.calendar.grid.blockLabel(
    blockName(block),
    formatRange(block, TZ),
    block.exam_name,
    en.board.kinds[block.task_kind],
    state,
    block.pinned,
  )
}

function soloIcon(kind: TaskKind): string {
  const Icon = KIND_ICON[kind]
  const { container } = render(<Icon size={14} />)
  return container.querySelector('svg')?.innerHTML ?? ''
}

describe('CalendarBlock', () => {
  it('puts the kind icon first in the title row, and the check last in the frame', () => {
    const { el } = setup(makeBlock({ task_title: TITLE }))
    const row = titleOf(el).parentElement
    expect(row?.firstElementChild?.tagName.toLowerCase()).toBe('svg')
    expect(row?.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(row?.children[1]).toBe(titleOf(el))
    // The check is laid over the end of the block, after its text (S29 Task 3: beside the button, not in the row).
    expect(frameOf(el).querySelector('[data-block-body]')?.nextElementSibling).toHaveAttribute('data-check', 'block-1')
  })

  it.each<TaskKind>(['learn', 'practice', 'review', 'simulation', 'simulation_review', 'custom'])(
    'draws the icon of KIND_ICON for %s',
    (kind) => {
      const { el } = setup(makeBlock({ task_kind: kind }))
      const drawn = titleOf(el).parentElement?.firstElementChild?.innerHTML
      expect(drawn).toBe(soloIcon(kind))
      expect(drawn).not.toBe('')
    },
  )

  it('shows a Hebrew title as it is, as user content', () => {
    const { el } = setup(makeBlock({ task_title: TITLE }))
    const title = titleOf(el)
    expect(title).toHaveAttribute('dir', 'auto')
    expect(title.textContent).toBe(TITLE)
  })

  it('is a control named by the function of the texts, with the check beside it and not in it', () => {
    const block = makeBlock({ task_title: TITLE })
    const { el } = setup(block)
    expect(el).toHaveAttribute('role', 'button')
    expect(el).toHaveAttribute('tabindex', '0')
    expect(el).toHaveAttribute('aria-label', labelOf(block, null))
    expect(el).toHaveAttribute('aria-describedby')
    // S29 Task 3: the check is a sibling of the block's button inside the frame, never inside it (axe
    // nested-interactive), and the button holds no visible text that its name would leave out (axe
    // label-content-name-mismatch): what the block shows is drawn beside it, hidden from assistive technology.
    const check = screen.getByRole('button', { name: en.board.completeLabel(blockName(block)) })
    expect(el).not.toContainElement(check)
    expect(check.closest('[role="button"]')).toBeNull()
    expect(el.textContent).toBe('')
    const frame = el.parentElement
    expect(frame).toContainElement(check)
    expect(titleOf(el).closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('the check is reached with Tab after the block, and Space on it marks the block done', async () => {
    const user = userEvent.setup()
    const block = makeBlock()
    const { el, fake, onOpen } = setup(block)
    await user.tab()
    expect(el).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: en.board.completeLabel(blockName(block)) })).toHaveFocus()
    await user.keyboard(' ')
    await waitFor(() => {
      expect(fake.calls('POST', '/blocks/block-1/complete')).toHaveLength(1)
    })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('changes colour and shadow with a transition that reduced motion removes', () => {
    const { el } = setup(makeBlock())
    expect(el).toHaveClass('transition-[color,background-color,border-color,box-shadow]', 'motion-reduce:transition-none')
  })

  it('done: the check is pressed and the name is struck through', () => {
    const block = makeBlock({ status: 'done', state: 'done' })
    const { el } = setup(block)
    expect(within(frameOf(el)).getByRole('button', { name: en.board.uncompleteLabel(blockName(block)) })).toHaveAttribute('aria-pressed', 'true')
    expect(titleOf(el)).toHaveClass('line-through')
    expect(el).toHaveAttribute('aria-label', labelOf(block, en.board.states.done))
  })

  it('overdue: a dashed border and the word', () => {
    const block = makeBlock({ state: 'overdue' })
    const { el } = setup(block)
    expect(el).toHaveClass('border-dashed')
    expect(within(frameOf(el)).getByText(/Overdue/)).toBeInTheDocument()
    expect(el).toHaveAttribute('aria-label', labelOf(block, en.board.states.overdue))
  })

  it('in progress: the word in the meta line and in the name', () => {
    const block = makeBlock({ state: 'in_progress' })
    const { el } = setup(block)
    expect(within(frameOf(el)).getByText(/Now/)).toBeInTheDocument()
    expect(el).not.toHaveClass('border-dashed')
    expect(el).toHaveAttribute('aria-label', labelOf(block, en.board.states.in_progress))
  })

  it('locked: the word in the accessible name; in the day also in the meta line', () => {
    const { el } = setup(makeBlock({ pinned: true }), { view: 'day' })
    expect(el.getAttribute('aria-label')).toMatch(/, locked$/)
    expect(within(frameOf(el)).getByText(/, locked$/)).toBeInTheDocument()
  })

  it('locked in the week: the lock is an icon beside the hours, and the word is in the name', () => {
    const plain = setup(makeBlock())
    const icons = frameOf(plain.el).querySelectorAll('svg').length
    cleanup()
    const { el } = setup(makeBlock({ pinned: true }))
    expect(el.getAttribute('aria-label')).toMatch(/, locked$/)
    expect(frameOf(el).querySelectorAll('svg')).toHaveLength(icons + 1)
    expect(within(frameOf(el)).getByText('14:00–15:00')).toBeInTheDocument()
  })

  it('in the week the state takes the place of the hours; in the day both show', () => {
    const week = setup(makeBlock({ state: 'overdue' }))
    expect(within(frameOf(week.el)).getByText('Overdue')).toBeInTheDocument()
    expect(within(frameOf(week.el)).queryByText(/14:00/)).not.toBeInTheDocument()
    cleanup()
    const day = setup(makeBlock({ state: 'overdue' }), { view: 'day' })
    expect(within(frameOf(day.el)).getByText(`${en.calendar.grid.meta(en.board.kinds.learn, '14:00–15:00')}${en.calendar.grid.metaState('Overdue')}`)).toBeInTheDocument()
  })

  it('week: one title line that truncates, never two lines broken inside a word (S58)', () => {
    const { el } = setup(makeBlock({ task_title: 'Introduction to probability: conditional expectation and variance' }), { height: 69 })
    expect(titleOf(el)).toHaveClass('user-text-truncate')
    expect(titleOf(el)).not.toHaveClass('calendar-title-2')
    expect(frameOf(el).querySelector('.calendar-title-2')).toBeNull()
  })

  it('week, 69px: one title line and the hours', () => {
    const { el } = setup(makeBlock(), { height: 69 })
    expect(titleOf(el)).toHaveClass('user-text-truncate')
    expect(within(frameOf(el)).getByText('14:00–15:00')).toBeInTheDocument()
  })

  it('week, 33px (45 minutes): the hours show', () => {
    const { el } = setup(makeBlock(), { height: 33 })
    expect(titleOf(el)).toHaveClass('user-text-truncate')
    expect(within(frameOf(el)).getByText('14:00–15:00')).toBeInTheDocument()
  })

  it('week, 31px: one title line, centred, and the hours only in the name', () => {
    const block = makeBlock()
    const { el } = setup(block, { height: 31 })
    expect(titleOf(el)).toHaveClass('user-text-truncate')
    expect(within(frameOf(el)).queryByText(/14:00/)).not.toBeInTheDocument()
    expect(el.getAttribute('aria-label')).toContain('14:00–15:00')
  })

  it('day, 45px: one title line, and the kind with the hours', () => {
    const { el } = setup(makeBlock(), { view: 'day', height: 45 })
    expect(titleOf(el)).toHaveClass('user-text-truncate')
    expect(within(frameOf(el)).getByText(en.calendar.grid.meta(en.board.kinds.learn, '14:00–15:00'))).toBeInTheDocument()
  })

  // S29 Task 12, WCAG 1.4.4: at 200% text the lines of a block grow with the text and never overlap. The
  // line heights are in rem (the same 15px and 18px at 100%), and the meta line is hidden by a container
  // query when the body has no room for it (calendar.css), where at 100% it would show anyway.
  it('the line heights follow the text size, and the meta line can be hidden when it has no room', () => {
    for (const view of ['week', 'day'] as const) {
      cleanup()
      const { el } = setup(makeBlock(), { view, height: 69 })
      const frame = frameOf(el)
      expect(frame.outerHTML).not.toMatch(/leading-\[\d+px\]/)
      const body = frame.querySelector('[data-block-body]')
      const meta = frame.querySelector('[data-block-meta]')
      expect(body).not.toBeNull()
      expect(meta).not.toBeNull()
      expect(meta?.textContent).toContain('14:00–15:00')
    }
    const css = readFileSync(join(process.cwd(), 'src', 'calendar', 'calendar.css'), 'utf8')
    expect(css).toMatch(/\[data-block-body\][^{]*\{[^}]*container-type:\s*size/)
    expect(css).toMatch(/@container \(height < calc\(1\.9375rem - 3px\)\)\s*\{[^}]*\[data-block-meta\][^{]*\{[^}]*display:\s*none/)
  })

  it('week, 45px: a block in progress says Now in place of the hours', () => {
    const { el } = setup(makeBlock({ state: 'in_progress' }), { height: 45 })
    expect(within(frameOf(el)).getByText('Now')).toBeInTheDocument()
  })

  // The check's reach past the block's outer edges, read from the variables the block sets.
  function checkBox(el: HTMLElement): { up: number; down: number; height: number } {
    const up = -parseFloat(frameOf(el).style.getPropertyValue('--check-top')) - 1
    const down = -parseFloat(frameOf(el).style.getPropertyValue('--check-bottom')) - 1
    return { up, down, height: parseFloat(frameOf(el).style.height) + up + down }
  }

  it('a short block alone: the check is 44px high, centred on the block (S58)', () => {
    const { el } = setup(makeBlock(), { height: 31 })
    // The block no longer clips, so the check can reach past its edges; an inner box clips the text.
    expect(el).not.toHaveClass('overflow-hidden')
    expect(frameOf(el).querySelector('[data-block-body]')).toHaveClass('overflow-hidden')
    const check = frameOf(el).querySelector('[data-check]')
    expect(check).toHaveClass('top-(--check-top)', 'bottom-(--check-bottom)', 'z-[2]', 'end-0')
    expect(check).not.toHaveClass('inset-y-0')
    expect(checkBox(el)).toEqual({ up: 6.5, down: 6.5, height: 44 })
    expect(frameOf(el)).toHaveClass('z-[1]')
  })

  it('a short block between neighbours: the check reaches only as far as it is given', () => {
    const { el } = setup(makeBlock(), { height: 21, reach: { up: 1.5, down: 1.5 } })
    expect(checkBox(el)).toEqual({ up: 1.5, down: 1.5, height: 24 })
  })

  it('a short block with room on one side only: the check takes it there', () => {
    const { el } = setup(makeBlock(), { height: 21, reach: { up: 1.5, down: 100 } })
    expect(checkBox(el)).toEqual({ up: 1.5, down: 21.5, height: 44 })
  })

  it('45px, under CHECK_FITS (46): the check is placed past the borders, 45px high', () => {
    const { el } = setup(makeBlock(), { height: 45 })
    const check = frameOf(el).querySelector('[data-check]')
    expect(check).toHaveClass('top-(--check-top)', 'bottom-(--check-bottom)')
    expect(check).not.toHaveClass('inset-y-0')
    expect(checkBox(el)).toEqual({ up: 0, down: 0, height: 45 })
    expect(frameOf(el)).toHaveClass('z-[1]')
  })

  it('46px, CHECK_FITS: the check fills the block inside its borders', () => {
    const { el } = setup(makeBlock(), { height: 46 })
    const check = frameOf(el).querySelector('[data-check]')
    expect(check).toHaveClass('inset-y-0', 'end-0')
    expect(check).not.toHaveClass('top-(--check-top)')
    expect(frameOf(el)).toHaveClass('z-[1]')
  })

  it('the focus ring of the check is drawn inside it', () => {
    const { el } = setup(makeBlock())
    expect(frameOf(el).querySelector('[data-check]')).toHaveClass('data-[focus-visible]:ring-inset', 'data-[focus-visible]:ring-offset-0')
  })

  it('a click on the check completes the block and does not open it', async () => {
    const user = userEvent.setup()
    const block = makeBlock()
    const { el, onOpen, fake } = setup(block)
    await user.click(within(frameOf(el)).getByRole('button', { name: en.board.completeLabel(blockName(block)) }))
    await waitFor(() => {
      expect(fake.calls('POST', '/blocks/block-1/complete')).toHaveLength(1)
    })
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('Enter and Space on the check do not open the block', async () => {
    const user = userEvent.setup()
    const block = makeBlock()
    const { el, onOpen } = setup(block)
    within(frameOf(el))
      .getByRole('button', { name: en.board.completeLabel(blockName(block)) })
      .focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('a click, Enter and Space on the block open it', async () => {
    const user = userEvent.setup()
    const block = makeBlock()
    const { el, onOpen } = setup(block)
    // The text lets the pointer through to the button under it; jsdom has no layout, so the click is on the button.
    expect(titleOf(el).closest('.pointer-events-none')).not.toBeNull()
    await user.click(el)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenLastCalledWith(block)
    el.focus()
    await user.keyboard('{Enter}')
    expect(onOpen).toHaveBeenCalledTimes(2)
    await user.keyboard(' ')
    expect(onOpen).toHaveBeenCalledTimes(3)
  })

  it('leaving: a dashed border and the words', () => {
    const { el } = setup(makeBlock(), { leaving: true })
    expect(el).toHaveClass('border-dashed')
    expect(within(frameOf(el)).getByText('Will move')).toBeInTheDocument()
  })

  it('leaving in a short week block: the words take the second line', () => {
    const { el } = setup(makeBlock(), { leaving: true, height: 45 })
    expect(within(frameOf(el)).getByText('Will move')).toBeInTheDocument()
    expect(titleOf(el)).toHaveClass('user-text-truncate')
  })

  it('lifted is marked on the block', () => {
    const { el } = setup(makeBlock(), { lifted: true })
    expect(el).toHaveAttribute('data-lifted')
    expect(el).toHaveClass('shadow-lift')
  })

  it('is placed by top and height, and has no transparency', () => {
    const { el } = setup(makeBlock(), { height: 45 })
    expect(frameOf(el).style.top).toBe('40px')
    expect(frameOf(el).style.height).toBe('45px')
    expect(el.outerHTML).not.toMatch(/opacity-|dir="ltr"/)
  })

  it('names a part of a split task', () => {
    const block = makeBlock({ part_index: 2, part_count: 3 })
    const { el } = setup(block)
    expect(el).toHaveAttribute('aria-label', labelOf(block, null))
    expect(el.getAttribute('aria-label')).toContain(en.board.part(2, 3))
  })

  it('the check is disabled while an action on the block runs', async () => {
    const user = userEvent.setup()
    const block = makeBlock()
    const { el, fake } = setup(block)
    fake.on({ method: 'POST', path: /^\/blocks\/[^/]+\/complete$/ }, () => new Promise(() => undefined))
    const check = screen.getByRole('button', { name: en.board.completeLabel(blockName(block)) })
    await user.click(check)
    await waitFor(() => {
      expect(frameOf(el).querySelector('[data-check]')).toBeDisabled()
    })
  })

  describe('documented touch-target exceptions of design-language section 12 (S58)', () => {
    it('a block lower than 44px is marked short-block', () => {
      expect(setup(makeBlock(), { height: 33 }).el).toHaveAttribute('data-touch-exception', 'short-block')
    })

    it('a 44px block is not marked', () => {
      expect(setup(makeBlock(), { height: 44 }).el).not.toHaveAttribute('data-touch-exception')
    })

    it('the check of a short block between neighbours, lower than 44px, is marked block-check-reach', () => {
      const { el } = setup(makeBlock(), { height: 21, reach: { up: 1.5, down: 1.5 } })
      expect(frameOf(el).querySelector('[data-check]')).toHaveAttribute('data-touch-exception', 'block-check-reach')
    })

    it('the check of a short block with room to reach 44px is not marked', () => {
      const { el } = setup(makeBlock(), { height: 21, reach: { up: 1.5, down: 100 } })
      expect(frameOf(el).querySelector('[data-check]')).not.toHaveAttribute('data-touch-exception')
    })
  })
})
