import { onlineManager } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { Inbox, TeaCupIcon } from './icons'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { Button } from './Button'
import { ErrorFigure } from '../companion/ErrorFigure'
import { EmptyState, ErrorState, LoadingState, Skeleton } from './states'

function skeletonRows(root: HTMLElement) {
  return root.querySelectorAll('[data-skeleton-row]')
}

describe('Skeleton', () => {
  it('is a muted pulsing block that screen readers skip, in the size the caller gives', () => {
    const { container } = render(<Skeleton className="h-4 w-24" />)
    const block = container.firstElementChild
    expect(block).toHaveAttribute('aria-hidden', 'true')
    expect(block).toHaveClass('block', 'rounded-control', 'bg-surface-muted', 'animate-pulse', 'h-4', 'w-24')
  })
})

describe('LoadingState', () => {
  it('is a status that says "Loading…" to screen readers only, over three list rows by default', () => {
    render(<LoadingState />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(en.common.loading)
    expect(status.textContent).toBe(en.common.loading)
    expect(screen.getByText(en.common.loading)).toHaveClass('sr-only')
    const rows = skeletonRows(status)
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      // The same row as a ListRow.
      expect(row).toHaveClass('min-h-13', 'py-[11px]', 'border-t', 'border-line', 'first:border-t-0')
      expect(row).not.toHaveClass('bg-canvas')
    }
    // Everything drawn is hidden from screen readers; only the label is read.
    const blocks = status.querySelectorAll('.animate-pulse')
    expect(blocks.length).toBeGreaterThan(0)
    for (const block of blocks) {
      expect(block.closest('[aria-hidden="true"]')).not.toBeNull()
    }
    // Never a full-screen spinner.
    expect(status.querySelector('.animate-spin')).toBeNull()
    expect(status.className).not.toMatch(/fixed|h-screen|min-h-screen/)
  })

  it.each([
    ['list', 5],
    ['text', 4],
    ['list', 1],
  ] as const)('the %s shape draws the %d rows it is asked for', (shape, rows) => {
    render(<LoadingState shape={shape} rows={rows} />)
    expect(skeletonRows(screen.getByRole('status'))).toHaveLength(rows)
  })

  it('the card shape is one lined card with a title line and two text lines', () => {
    render(<LoadingState shape="card" />)
    const status = screen.getByRole('status')
    const card = status.querySelector('[data-skeleton-card]')
    expect(card).toHaveClass('rounded-card', 'border', 'border-line', 'bg-surface', 'p-card')
    expect(card?.querySelectorAll('.animate-pulse')).toHaveLength(3)
    expect(status.textContent).toBe(en.common.loading)
  })

  // S29 Task 3: a card over a list, one status, so a screen reader hears "Loading…" once (the exam page).
  it.each([2, 4])('the card-list shape is one card over %d list rows, in one status', (rows) => {
    render(<LoadingState shape="card-list" rows={rows} />)
    const statuses = screen.getAllByRole('status')
    expect(statuses).toHaveLength(1)
    const status = statuses[0] as HTMLElement
    expect(status.querySelectorAll('[data-skeleton-card]')).toHaveLength(1)
    expect(skeletonRows(status)).toHaveLength(rows)
    expect(status.textContent).toBe(en.common.loading)
  })

  it('takes another label', () => {
    render(<LoadingState label="Saving…" />)
    expect(screen.getByRole('status')).toHaveTextContent('Saving…')
  })
})

describe('LoadingState without a network (S38)', () => {
  afterEach(() => {
    onlineManager.setOnline(true)
  })

  it.each(['list', 'card', 'text', 'card-list'] as const)('in place of the %s skeleton it says the data is not saved on the device', (shape) => {
    onlineManager.setOnline(false)
    render(<LoadingState shape={shape} rows={4} label="Saving…" />)

    const status = screen.getByRole('status')
    // The sentence alone, for everyone: nothing is loading, so there is no "Loading…" and no pulse.
    expect(status.textContent).toBe(en.offline.notSaved)
    const text = within(status).getByText(en.offline.notSaved)
    expect(text.tagName).toBe('P')
    expect(text).toHaveClass('text-small', 'text-ink-muted')
    expect(text).not.toHaveClass('sr-only')
    expect(text.closest('[aria-hidden="true"]')).toBeNull()
    expect(skeletonRows(status)).toHaveLength(0)
    expect(status.querySelector('[data-skeleton-card]')).toBeNull()
    expect(status.querySelector('.animate-pulse')).toBeNull()
  })

  it('follows the network while it is on the screen', () => {
    render(<LoadingState />)
    expect(screen.getByRole('status').textContent).toBe(en.common.loading)
    expect(skeletonRows(screen.getByRole('status'))).toHaveLength(3)

    act(() => {
      onlineManager.setOnline(false)
    })
    expect(screen.getByRole('status').textContent).toBe(en.offline.notSaved)
    expect(skeletonRows(screen.getByRole('status'))).toHaveLength(0)

    act(() => {
      onlineManager.setOnline(true)
    })
    expect(screen.getByRole('status').textContent).toBe(en.common.loading)
    expect(skeletonRows(screen.getByRole('status'))).toHaveLength(3)
  })
})

describe('EmptyState', () => {
  it('shows the sentence, the description and an action that presses', async () => {
    const user = userEvent.setup()
    const onPress = vi.fn()
    const { container } = render(
      <EmptyState icon={Inbox} title="No exams yet" description="Add an exam and get a study plan." action={<Button onPress={onPress}>Add an exam</Button>} />,
    )
    expect(screen.getByText('No exams yet')).toHaveClass('text-body', 'font-semibold', 'text-ink')
    expect(screen.getByText('Add an exam and get a study plan.')).toHaveClass('text-small', 'text-ink-muted', 'max-w-prose')
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    // The icon sits in a soft brand circle, like the avatar of the prototype.
    expect(container.querySelector('svg')?.parentElement).toHaveClass('rounded-full', 'bg-brand-soft', 'text-brand-strong')
    // Ordinary content: no live region.
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add an exam' }))
    expect(onPress).toHaveBeenCalledOnce()
  })

  it('takes an icon of either family: a lucide glyph or one of Archi’s own', () => {
    const { container, rerender } = render(<EmptyState icon={Inbox} title="No tasks today" />)
    const lucide = container.querySelector('[data-empty-icon] svg')
    expect(lucide).toHaveAttribute('aria-hidden', 'true')
    expect(lucide).toHaveAttribute('width', '28')
    rerender(<EmptyState icon={TeaCupIcon} title="No tasks today" />)
    const archi = container.querySelector('[data-empty-icon] svg')
    expect(archi).toHaveAttribute('aria-hidden', 'true')
    expect(archi).toHaveAttribute('width', '28')
    expect(archi).toHaveAttribute('stroke-width', '1.75')
  })

  it('works with a title alone', () => {
    render(<EmptyState icon={Inbox} title="No tasks today" />)
    expect(screen.getByText('No tasks today')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('draws no icon when none is given', () => {
    const { container } = render(<EmptyState title="No tasks today" description="You can rest." />)
    expect(screen.getByText('No tasks today')).toBeInTheDocument()
    expect(container.querySelector('svg')).toBeNull()
  })
})

describe('ErrorState', () => {
  it('is an alert with the generic message and an icon, and no button without onRetry', () => {
    render(<ErrorState />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(en.errors.generic)
    expect(within(alert).getByText(en.errors.generic)).toHaveClass('text-body', 'text-ink')
    const icon = alert.querySelector('svg')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon).toHaveClass('text-danger')
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument()
    expect(alert.className).not.toMatch(/text-center|items-center/)
  })

  it('shows a custom message, and the retry button calls onRetry', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()
    render(<ErrorState message={en.errors.unreachable} onRetry={onRetry} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(en.errors.unreachable)
    expect(alert).not.toHaveTextContent(en.errors.generic)

    await user.click(within(alert).getByRole('button', { name: en.common.retry }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('takes another retry label', () => {
    render(<ErrorState onRetry={vi.fn()} retryLabel="Reload" />)
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  })

  // S58 Task 13 (C1): an error that replaces a whole screen has Archi above it, centred.
  it('with figure, Archi in flow stands above the message, all centred, and he is decorative', () => {
    render(<ErrorState figure={<ErrorFigure />} message={en.errors.unreachable} onRetry={vi.fn()} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveClass('items-center', 'text-center')
    // A message of two lines breaks evenly, without a lone last word.
    expect(within(alert).getByText(en.errors.unreachable)).toHaveClass('text-balance')
    const frame = alert.querySelector('[data-mood]')
    expect(frame).toHaveAttribute('data-mood', 'flow')
    expect(frame).toHaveAttribute('data-size', 'card')
    expect(alert.querySelector('img')).toHaveAttribute('alt', '')
    // Archi first, then the message, then the button.
    const message = within(alert).getByText(en.errors.unreachable)
    const button = within(alert).getByRole('button', { name: en.common.retry })
    expect(frame?.compareDocumentPosition(message)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(message.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('with figure the retry is the one primary button; inside a card it stays secondary', () => {
    const { unmount } = render(<ErrorState figure={<ErrorFigure />} onRetry={vi.fn()} />)
    expect(screen.getByRole('button', { name: en.common.retry })).toHaveClass('bg-brand')
    unmount()
    render(<ErrorState onRetry={vi.fn()} />)
    const button = screen.getByRole('button', { name: en.common.retry })
    expect(button).not.toHaveClass('bg-brand')
    expect(button).toHaveClass('border')
  })

  it('without figure there is no Archi', () => {
    render(<ErrorState onRetry={vi.fn()} />)
    expect(screen.getByRole('alert').querySelector('[data-mood]')).toBeNull()
  })
})
