import { fireEvent, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { en } from '../i18n/en'
import { examColor } from '../ui/examColor'
import { addDays, dayMonth, weekdayShort } from './dates'
import { blockFixture, TODAY } from '../test/examFixtures'
import { Timeline } from './Timeline'
import { timelineRange } from './timelineDays'

const t = en.exam.timeline
const COLOR = examColor(1)
const EXAM_DATE = addDays(TODAY, 5)

function dayName(day: string) {
  return t.day(weekdayShort(day), dayMonth(day))
}

function show(overrides: Partial<Parameters<typeof Timeline>[0]> = {}) {
  const onRetry = vi.fn()
  render(
    <Timeline
      examId="e1"
      colorIndex={1}
      percent={42}
      examDate={EXAM_DATE}
      today={TODAY}
      restDays={1}
      range={timelineRange(TODAY, EXAM_DATE)}
      blocks={[
        // Tomorrow: 90 planned minutes, nothing done.
        blockFixture(),
        // Today: 45 of 90 minutes done.
        blockFixture({ id: 'b2', study_date: TODAY, starts_at: `${TODAY}T08:00:00Z`, ends_at: `${TODAY}T08:45:00Z`, status: 'done' }),
        blockFixture({ id: 'b3', study_date: TODAY, starts_at: `${TODAY}T10:00:00Z`, ends_at: `${TODAY}T10:45:00Z` }),
      ]}
      error={null}
      onRetry={onRetry}
      {...overrides}
    />,
  )
  return { onRetry }
}

function dayItem(day: string) {
  const list = screen.getByRole('list', { name: t.listLabel })
  return within(list).getByRole('listitem', { name: new RegExp(`^${dayName(day)}: `) })
}

describe('Timeline', () => {
  // S48 Task 10: the note names what it counts (the exam's planned work), so it reads without the chart too.
  it('minutes over the usual pace show one note in the card, with no role', () => {
    show({ overPaceMinutes: 180 })
    const note = screen.getByText('At your usual pace, about 3 hours of what I’ve planned for this exam may not get done. I’ve kept it all on your calendar.')
    expect(screen.getByRole('region', { name: t.title })).toContainElement(note)
    expect(note.closest('[role="status"], [role="alert"]')).toBeNull()
  })

  it('no minutes over the pace: no note', () => {
    show({ overPaceMinutes: 0 })
    expect(screen.queryByText(/usual pace/)).not.toBeInTheDocument()
    show()
    expect(screen.queryByText(/usual pace/)).not.toBeInTheDocument()
  })

  it('the note stands when there are no days to draw, and under a failed load', () => {
    show({ overPaceMinutes: 45, range: { ...timelineRange(TODAY, EXAM_DATE), days: [] }, error: new ApiError(500, 'internal', null, {}) })
    expect(screen.getByText(t.noDays)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(en.exam.overPace(45))).toHaveTextContent('about 45 min of what I’ve planned for this exam')
  })

  it('each day is a list item with its full label', () => {
    show()
    const list = screen.getByRole('list', { name: t.listLabel })
    expect(within(list).getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual([
      `${dayName(TODAY)}: ${t.planned(90)}, ${t.done(45)}, ${t.today}`,
      `${dayName(addDays(TODAY, 1))}: ${t.planned(90)}`,
      `${dayName(addDays(TODAY, 2))}: ${t.planned(0)}`,
      `${dayName(addDays(TODAY, 3))}: ${t.planned(0)}`,
      `${dayName(addDays(TODAY, 4))}: ${t.planned(0)}, ${t.restDay}`,
      `${dayName(EXAM_DATE)}: ${t.planned(0)}, ${t.examDay}`,
    ])
    expect(screen.getByRole('heading', { level: 2, name: t.title })).toBeInTheDocument()
  })

  it('a planned day is a bar in the soft colour of the exam with its line, and the done part fills it in green from the bottom', () => {
    show()
    const today = dayItem(TODAY)
    const planned = today.querySelector('[data-mark="planned"]')
    expect(planned).toHaveClass('border', COLOR.bar, 'justify-end')
    const done = planned?.querySelector('[data-mark="done"]')
    expect(done).toHaveClass('bg-success')
    // 45 of 90 minutes: half of the bar.
    expect(done).toHaveStyle({ height: '36px' })
    expect(planned).toHaveStyle({ height: '72px' })

    const tomorrow = dayItem(addDays(TODAY, 1))
    expect(tomorrow.querySelector('[data-mark="planned"]')).not.toBeNull()
    expect(tomorrow.querySelector('[data-mark="done"]')).toBeNull()
    // A day with nothing planned is a short tick, not a bar.
    expect(dayItem(addDays(TODAY, 2)).querySelector('[data-mark="none"]')).toHaveClass('bg-line')
    // The width of a column.
    // Seven whole columns fill the box at rest (a share of its width, never shrunk), and each is a snap point.
    expect(today).toHaveClass('basis-1/7', 'shrink-0', 'snap-start')
  })

  it('today says "Today" in words; the exam day and the rest day are icons with no text that can wrap', () => {
    show()
    expect(within(dayItem(TODAY)).getByText(t.today)).toHaveClass('font-semibold', 'text-brand-strong')

    const exam = dayItem(EXAM_DATE)
    expect(exam.querySelector('svg[data-mark="exam"]')).toHaveClass(COLOR.text)
    expect(exam).not.toHaveTextContent(t.examDay)
    // Only the two short labels, each on one line.
    expect(exam.textContent).toBe(`${weekdayShort(EXAM_DATE)}${dayMonth(EXAM_DATE)}`)
    for (const label of exam.querySelectorAll('span.text-caption')) expect(label).toHaveClass('whitespace-nowrap')
    expect(exam.className).not.toMatch(/bg-brand/)

    const rest = dayItem(addDays(TODAY, 4))
    expect(rest.querySelector('[data-mark="rest"]')).toHaveClass('text-ink-muted')
    expect(rest).not.toHaveTextContent(t.restDay)
  })

  it('the legend lists the four signs with their words, hidden from screen readers', () => {
    const { container } = render(
      <Timeline examId="e1" colorIndex={1} examDate={EXAM_DATE} today={TODAY} restDays={0} range={timelineRange(TODAY, EXAM_DATE)} blocks={[]} error={null} onRetry={vi.fn()} />,
    )
    const legend = container.querySelector('[data-legend]')
    expect(legend).toHaveAttribute('aria-hidden', 'true')
    expect(Array.from(legend?.children ?? []).map((item) => item.textContent)).toEqual([
      t.legendPlanned,
      t.legendDone,
      t.legendRest,
      t.legendExam,
    ])
    // Each word has its sign beside it: two swatches and two icons.
    expect(legend?.querySelectorAll('svg')).toHaveLength(2)
    expect(legend?.querySelector(`.${COLOR.bar.split(' ').join('.')}`)).not.toBeNull()
    expect(legend?.querySelector('.bg-success')).not.toBeNull()
  })

  it('the chart scrolls inside its own box, never the page', () => {
    show()
    const box = screen.getByRole('list', { name: t.listLabel }).parentElement
    expect(box).toHaveClass('overflow-x-auto', 'snap-x', 'snap-mandatory')
    // A soft edge on the side that has more days is the cue that the row scrolls.
    expect(box).toHaveAttribute('data-scroll-cue')
    // The card around it is the surface, so only the chart scrolls.
    expect(screen.getAllByRole('region', { name: t.title })[0]).toHaveClass('rounded-card', 'border', 'border-line', 'bg-surface')
  })

  // S29 Task 3: the box is a group with a name of its own, so the page has one region "Until the exam" (the card) and
  // not two (axe landmark-unique).
  it('the scrolling box is a named, focusable group so the keyboard can scroll it', async () => {
    const user = userEvent.setup()
    show()
    const box = screen.getByRole('list', { name: t.listLabel }).parentElement
    const group = screen.getByRole('group', { name: 'Days until the exam, scrollable' })
    expect(group).toBe(box)
    expect(screen.getAllByRole('region', { name: t.title })).toHaveLength(1)
    expect(box).toHaveAttribute('tabindex', '0')
    await user.tab()
    expect(group).toHaveFocus()
    // The ring is drawn by the frame around the box (the fade masks the box itself, S58).
    expect(box?.parentElement?.className).toContain('has-[:focus-visible]:ring-2')
    expect(box?.parentElement?.className).toContain('has-[:focus-visible]:ring-brand')
  })

  it('today is the first day in DOM order', () => {
    show()
    const items = within(screen.getByRole('list', { name: t.listLabel })).getAllByRole('listitem')
    expect(items[0]).toBe(dayItem(TODAY))
    expect(items[1]).toBe(dayItem(addDays(TODAY, 1)))
  })

  it('the card says how much of the plan is done, beside its heading', () => {
    show()
    expect(screen.getByText(en.exams.exam.timeline.progress(42))).toBeInTheDocument()
    expect(within(screen.getAllByRole('region', { name: t.title })[0] as HTMLElement).getByRole('heading', { level: 2, name: t.title })).toBeInTheDocument()
  })

  it('in LTR today is the first day in the row, so the box opens on it at the left', () => {
    show()
    const list = screen.getByRole('list', { name: t.listLabel })
    const box = list.parentElement
    // No reversed row and no direction of its own: the scroll starts at the left, on day one.
    expect(list.className).not.toMatch(/reverse/)
    expect(list).not.toHaveAttribute('dir')
    expect(box).not.toHaveAttribute('dir')
    expect(within(list).getAllByRole('listitem')[0]).toBe(dayItem(TODAY))
  })

  it('a failed plan shows the error with a retry above the chart, and the days stay', () => {
    const { onRetry } = show({ blocks: [], error: new ApiError(500, 'internal', null, {}) })
    const alert = screen.getByRole('alert')
    const list = screen.getByRole('list', { name: t.listLabel })
    expect(alert.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    within(alert).getByRole('button', { name: en.common.retry }).click()
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('an exam that passed has no days: a quiet sentence, no chart and no legend', () => {
    const { container } = render(
      <Timeline examId="e1" examDate={addDays(TODAY, -1)} today={TODAY} restDays={1} range={timelineRange(TODAY, addDays(TODAY, -1))} blocks={[]} error={null} onRetry={vi.fn()} />,
    )
    expect(screen.getByText(t.noDays)).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(container.querySelector('[data-legend]')).toBeNull()
  })

  // S58 X4: jsdom has no layout, so the widths of the scrolling box are given here: 300px seen of a
  // row of `scrollWidth`.
  describe('the fade at the end of the row', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    function measure(scrollWidth: number) {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300)
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth)
    }

    function box() {
      const el = screen.getByRole('list', { name: t.listLabel }).parentElement
      if (el === null) throw new Error('no box')
      return el
    }

    it('a far exam fades the end while there are more days, and stops at the end of the row', () => {
      measure(900)
      const far = addDays(TODAY, 40)
      show({ examDate: far, range: timelineRange(TODAY, far) })
      expect(box()).toHaveAttribute('data-more-after', '')
      box().scrollLeft = 300
      fireEvent.scroll(box())
      expect(box()).toHaveAttribute('data-more-after', '')
      box().scrollLeft = 600
      fireEvent.scroll(box())
      expect(box()).not.toHaveAttribute('data-more-after')
      box().scrollLeft = 200
      fireEvent.scroll(box())
      expect(box()).toHaveAttribute('data-more-after', '')
    })

    it('a near exam that fits the box never fades', () => {
      measure(300)
      show()
      expect(box()).not.toHaveAttribute('data-more-after')
      fireEvent.scroll(box())
      expect(box()).not.toHaveAttribute('data-more-after')
    })

    it('measures again when the number of days changes, so the fade is never stale', () => {
      measure(300)
      const props = {
        examId: 'e1',
        examDate: EXAM_DATE,
        today: TODAY,
        restDays: 0,
        range: timelineRange(TODAY, EXAM_DATE),
        blocks: [],
        error: null,
        onRetry: vi.fn(),
      }
      const view = render(<Timeline {...props} />)
      expect(box()).not.toHaveAttribute('data-more-after')
      // The exam moved far off: more days, and now a row wider than the box.
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900)
      const far = addDays(TODAY, 40)
      view.rerender(<Timeline {...props} examDate={far} range={timelineRange(TODAY, far)} />)
      expect(box()).toHaveAttribute('data-more-after', '')
    })

    it('the focus ring is on the frame around the box, so the fade never hides it', () => {
      measure(900)
      show()
      expect(box().className).not.toContain('focus-visible:ring')
      expect(box().parentElement?.className).toContain('has-[:focus-visible]:ring-2')
    })
  })
})
