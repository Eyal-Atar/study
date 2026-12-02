import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { Block } from '../board/types'
import { whyText } from '../i18n/codes'
import { en } from '../i18n/en'
import { createFakeApi } from '../test/fakeApi'
import { makeBlock, makeMe, makePlan, makeToday, renderBoard } from '../test/boardFixtures'
import { KIND_ICON } from '../ui/icons'
import { BlockActionsSheet } from './BlockActionsSheet'
import { BlockCard } from './BlockCard'

const TZ = 'Asia/Jerusalem'

function iconMarkup(kind: keyof typeof KIND_ICON): string {
  const Icon = KIND_ICON[kind]
  const { container } = render(<Icon />)
  return container.querySelector('svg')?.innerHTML ?? ''
}

function openSheet(block: Block) {
  const fake = createFakeApi()
    .on('GET /me', makeMe())
    .on('GET /today', makeToday([block]))
    .on({ method: 'GET', path: /^\/plan/ }, makePlan([block]))
  renderBoard(
    <BlockActionsSheet block={block} tz={TZ} today="2026-11-16" now={Date.now()} onClose={vi.fn()} onDefer={vi.fn()} />,
    { api: fake.api },
  )
}

describe('whyText', () => {
  it('maps a code to its sentence, and gives null for anything it does not know', () => {
    expect(whyText({ code: 'recall_round', round: 2, days: 5 })).toBe(en.board.why.recall_round(2, 5))
    expect(whyText({ code: 'phase_learn' })).toBe(en.board.why.phase_learn)
    expect(whyText({ code: 'optional_layer', layer: 3 })).toBe(en.board.why.optional_layer(3))
    expect(whyText({ code: 'optional_layer' })).toBeNull()
    expect(whyText({ code: 'recall_round' })).toBeNull()
    expect(whyText({ code: 'from_the_future' })).toBeNull()
    expect(whyText({ code: 'toString' })).toBeNull()
    expect(whyText(null)).toBeNull()
    expect(whyText(undefined)).toBeNull()
  })
})

describe('BlockCard', () => {
  it('shows the icon and the label of a recall, and Extra as text in the details line', () => {
    const block = makeBlock({ task_kind: 'recall', task_optional: true })
    const { container } = render(<BlockCard block={block} tz={TZ} />)
    expect(container.querySelector('svg')?.innerHTML).toBe(iconMarkup('recall'))
    const details = screen.getByText(new RegExp(en.board.kinds.recall))
    expect(details).toHaveTextContent(en.board.withExtra(en.board.kinds.recall))
    expect(container.querySelector('[data-badge]')).toBeNull()
  })

  it('has no Extra for a task that is not extra', () => {
    render(<BlockCard block={makeBlock({ task_kind: 'final_review' })} tz={TZ} />)
    expect(screen.getByText(new RegExp(en.board.kinds.final_review))).not.toHaveTextContent(en.board.extra)
  })
})

describe('BlockActionsSheet why and Extra', () => {
  it('shows "Why this day" and the sentence of the code', async () => {
    openSheet(makeBlock({ task_kind: 'recall', why: { code: 'recall_round', round: 2, days: 5 } }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(en.board.why.title)).toBeInTheDocument()
    expect(within(dialog).getByText(en.board.why.recall_round(2, 5))).toBeInTheDocument()
  })

  it.each([
    ['null', { why: null }],
    ['a missing field', {}],
    ['a code the screen does not know', { why: { code: 'from_the_future' } }],
  ])('has no why row for %s', async (_name, overrides) => {
    openSheet(makeBlock(overrides))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(en.board.why.title)).not.toBeInTheDocument()
  })

  it('explains Extra for an extra task, and only then', async () => {
    openSheet(makeBlock({ task_optional: true, why: { code: 'optional_layer', layer: 2 } }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(en.board.extraHint)).toBeInTheDocument()
    expect(within(dialog).getByText(en.board.why.optional_layer(2))).toBeInTheDocument()
  })

  it('has no Extra sentence for a core task', async () => {
    openSheet(makeBlock())
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(en.board.extraHint)).not.toBeInTheDocument()
  })
})
