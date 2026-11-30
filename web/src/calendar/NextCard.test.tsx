import { screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blockName } from '../board/blockName'
import type { Block } from '../board/types'
import { en } from '../i18n/en'
import { focusPath, focusStorageKey, type FocusSession } from '../session/focusSession'
import { USER_ID, makeBlock, makeMe, makePlan, makeToday, renderBoard } from '../test/boardFixtures'
import { createFakeApi } from '../test/fakeApi'
import { NextCard } from './NextCard'

const TZ = 'Asia/Jerusalem'
const TODAY = '2026-11-16'
const BEFORE = Date.parse('2026-11-16T09:00:00Z')

afterEach(() => {
  vi.useRealTimers()
  window.localStorage.clear()
})

function setup(block: Block, { readOnly = false, when, live }: { readOnly?: boolean; when?: string; live?: FocusSession } = {}) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(BEFORE)
  window.localStorage.clear()
  if (live !== undefined) window.localStorage.setItem(focusStorageKey(USER_ID), JSON.stringify(live))
  const fake = createFakeApi()
    .on('GET /me', makeMe())
    .on('GET /today', makeToday([block]))
    .on({ method: 'GET', path: /^\/plan/ }, makePlan([block]))
    .on(`POST /blocks/${block.id}/complete`, { block, xp_awarded: 0, xp_total: 0, level: 1 })
  const onDefer = vi.fn()
  const view = renderBoard(<NextCard block={block} tz={TZ} today={TODAY} when={when} onDefer={onDefer} readOnly={readOnly} />, {
    api: fake.api,
  })
  return { fake, onDefer, ...view }
}

function stored(): FocusSession | null {
  const raw = window.localStorage.getItem(focusStorageKey(USER_ID))
  return raw === null ? null : (JSON.parse(raw) as FocusSession)
}

describe('NextCard, Start now (S56)', () => {
  it('a block of today that has not ended: Start now writes a session and goes to the focus screen', async () => {
    const block = makeBlock()
    const { router } = setup(block)
    const card = screen.getByRole('region', { name: en.today.next })
    await userEvent.click(within(card).getByRole('button', { name: en.focus.startLabel(blockName(block)) }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(focusPath(block.id))
    })
    expect(stored()).toMatchObject({ blockId: block.id, fiveEndsAt: null })
  })

  it('the task name is text-body (S58)', () => {
    const block = makeBlock()
    setup(block)
    const name = screen.getByRole('region', { name: en.today.next }).querySelector('[data-user-text]')
    expect(name).toHaveClass('text-body')
    expect(name?.className).not.toContain('text-[17px]')
  })

  it('Start now is on its own row above Done and Defer, full width', () => {
    const block = makeBlock()
    setup(block)
    const name = blockName(block)
    const start = screen.getByRole('button', { name: en.focus.startLabel(name) })
    const done = screen.getByRole('button', { name: en.board.completeLabel(name) })
    const defer = screen.getByRole('button', { name: en.board.deferLabel(name) })
    expect(start).toHaveClass('w-full')
    expect(start.parentElement).toBe(done.parentElement?.parentElement)
    expect(done.parentElement).toBe(defer.parentElement)
    expect(start.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // One light button only: Done steps back to the outline style.
    expect(done.className).not.toMatch(/(^|\s)bg-surface(\s|$)/)
  })

  it('a live session of the block: Back to focus instead, and it writes no new session', async () => {
    const block = makeBlock()
    const live: FocusSession = { v: 1, blockId: block.id, startedAt: BEFORE - 60_000, endsAt: BEFORE + 3_600_000, fiveEndsAt: null }
    const { router } = setup(block, { live })
    // The user id arrives with GET /me; only then is the stored session found.
    const resume = await screen.findByRole('button', { name: en.focus.resume })
    expect(screen.queryByRole('button', { name: en.focus.startLabel(blockName(block)) })).not.toBeInTheDocument()
    await userEvent.click(resume)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(focusPath(block.id))
    })
    expect(stored()).toEqual(live)
  })

  it('read-only keeps Back to focus enabled', async () => {
    const block = makeBlock()
    const live: FocusSession = { v: 1, blockId: block.id, startedAt: BEFORE - 60_000, endsAt: BEFORE + 3_600_000, fiveEndsAt: null }
    setup(block, { live, readOnly: true })
    expect(await screen.findByRole('button', { name: en.focus.resume })).toBeEnabled()
  })

  it('a block of a later day has no Start now', () => {
    const tomorrow = makeBlock({ study_date: '2026-11-17', starts_at: '2026-11-17T07:00:00Z', ends_at: '2026-11-17T08:00:00Z' })
    setup(tomorrow, { when: 'Tomorrow, 09:00' })
    expect(screen.queryByRole('button', { name: en.focus.startLabel(blockName(tomorrow)) })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.focus.resume })).not.toBeInTheDocument()
  })

  it('read-only: Start now is disabled', () => {
    const block = makeBlock()
    setup(block, { readOnly: true })
    expect(screen.getByRole('button', { name: en.focus.startLabel(blockName(block)) })).toBeDisabled()
  })

  it('Done and Defer are still there and work', async () => {
    const block = makeBlock()
    const { fake, onDefer } = setup(block)
    const name = blockName(block)
    await userEvent.click(screen.getByRole('button', { name: en.board.deferLabel(name) }))
    expect(onDefer).toHaveBeenCalledWith(block)
    await userEvent.click(screen.getByRole('button', { name: en.board.completeLabel(name) }))
    await waitFor(() => {
      expect(fake.calls('POST', `/blocks/${block.id}/complete`)).toHaveLength(1)
    })
  })
})
