import { act, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blockName } from '../board/blockName'
import { emitCompleted } from '../board/xpEvents'
import { en } from '../i18n/en'
import { makeBlock, makeMe, makePlan, makeToday, renderBoard } from '../test/boardFixtures'
import { createFakeApi } from '../test/fakeApi'
import { CalendarBlock } from './CalendarBlock'
import { XpBurst } from './XpBurst'

describe('XpBurst', () => {
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'offsetParent')
    Reflect.deleteProperty(Element.prototype, 'animate')
  })

  function scene() {
    // jsdom lays nothing out: every element counts as shown.
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get: () => document.body })
    const animate = vi.fn(() => ({ finished: new Promise<never>(() => undefined), cancel: vi.fn() }))
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, writable: true, value: animate })
    render(
      <>
        <span data-check="block-1" />
        <span data-part="level" />
        <XpBurst />
      </>,
    )
    return animate
  }

  it('a Done with no XP (a level or a badge alone) flies no chip', () => {
    const animate = scene()
    act(() => {
      emitCompleted({ blockId: 'block-1', xp: 0, level: 4, levelUp: false, badgesEarned: ['task_master_10'] })
    })
    expect(screen.queryByText(en.calendar.page.xp(0))).not.toBeInTheDocument()
    expect(animate).not.toHaveBeenCalled()
  })

  it('a Done with XP still flies its chip', () => {
    const animate = scene()
    act(() => {
      emitCompleted({ blockId: 'block-1', xp: 20, level: 4, levelUp: false, badgesEarned: [] })
    })
    expect(screen.getByText(en.calendar.page.xp(20))).toBeInTheDocument()
    expect(animate).toHaveBeenCalledOnce()
  })

  // S29 Task 12: the chip rises from the box that was pressed, not from the first one shown in the DOM.
  function placeAt(el: Element, left: number, top: number) {
    el.getBoundingClientRect = () => ({ x: left, y: top, left, top, right: left + 44, bottom: top + 20, width: 44, height: 20, toJSON: () => ({}) })
  }

  it('a Done pressed on the second of two boxes of a block flies from the centre of that box', async () => {
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get: () => document.body })
    const animate = vi.fn(() => ({ finished: new Promise<never>(() => undefined), cancel: vi.fn() }))
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, writable: true, value: animate })
    const block = makeBlock({ id: 'block-1' })
    const done = { ...block, status: 'done', state: 'done' }
    const fake = createFakeApi()
      .on('GET /me', makeMe())
      .on('GET /today', makeToday([block]))
      .on({ method: 'GET', path: /^\/plan/ }, makePlan([block]))
      .on('POST /blocks/block-1/complete', {
        block: done,
        task_status: 'done',
        progress: { xp_change: 20, total_xp: 120, level: 1, level_up: false, badges_earned: [], badges_lost: [] },
      })
    renderBoard(
      <>
        <div className="relative">
          <CalendarBlock block={block} tz="Asia/Jerusalem" view="week" top={0} height={69} onOpen={vi.fn()} />
        </div>
        <div className="relative">
          <CalendarBlock block={block} tz="Asia/Jerusalem" view="day" top={0} height={69} onOpen={vi.fn()} />
        </div>
        <span data-part="level" />
        <XpBurst />
      </>,
      { api: fake.api },
    )
    const boxes = await screen.findAllByRole('button', { name: en.board.completeLabel(blockName(block)) })
    expect(boxes).toHaveLength(2)
    const [first, second] = boxes
    if (first === undefined || second === undefined) throw new Error('two boxes')
    placeAt(first, 0, 0)
    placeAt(second, 300, 500)
    const level = document.querySelector('[data-part="level"]')
    if (level === null) throw new Error('no ring')
    placeAt(level, 1000, 0)
    await userEvent.setup().click(second)
    const chip = await screen.findByText(en.calendar.page.xp(20))
    expect(chip.style.left).toBe('322px')
    expect(chip.style.top).toBe('510px')
  })

  it('a Done with no box pressed (from a sheet) flies from the first box shown', () => {
    scene()
    const box = document.querySelector('[data-check="block-1"]')
    if (box === null) throw new Error('no box')
    placeAt(box, 100, 200)
    act(() => {
      emitCompleted({ blockId: 'block-1', xp: 20, level: 4, levelUp: false, badgesEarned: [] })
    })
    const chip = screen.getByText(en.calendar.page.xp(20))
    expect(chip.style.left).toBe('122px')
    expect(chip.style.top).toBe('210px')
  })
})
