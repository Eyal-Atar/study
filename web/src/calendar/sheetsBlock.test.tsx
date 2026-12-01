import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { onlineManager } from '@tanstack/react-query'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Block } from '../board/types'
import { codeText } from '../i18n/codes'
import { en } from '../i18n/en'
import { blockName } from '../board/blockName'
import { USER_ID, makeBlock, makeMe, makePlan, makeToday, renderBoard } from '../test/boardFixtures'
import { createFakeApi, problem } from '../test/fakeApi'
import { BUTTON_REST } from '../ui/styles'
import { focusPath, focusStorageKey, type FocusSession } from '../session/focusSession'
import { BlockActionsSheet } from './BlockActionsSheet'
import { DeferSheet } from './DeferSheet'
import type { Ghost } from './ghost'

const TZ = 'Asia/Jerusalem'
const TITLE = 'פרק 3: גרפים'
const TODAY = '2026-11-16'

function fakeFor(block: Block) {
  return createFakeApi()
    .on('GET /me', makeMe())
    .on('GET /today', makeToday([block]))
    .on({ method: 'GET', path: /^\/plan/ }, makePlan([block]))
    .on(`POST /blocks/${block.id}/complete`, { block, xp_awarded: 0, xp_total: 0, level: 1 })
}

function setupActions(block: Block, { today = TODAY, now = Date.now() }: { today?: string; now?: number } = {}) {
  const fake = fakeFor(block)
  const onClose = vi.fn()
  const onDefer = vi.fn()
  const { router } = renderBoard(<BlockActionsSheet block={block} tz={TZ} today={today} now={now} onClose={onClose} onDefer={onDefer} />, {
    api: fake.api,
  })
  return { fake, onClose, onDefer, router }
}

function setupDefer(block: Block, extra?: (fake: ReturnType<typeof createFakeApi>) => void) {
  const fake = fakeFor(block)
  extra?.(fake)
  const onClose = vi.fn()
  const onPreview = vi.fn<(ghosts: Ghost[]) => void>()
  renderBoard(<DeferSheet block={block} tz={TZ} today={TODAY} onClose={onClose} onPreview={onPreview} />, { api: fake.api })
  return { fake, onClose, onPreview }
}

function buttonNames(): (string | null)[] {
  return screen
    .getAllByRole('button')
    .map((b) => b.getAttribute('aria-label') ?? b.textContent)
}

describe('BlockActionsSheet', () => {
  it('shows the five buttons of an upcoming block, named from the en functions', async () => {
    const block = makeBlock()
    setupActions(block)
    const name = blockName(block)
    await screen.findByRole('dialog', { name: en.calendar.sheets.actions.title })
    const names = buttonNames()
    for (const expected of [
      en.board.completeLabel(name),
      en.board.deferLabel(name),
      en.move.moveLabel(name),
      en.board.pinLabel(name),
      en.review.skipLabel(name),
    ]) {
      expect(names).toContain(expected)
    }
    expect(screen.getByText(en.calendar.sheets.actions.skipHint)).toBeInTheDocument()
  })

  it('puts the task name in data-user-text', async () => {
    setupActions(makeBlock())
    await screen.findByRole('dialog')
    const marked = document.querySelectorAll('[data-user-text]')
    expect([...marked].some((el) => el.textContent === TITLE)).toBe(true)
  })

  it('offers only uncomplete for a done block', async () => {
    const block = makeBlock({ state: 'done', status: 'done' })
    setupActions(block)
    await screen.findByRole('dialog')
    const names = buttonNames()
    expect(names).toContain(en.board.uncompleteLabel(blockName(block)))
    expect(names).not.toContain(en.board.completeLabel(blockName(block)))
    expect(names).not.toContain(en.board.deferLabel(blockName(block)))
    expect(names).not.toContain(en.review.skipLabel(blockName(block)))
  })

  it('has no Move for an overdue block', async () => {
    const block = makeBlock({ state: 'overdue' })
    setupActions(block)
    await screen.findByRole('dialog')
    expect(buttonNames()).not.toContain(en.move.moveLabel(blockName(block)))
  })

  it('Done posts the complete request and closes', async () => {
    const block = makeBlock()
    const { fake, onClose } = setupActions(block)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.board.completeLabel(blockName(block)) }))
    await waitFor(() => {
      expect(fake.calls('POST', `/blocks/${block.id}/complete`)).toHaveLength(1)
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('Move opens the move dialog', async () => {
    const block = makeBlock()
    const { fake } = setupActions(block)
    fake.on(`GET /blocks/${block.id}/slots`, { study_date: TODAY, day_starts_at: null, day_ends_at: null, slots: [] })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.move.moveLabel(blockName(block)) }))
    expect(await screen.findByRole('dialog', { name: en.move.dialogTitle(TITLE) })).toBeInTheDocument()
  })

  it('Defer calls onDefer', async () => {
    const block = makeBlock()
    const { onDefer } = setupActions(block)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.board.deferLabel(blockName(block)) }))
    expect(onDefer).toHaveBeenCalledWith(block)
  })

  it('Skip posts the skip request', async () => {
    const block = makeBlock()
    const { fake } = setupActions(block)
    fake.on(`POST /blocks/${block.id}/skip`, { task_status: 'skipped', version_id: null })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.review.skipLabel(blockName(block)) }))
    await waitFor(() => {
      expect(fake.calls('POST', `/blocks/${block.id}/skip`)).toHaveLength(1)
    })
  })
})

const SLOTS = {
  study_date: TODAY,
  day_starts_at: '2026-11-16T05:00:00Z',
  day_ends_at: '2026-11-16T21:00:00Z',
  slots: ['2026-11-16T12:00:00Z', '2026-11-16T12:15:00Z'],
}

describe('DeferSheet', () => {
  it('asks the question as its title', async () => {
    setupDefer(makeBlock())
    expect(await screen.findByRole('dialog', { name: en.calendar.sheets.defer.title })).toBeInTheDocument()
  })

  it('Tomorrow posts { to: tomorrow } and closes after the answer', async () => {
    const block = makeBlock()
    const { fake, onClose } = setupDefer(block, (f) => {
      f.on(`POST /blocks/${block.id}/defer`, { blocks: [block], version_id: null, placed_task_ids: [] })
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.tomorrow }))
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled()
    })
    expect(fake.calls('POST', `/blocks/${block.id}/defer`)[0]?.body).toEqual({ to: 'tomorrow' })
  })

  it('Next free spot posts { to: next }', async () => {
    const block = makeBlock()
    const { fake } = setupDefer(block, (f) => {
      f.on(`POST /blocks/${block.id}/defer`, { blocks: [block], version_id: null, placed_task_ids: [] })
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.next }))
    await waitFor(() => {
      expect(fake.calls('POST', `/blocks/${block.id}/defer`)).toHaveLength(1)
    })
    expect(fake.calls('POST', `/blocks/${block.id}/defer`)[0]?.body).toEqual({ to: 'next' })
  })

  it('Pick a time loads the slots, previews the choice and sends { to: at }', async () => {
    const block = makeBlock()
    const { fake, onPreview } = setupDefer(block, (f) => {
      f.on(`GET /blocks/${block.id}/slots?date=${TODAY}`, SLOTS)
      f.on(`POST /blocks/${block.id}/defer`, { blocks: [block], version_id: null, placed_task_ids: [] })
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.pick }))
    const grid = await screen.findByRole('listbox', { name: en.calendar.sheets.defer.slots })
    await user.click(within(grid).getByRole('option', { name: '14:15' }))
    const confirm = await screen.findByRole('button', { name: en.calendar.sheets.defer.confirmAt('14:15') })
    const ghosts = onPreview.mock.calls.at(-1)?.[0]
    expect(ghosts).toHaveLength(1)
    expect(ghosts?.[0]?.startMin).toBe(855)
    await user.click(confirm)
    await waitFor(() => {
      expect(fake.calls('POST', `/blocks/${block.id}/defer`)).toHaveLength(1)
    })
    expect(fake.calls('POST', `/blocks/${block.id}/defer`)[0]?.body).toEqual({ to: 'at', starts_at: '2026-11-16T12:15:00Z' })
  })

  it('shows slot_busy inside the sheet, with no toast, and stays open', async () => {
    const block = makeBlock()
    const { onClose } = setupDefer(block, (f) => {
      f.on(`GET /blocks/${block.id}/slots?date=${TODAY}`, SLOTS)
      f.on(`POST /blocks/${block.id}/defer`, problem(409, 'slot_busy'))
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.pick }))
    const grid = await screen.findByRole('listbox', { name: en.calendar.sheets.defer.slots })
    await user.click(within(grid).getByRole('option', { name: '14:15' }))
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.confirmAt('14:15') }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(codeText('slot_busy'))).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: en.common.notifications })?.textContent ?? '').not.toContain(codeText('slot_busy'))
    expect(onClose).not.toHaveBeenCalled()
  })

  // S29 Task 12: the spot was taken in the meantime. The old list and the old choice are gone: the slots
  // are asked again, the new ones are shown, none of them is chosen, and the code's message stays.
  it('after slot_busy the slots are asked again, the new list is shown and nothing is chosen', async () => {
    const block = makeBlock()
    const fresh = { ...SLOTS, slots: ['2026-11-16T13:00:00Z', '2026-11-16T13:30:00Z'] }
    let posted = false
    const { onPreview } = setupDefer(block, (f) => {
      f.on(`GET /blocks/${block.id}/slots?date=${TODAY}`, () => (posted ? fresh : SLOTS))
      f.on(`POST /blocks/${block.id}/defer`, () => {
        posted = true
        return problem(409, 'slot_busy')
      })
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.pick }))
    const grid = await screen.findByRole('listbox', { name: en.calendar.sheets.defer.slots })
    await user.click(within(grid).getByRole('option', { name: '14:15' }))
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.confirmAt('14:15') }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(codeText('slot_busy'))).toBeInTheDocument()
    const updated = await within(dialog).findByRole('option', { name: '15:00' })
    expect(within(dialog).queryByRole('option', { name: '14:15' })).not.toBeInTheDocument()
    expect(within(dialog).getAllByRole('option').filter((o) => o.getAttribute('aria-selected') === 'true')).toEqual([])
    expect(updated).toHaveAttribute('aria-selected', 'false')
    expect(within(dialog).queryByRole('button', { name: /^Defer to/ })).not.toBeInTheDocument()
    expect(within(dialog).getByText(codeText('slot_busy'))).toBeInTheDocument()
    // The preview of the old choice is cleared from the grid.
    expect(onPreview).toHaveBeenLastCalledWith([])
  })

  // S32 final review, M1: a refusal that comes after the sheet is gone is not silent, and closes nothing.
  it('a slot_busy answered after the sheet is gone is a toast, and onClose is not called', async () => {
    const block = makeBlock()
    const fake = fakeFor(block)
    fake.on(`GET /blocks/${block.id}/slots?date=${TODAY}`, SLOTS)
    let reject!: (error: unknown) => void
    fake.on(`POST /blocks/${block.id}/defer`, () => new Promise((_, rej) => { reject = rej }))
    const onClose = vi.fn()
    function Harness() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <button type="button" onClick={() => { setOpen(false) }}>hide</button>
          {open ? <DeferSheet block={block} tz={TZ} today={TODAY} onClose={onClose} onPreview={vi.fn()} /> : null}
        </>
      )
    }
    renderBoard(<Harness />, { api: fake.api })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.pick }))
    const grid = await screen.findByRole('listbox', { name: en.calendar.sheets.defer.slots })
    await user.click(within(grid).getByRole('option', { name: '14:15' }))
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.confirmAt('14:15') }))
    await waitFor(() => {
      expect(fake.calls('POST', `/blocks/${block.id}/defer`)).toHaveLength(1)
    })
    // The dialog makes the rest of the page inert, so the press goes in as a plain event.
    fireEvent.click(screen.getByRole('button', { name: 'hide', hidden: true }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    reject(problem(409, 'slot_busy'))
    const region = await screen.findByRole('region', { name: en.common.notifications })
    expect(await within(region).findByText(codeText('slot_busy'))).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes on placement_failed', async () => {
    const block = makeBlock()
    const { onClose } = setupDefer(block, (f) => {
      f.on(`POST /blocks/${block.id}/defer`, problem(409, 'placement_failed', { reason: 'no_room' }))
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: en.calendar.sheets.defer.next }))
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled()
    })
  })

  it('Skip shows its hint and skips the task', async () => {
    const block = makeBlock()
    const { fake } = setupDefer(block, (f) => {
      f.on(`POST /blocks/${block.id}/skip`, { task_status: 'skipped', version_id: null })
    })
    const user = userEvent.setup()
    const skip = await screen.findByRole('button', { name: en.calendar.sheets.defer.skip })
    // On the button, as in the prototype (s3-02), and its description. Drawn over the button and not inside it
    // (S29 Task 3): the button's own visible text would be more than its name (axe label-content-name-mismatch).
    const frame = skip.closest<HTMLElement>('[data-skip-button]')
    if (frame === null) throw new Error('no Skip frame')
    expect(within(frame).getByText(en.calendar.sheets.actions.skipHint)).toBeInTheDocument()
    expect(within(skip).queryByText(en.calendar.sheets.actions.skipHint)).not.toBeInTheDocument()
    expect(skip).toHaveAccessibleDescription(en.calendar.sheets.actions.skipHint)
    await user.click(skip)
    await waitFor(() => {
      expect(fake.calls('POST', `/blocks/${block.id}/skip`)).toHaveLength(1)
    })
  })

  it('Escape clears the preview and closes', async () => {
    const { onClose, onPreview } = setupDefer(makeBlock())
    const user = userEvent.setup()
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled()
    })
    expect(onPreview).toHaveBeenLastCalledWith([])
  })
})

// Start now, Just 5 minutes and Back to focus (S42 Task 5). The block is 14:00-15:00 in Jerusalem.
describe('BlockActionsSheet, focus', () => {
  const START = Date.parse('2026-11-16T12:00:00Z')
  const BEFORE = Date.parse('2026-11-16T09:00:00Z')

  afterEach(() => {
    vi.useRealTimers()
    window.localStorage.clear()
  })

  function freeze(now: number) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(now)
    window.localStorage.clear()
  }

  function stored(): FocusSession | null {
    const raw = window.localStorage.getItem(focusStorageKey(USER_ID))
    return raw === null ? null : (JSON.parse(raw) as FocusSession)
  }

  // Every class of the primary look, not one token the looks may share.
  function isPrimary(button: HTMLElement) {
    const classes = button.className.split(/\s+/)
    return BUTTON_REST.primary.split(/\s+/).every((c) => classes.includes(c))
  }

  it('a block of today that has not started: Start now first and the only primary, then Just 5 minutes, Done secondary', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    const name = blockName(block)
    const start = screen.getByRole('button', { name: en.focus.startLabel(name) })
    const five = screen.getByRole('button', { name: en.focus.fiveLabel(name) })
    const done = screen.getByRole('button', { name: en.board.completeLabel(name) })
    const names = buttonNames()
    expect(names.indexOf(en.focus.startLabel(name))).toBeLessThan(names.indexOf(en.board.completeLabel(name)))
    expect(names.indexOf(en.focus.startLabel(name))).toBeLessThan(names.indexOf(en.focus.fiveLabel(name)))
    expect(names.indexOf(en.focus.fiveLabel(name))).toBe(names.indexOf(en.focus.startLabel(name)) + 1)
    expect(isPrimary(start)).toBe(true)
    expect(isPrimary(five)).toBe(false)
    expect(isPrimary(done)).toBe(false)
    expect(screen.getAllByRole('button').filter(isPrimary)).toEqual([start])
  })

  it('with four minutes left: Start now, no Just 5 minutes', async () => {
    const now = Date.parse('2026-11-16T12:56:00Z')
    freeze(now)
    const block = makeBlock()
    setupActions(block, { now })
    await screen.findByRole('dialog')
    expect(buttonNames()).toContain(en.focus.startLabel(blockName(block)))
    expect(buttonNames()).not.toContain(en.focus.fiveLabel(blockName(block)))
  })

  it('a block that ended: no Start now, Done stays the primary', async () => {
    freeze(Date.parse('2026-11-16T13:30:00Z'))
    const ended = makeBlock()
    setupActions(ended, { now: Date.now() })
    await screen.findByRole('dialog')
    expect(buttonNames()).not.toContain(en.focus.startLabel(blockName(ended)))
    expect(isPrimary(screen.getByRole('button', { name: en.board.completeLabel(blockName(ended)) }))).toBe(true)
  })

  it('a done block: no Start now', async () => {
    freeze(BEFORE)
    const block = makeBlock({ state: 'done', status: 'done' })
    setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    expect(buttonNames()).not.toContain(en.focus.startLabel(blockName(block)))
    expect(buttonNames()).toContain(en.board.uncompleteLabel(blockName(block)))
  })

  it('a block of tomorrow: no Start now', async () => {
    freeze(BEFORE)
    const block = makeBlock({ study_date: '2026-11-17', starts_at: '2026-11-17T12:00:00Z', ends_at: '2026-11-17T13:00:00Z' })
    setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    expect(buttonNames()).not.toContain(en.focus.startLabel(blockName(block)))
    expect(isPrimary(screen.getByRole('button', { name: en.board.completeLabel(blockName(block)) }))).toBe(true)
  })

  it('a live session of this block: only Back to focus; a session that ended brings Start now back', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    const live: FocusSession = { v: 1, blockId: block.id, startedAt: BEFORE - 60_000, endsAt: START + 3_600_000, fiveEndsAt: null }
    window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(live))
    setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    const name = blockName(block)
    expect(buttonNames()).toContain(en.focus.resume)
    expect(buttonNames()).not.toContain(en.focus.startLabel(name))
    expect(buttonNames()).not.toContain(en.focus.fiveLabel(name))
    expect(isPrimary(screen.getByRole('button', { name: en.focus.resume }))).toBe(true)
    expect(isPrimary(screen.getByRole('button', { name: en.board.completeLabel(name) }))).toBe(false)
  })

  it('a session that is over does not count: Start now is back', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    const over: FocusSession = { v: 1, blockId: block.id, startedAt: BEFORE - 3_600_000, endsAt: BEFORE - 1000, fiveEndsAt: null }
    window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(over))
    setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    expect(buttonNames()).toContain(en.focus.startLabel(blockName(block)))
    expect(buttonNames()).not.toContain(en.focus.resume)
  })

  it('a live session of another block does not hide Start now', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    const other: FocusSession = { v: 1, blockId: 'other', startedAt: BEFORE, endsAt: BEFORE + 3_600_000, fiveEndsAt: null }
    window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(other))
    setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    expect(buttonNames()).toContain(en.focus.startLabel(blockName(block)))
  })

  it('Start now closes the sheet, goes to the screen and stores a full session', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    const { onClose, router } = setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: en.focus.startLabel(blockName(block)) }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(focusPath(block.id))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(stored()).toMatchObject({ blockId: block.id, startedAt: BEFORE, fiveEndsAt: null })
  })

  it('Just 5 minutes stores fiveEndsAt five minutes on', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    const { onClose, router } = setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: en.focus.fiveLabel(blockName(block)) }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(focusPath(block.id))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(stored()?.fiveEndsAt).toBe(BEFORE + 300_000)
  })

  it('a block that ended while the sheet was open: Start now goes to the screen and writes no session', async () => {
    // The calendar's now (13:59:50) is behind the clock (15:00:20): the sheet still offers Start now.
    const sheetNow = Date.parse('2026-11-16T12:59:50Z')
    freeze(Date.parse('2026-11-16T13:00:20Z'))
    const block = makeBlock()
    const { router } = setupActions(block, { now: sheetNow })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: en.focus.startLabel(blockName(block)) }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(focusPath(block.id))
    })
    expect(stored()).toBeNull()
  })

  it('Back to focus for a session that ran out while the sheet was open: the session stays as it was', async () => {
    const sheetNow = Date.parse('2026-11-16T12:29:50Z')
    freeze(Date.parse('2026-11-16T12:30:20Z'))
    const block = makeBlock()
    const live: FocusSession = { v: 1, blockId: block.id, startedAt: START - 600_000, endsAt: Date.parse('2026-11-16T12:30:00Z'), fiveEndsAt: null }
    window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(live))
    const { router } = setupActions(block, { now: sheetNow })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: en.focus.resume }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(focusPath(block.id))
    })
    expect(stored()).toEqual(live)
  })

  it.each([
    ['Done', (name: string) => en.board.completeLabel(name)],
    ['Skip', (name: string) => en.review.skipLabel(name)],
  ])('%s from the sheet ends a live session of the block', async (_n, label) => {
    freeze(BEFORE)
    const block = makeBlock()
    const live: FocusSession = { v: 1, blockId: block.id, startedAt: BEFORE - 60_000, endsAt: START + 3_600_000, fiveEndsAt: null }
    window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(live))
    const { onClose } = setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: label(blockName(block)) }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(stored()).toBeNull()
  })

  it('Done from the sheet leaves a live session of another block alone', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    const other: FocusSession = { v: 1, blockId: 'other', startedAt: BEFORE, endsAt: BEFORE + 3_600_000, fiveEndsAt: null }
    window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(other))
    setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: en.board.completeLabel(blockName(block)) }))
    expect(stored()).toEqual(other)
  })

  it('Back to focus goes back to the same session without rewriting it', async () => {
    freeze(BEFORE)
    const block = makeBlock()
    const live: FocusSession = { v: 1, blockId: block.id, startedAt: BEFORE - 120_000, endsAt: START + 3_600_000, fiveEndsAt: null }
    window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(live))
    const { onClose, router } = setupActions(block, { now: BEFORE })
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: en.focus.resume }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(focusPath(block.id))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(stored()).toEqual(live)
  })
  // C3 (S58): three groups, what to do now, what happened to it, and changes to it as quiet rows.
  describe('the three groups', () => {
    afterEach(() => {
      onlineManager.setOnline(true)
    })

    function group(name: 'now' | 'outcome' | 'change') {
      const el = document.querySelector<HTMLElement>(`[data-action-group="${name}"]`)
      if (el === null) throw new Error(`no group ${name}`)
      return within(el)
    }

    it('a block of today before it starts: Start now, Just 5 minutes, Done, Defer, then Move, Lock, Skip, with one primary', async () => {
      freeze(BEFORE)
      const block = makeBlock()
      setupActions(block, { now: BEFORE })
      await screen.findByRole('dialog')
      const name = blockName(block)
      const order = [
        en.focus.startLabel(name),
        en.focus.fiveLabel(name),
        en.board.completeLabel(name),
        en.board.deferLabel(name),
        en.move.moveLabel(name),
        en.board.pinLabel(name),
        en.review.skipLabel(name),
      ]
      expect(buttonNames().filter((n) => n !== null && order.includes(n))).toEqual(order)
      expect(screen.getAllByRole('button').filter(isPrimary)).toHaveLength(1)
      expect(group('now').getByRole('button', { name: en.focus.startLabel(name) })).toBeInTheDocument()
      expect(group('now').getByRole('button', { name: en.focus.fiveLabel(name) })).toBeInTheDocument()
      expect(group('outcome').getByRole('button', { name: en.board.completeLabel(name) })).toBeInTheDocument()
      expect(group('outcome').getByRole('button', { name: en.board.deferLabel(name) })).toBeInTheDocument()
      for (const label of [en.move.moveLabel(name), en.board.pinLabel(name), en.review.skipLabel(name)]) {
        const row = group('change').getByRole('button', { name: label }).closest('[data-action-row]')
        // A row, not a button: no border of a secondary button, an icon before its label.
        expect(row).not.toHaveClass('border')
        expect(row?.querySelector('svg')).not.toBeNull()
      }
    })

    // S29 Task 3: each group is a named group, so a screen reader hears where it is among the actions.
    it('each group is a group named for what it holds', async () => {
      freeze(BEFORE)
      setupActions(makeBlock(), { now: BEFORE })
      await screen.findByRole('dialog')
      const a = en.calendar.sheets.actions
      expect(screen.getByRole('group', { name: a.groupNow })).toHaveAttribute('data-action-group', 'now')
      expect(screen.getByRole('group', { name: a.groupOutcome })).toHaveAttribute('data-action-group', 'outcome')
      expect(screen.getByRole('group', { name: a.groupChange })).toHaveAttribute('data-action-group', 'change')
      // A neutral name: on a block of another day the first group holds Done alone, not a start (review Minor).
      expect(a.groupNow).toBe('Now')
    })

    it('Done and Defer sit side by side in two columns', async () => {
      freeze(BEFORE)
      setupActions(makeBlock(), { now: BEFORE })
      await screen.findByRole('dialog')
      const outcome = document.querySelector('[data-action-group="outcome"]')
      expect(outcome).toHaveClass('grid', 'grid-cols-2')
    })

    it('says what Skip does inside the Skip row, in danger', async () => {
      freeze(BEFORE)
      const block = makeBlock()
      setupActions(block, { now: BEFORE })
      await screen.findByRole('dialog')
      const skip = screen.getByRole('button', { name: en.review.skipLabel(blockName(block)) })
      // The hint is in the row but beside the button, not in it: the button's visible text is its label alone, so the
      // label is inside the name (S29 Task 3, axe label-content-name-mismatch). The whole row still presses it.
      const row = skip.closest<HTMLElement>('[data-action-row]')
      if (row === null) throw new Error('no Skip row')
      expect(within(row).getByText(en.calendar.sheets.actions.skipHint)).toBeInTheDocument()
      expect(within(skip).queryByText(en.calendar.sheets.actions.skipHint)).not.toBeInTheDocument()
      expect(within(row).getByText(en.review.skip)).toBeInTheDocument()
      // The aria-label is the name, so the hint reaches a screen reader as the description.
      expect(skip).toHaveAccessibleDescription(en.calendar.sheets.actions.skipHint)
      expect(row).toHaveClass('text-danger')
    })

    it('a block of tomorrow: Done is the primary of the first group, Defer alone in the second, no Start now', async () => {
      freeze(BEFORE)
      const block = makeBlock({ study_date: '2026-11-17', starts_at: '2026-11-17T12:00:00Z', ends_at: '2026-11-17T13:00:00Z' })
      setupActions(block, { now: BEFORE })
      await screen.findByRole('dialog')
      const name = blockName(block)
      const done = group('now').getByRole('button', { name: en.board.completeLabel(name) })
      expect(isPrimary(done)).toBe(true)
      expect(screen.queryByRole('button', { name: en.focus.startLabel(name) })).not.toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: en.board.completeLabel(name) })).toHaveLength(1)
      const outcome = document.querySelector('[data-action-group="outcome"]')
      expect(outcome).not.toHaveClass('grid-cols-2')
      expect(within(outcome as HTMLElement).getAllByRole('button')).toHaveLength(1)
    })

    it('a done block: only Undo done, in the second group, and no empty group', async () => {
      freeze(BEFORE)
      const block = makeBlock({ state: 'done', status: 'done' })
      setupActions(block, { now: BEFORE })
      await screen.findByRole('dialog')
      expect(group('outcome').getByRole('button', { name: en.board.uncompleteLabel(blockName(block)) })).toBeInTheDocument()
      expect(document.querySelector('[data-action-group="now"]')).toBeNull()
      expect(document.querySelector('[data-action-group="change"]')).toBeNull()
    })

    it('without a network every row is disabled', async () => {
      freeze(BEFORE)
      onlineManager.setOnline(false)
      const block = makeBlock()
      setupActions(block, { now: BEFORE })
      await screen.findByRole('dialog')
      const name = blockName(block)
      for (const label of [en.move.moveLabel(name), en.board.pinLabel(name), en.review.skipLabel(name)]) {
        expect(group('change').getByRole('button', { name: label })).toBeDisabled()
      }
    })

    it('Lock calls setPinned: the block is patched pinned and the sheet closes', async () => {
      const block = makeBlock()
      const { fake, onClose } = setupActions(block)
      fake.on(`PATCH /blocks/${block.id}`, { ...block, pinned: true })
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: en.board.pinLabel(blockName(block)) }))
      await waitFor(() => {
        expect(fake.calls('PATCH', `/blocks/${block.id}`)).toHaveLength(1)
      })
      expect(onClose).toHaveBeenCalled()
    })
  })
})

// S29 Task 6: each sheet of this file closes on Escape and gives the focus back to what opened it
// (the dialog's focus scope restores it), so a keyboard user is never left at the top of the page.
describe('the focus after a block sheet', () => {
  const block = makeBlock({ task_title: TITLE })

  function Opener({ sheet }: { sheet: (shown: Block | null, close: () => void) => React.ReactNode }) {
    const [shown, setShown] = useState<Block | null>(null)
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setShown(block)
          }}
        >
          Open
        </button>
        {sheet(shown, () => {
          setShown(null)
        })}
      </>
    )
  }

  it.each([
    ['BlockActionsSheet', (shown: Block | null, close: () => void) => <BlockActionsSheet block={shown} tz={TZ} today={TODAY} now={Date.now()} onClose={close} onDefer={vi.fn()} />],
    ['DeferSheet', (shown: Block | null, close: () => void) => <DeferSheet block={shown} tz={TZ} today={TODAY} onClose={close} onPreview={vi.fn()} />],
  ])('%s: Escape closes it and the focus is back on its opener', async (_, sheet) => {
    const user = userEvent.setup()
    renderBoard(<Opener sheet={sheet} />, { api: fakeFor(block).api })
    const opener = screen.getByRole('button', { name: 'Open' })
    opener.focus()
    await user.keyboard('{Enter}')
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true)
    })
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    await waitFor(() => {
      expect(opener).toHaveFocus()
    })
  })
})
