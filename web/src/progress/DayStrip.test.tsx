import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { DayStrip, dayMark } from './DayStrip'

describe('DayStrip', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-24T10:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('writes each day by its weekday letter, Sunday first', () => {
    // Sunday 22 November to Saturday 28 November.
    const days = ['22', '23', '24', '25', '26', '27', '28'].map((d) => ({ date: `2026-11-${d}`, xp: 0 }))
    const { container } = render(<DayStrip days={days} planned={null} today="2026-11-28" />)
    const letters = [...container.querySelectorAll('li')].map((item) => item.textContent)
    expect(en.progress.days.weekdayLetters).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
    expect(letters).toEqual(['S', 'M', 'T', 'W', 'T', 'F', 'S'])
  })

  it('a strip that starts on a Wednesday starts with W', () => {
    const days = ['25', '26', '27'].map((d) => ({ date: `2026-11-${d}`, xp: 0 }))
    const { container } = render(<DayStrip days={days} planned={null} today="2026-11-27" />)
    expect([...container.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['W', 'T', 'F'])
  })

  it('marks the days with XP as studied and today with its own mark, one leaf per day', () => {
    const days = ['22', '23', '24'].map((d, i) => ({ date: `2026-11-${d}`, xp: i === 1 ? 50 : 0 }))
    const { container } = render(<DayStrip days={days} planned={null} today="2026-11-24" />)
    const items = [...container.querySelectorAll('li')]
    expect(items.map((item) => item.dataset.day)).toEqual(['open', 'studied', 'open'])
    expect(items.map((item) => item.hasAttribute('data-today'))).toEqual([false, false, true])
    expect(items.every((item) => item.querySelector('svg') !== null)).toBe(true)
  })

  it('is its own section: the title and the sentence, with no card around it', () => {
    const days = ['22', '23'].map((d) => ({ date: `2026-11-${d}`, xp: d === '22' ? 10 : 0 }))
    render(<DayStrip days={days} planned={null} today="2026-11-23" />)
    expect(screen.getByRole('heading', { level: 2, name: en.garden.days.title })).toBeInTheDocument()
    expect(screen.getByText(en.progress.days.summary(1, 2))).toBeInTheDocument()
  })

  it('dayMark: XP beats everything, no XP and no block is rest, a block or an unknown plan is open', () => {
    const planned = new Set(['2026-11-23'])
    expect(dayMark({ date: '2026-11-22', xp: 40 }, planned)).toBe('studied')
    expect(dayMark({ date: '2026-11-22', xp: 40 }, null)).toBe('studied')
    expect(dayMark({ date: '2026-11-22', xp: 0 }, planned)).toBe('rest')
    expect(dayMark({ date: '2026-11-22', xp: 0 }, new Set())).toBe('rest')
    expect(dayMark({ date: '2026-11-23', xp: 0 }, planned)).toBe('open')
    expect(dayMark({ date: '2026-11-22', xp: 0 }, null)).toBe('open')
  })

  it('a rest day shows the tea cup, and today can be a rest day with its line', () => {
    const days = ['22', '23', '24'].map((d) => ({ date: `2026-11-${d}`, xp: d === '23' ? 50 : 0 }))
    const { container } = render(<DayStrip days={days} planned={new Set(['2026-11-22'])} today="2026-11-24" />)
    const items = [...container.querySelectorAll('li')]
    expect(items.map((item) => item.dataset.day)).toEqual(['open', 'studied', 'rest'])
    const rest = container.querySelector('[data-day=rest]')
    expect(rest?.querySelector('svg')).not.toBeNull()
    expect(rest?.hasAttribute('data-today')).toBe(true)
    expect(rest?.querySelector('.border-brand')).not.toBeNull()
    expect(rest?.querySelector('svg')?.getAttribute('class') ?? '').toContain('text-ink-muted')
  })

  // S60, Task 3: the leaves of the studied days grow one after the other on the way in, left to right.
  it('a studied day grows in its turn by its place in the strip; a rest day and an open day do not', () => {
    const xp: Record<string, number> = { '14': 30, '17': 50, '26': 20 }
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = String(13 + i)
      return { date: `2026-11-${d}`, xp: xp[d] ?? 0 }
    })
    // 13 has a block and no XP: open. Every other day without XP is rest.
    const { container } = render(<DayStrip days={days} planned={new Set(['2026-11-13'])} today="2026-11-26" />)
    const grow = [...container.querySelectorAll<HTMLElement>('.progress-day-grow')]
    expect(grow).toHaveLength(3)
    expect(grow.map((el) => el.style.getPropertyValue('--i'))).toEqual(['1', '4', '13'])
    expect(grow.every((el) => el.closest('li')?.dataset.day === 'studied')).toBe(true)
    expect(container.querySelector('[data-day=open] .progress-day-grow')).toBeNull()
    expect(container.querySelector('[data-day=rest] .progress-day-grow')).toBeNull()
    expect(container.querySelectorAll('[data-day=open]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-day=rest]')).toHaveLength(10)
    // Fix round 1: the grow is on a wrapper of the icon alone. The span that carries today's line
    // stays still, so the line does not grow with the leaf.
    for (const el of container.querySelectorAll<HTMLElement>('li > span:first-child')) {
      expect(el).not.toHaveClass('progress-day-grow')
      expect(el.style.getPropertyValue('--i')).toBe('')
    }
    for (const el of grow) {
      expect(el.parentElement?.parentElement?.tagName).toBe('LI')
      expect(el.children).toHaveLength(1)
      expect(el.firstElementChild?.tagName.toLowerCase()).toBe('svg')
      expect(el).not.toHaveClass('border-brand')
    }
    const today = container.querySelector<HTMLElement>('[data-today]')
    expect(today?.dataset.day).toBe('studied')
    const line = today?.querySelector('.border-b-2.border-brand')
    expect(line).not.toBeNull()
    expect(line).not.toHaveClass('progress-day-grow')
    expect(line?.querySelector('.progress-day-grow')).not.toBeNull()
  })

  // Fix round 1: at 320px a column is about 18.7px, so the icon is 18px there and 20px from 360px up.
  it('the leaf and the cup are 18px below 360px and 20px from there up', () => {
    const days = ['22', '23', '24'].map((d) => ({ date: `2026-11-${d}`, xp: d === '23' ? 50 : 0 }))
    const { container } = render(<DayStrip days={days} planned={new Set(['2026-11-22'])} today="2026-11-24" />)
    for (const icon of container.querySelectorAll('li svg')) {
      expect(icon).toHaveClass('size-4.5', 'min-[360px]:size-5')
    }
  })

  it('the leaf and the cup are 20px wide', () => {
    const days = ['22', '23', '24'].map((d) => ({ date: `2026-11-${d}`, xp: d === '23' ? 50 : 0 }))
    const { container } = render(<DayStrip days={days} planned={new Set(['2026-11-22'])} today="2026-11-24" />)
    const icons = [...container.querySelectorAll('li svg')]
    expect(icons).toHaveLength(3)
    for (const icon of icons) {
      expect(icon).toHaveAttribute('width', '20')
      expect(icon).toHaveAttribute('height', '20')
    }
  })

  it('today is a soft column with ink for its letter, and still has its line; every day has the same padding', () => {
    const days = ['22', '23', '24'].map((d) => ({ date: `2026-11-${d}`, xp: d === '23' ? 50 : 0 }))
    const { container } = render(<DayStrip days={days} planned={null} today="2026-11-24" />)
    const [first, second, today] = [...container.querySelectorAll('li')]
    if (first === undefined || second === undefined || today === undefined) throw new Error('three days expected')
    expect(today).toHaveClass('bg-brand-soft', 'rounded-control', 'py-1')
    expect(today.querySelector('.border-b-2.border-brand')).not.toBeNull()
    expect(today.lastElementChild).toHaveClass('text-ink')
    expect(today.lastElementChild).not.toHaveClass('text-ink-muted')
    for (const other of [first, second]) {
      expect(other).toHaveClass('py-1')
      expect(other).not.toHaveClass('bg-brand-soft')
      expect(other.querySelector('.border-brand')).toBeNull()
      expect(other.lastElementChild).toHaveClass('text-ink-muted')
    }
    expect(container.querySelector('ol')).toHaveClass('gap-0.5')
    expect(container.querySelector('ol')).not.toHaveClass('gap-1')
  })
})
