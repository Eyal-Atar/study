import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { JobPreviewBlock } from '../onboarding/types'
import type { DraftItem } from './buildingState'
import { DraftBlock } from './DraftBlock'

const BLOCK: JobPreviewBlock = {
  exam_id: 'e1',
  key: 'K3',
  title: 'Graphs and BFS',
  kind: 'learn',
  starts_at: '2026-12-10T10:00:00Z',
  ends_at: '2026-12-10T10:45:00Z',
  part_index: 1,
  part_count: 1,
  why: null,
}
const DRAFT: DraftItem = { block: BLOCK, date: '2026-12-10', colorIndex: 0, examName: 'Algorithms' }

function setup(height: number) {
  const onOpen = vi.fn()
  render(
    <div className="relative">
      <DraftBlock draft={DRAFT} tz="Asia/Jerusalem" view="week" top={10} height={height} onOpen={onOpen} />
    </div>,
  )
  return { onOpen, button: screen.getByRole('button') }
}

afterEach(cleanup)

describe('DraftBlock', () => {
  it('a block lower than 44px is marked short-block, like CalendarBlock (design language 12)', () => {
    expect(setup(33).button).toHaveAttribute('data-touch-exception', 'short-block')
  })

  it('a block of 44px or more is not marked', () => {
    expect(setup(60).button).not.toHaveAttribute('data-touch-exception')
  })

  it('a press opens the draft and the name says it is a draft', async () => {
    const { onOpen, button } = setup(60)
    expect(button.getAttribute('aria-label')).toMatch(/^Draft: /)
    await userEvent.click(button)
    expect(onOpen).toHaveBeenCalledWith(DRAFT)
  })
})
