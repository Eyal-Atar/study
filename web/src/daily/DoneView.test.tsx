import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { LocaleProvider } from '../i18n/LocaleProvider'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import { makeBlock } from '../test/boardFixtures'
import type { AfterDone } from './afterDone'
import { DoneView } from './DoneView'
import { focusPath, NEXT_PATH } from './paths'
import type { Next, NextBlock } from './types'

// The screen after "Done" (W04 Task 11, Done.dc.html): Sunday 15 to Saturday 21 Nov 2026, seen from
// Wednesday the 18th. The view is given what afterDone() worked out at the press and draws that alone.
const TODAY = '2026-11-18'
const DATES = ['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21']
const TITLE = 'לתרגל מסלולים קצרים'
const THEN_TITLE = 'חזרה: עצי חיפוש'

function week(done: number[]): Next['week'] {
  return { days: DATES.map((date, index) => ({ date, done: done[index] ?? 0 })), done: done.reduce((sum, count) => sum + count, 0) }
}

const THEN: NextBlock = {
  ...makeBlock({ id: 'b-b', task_title: THEN_TITLE, task_kind: 'review', exam_name: 'הסתברות' }),
  minutes: 30,
  days_to_exam: 20,
}

function after(overrides: Partial<AfterDone> = {}): AfterDone {
  return { left: 2, week: week([2, 0, 1, 1]), day: TODAY, then: THEN, ...overrides }
}

function show(value: AfterDone = after(), locale: 'en' | 'he' = 'en') {
  if (locale === 'he') window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
  return render(
    <MemoryRouter>
      <LocaleProvider>
        <DoneView title={TITLE} after={value} today={TODAY} />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

const heading = (name = 'Done.') => screen.getByRole('heading', { level: 1, name })

afterEach(() => {
  window.localStorage.clear()
})

describe('DoneView', () => {
  it('is the lilac screen: the logo, the mark of done, "Done." and what was done', () => {
    const { container } = show()
    expect(container.querySelector('.bg-wn-lilac')).not.toBeNull()
    expect(screen.getByText('whatsnext')).toHaveAttribute('dir', 'ltr')
    const h1 = heading()
    expect(h1).toHaveClass('font-wn-display', 'text-wn-title-lg', 'font-semibold', 'wn-rise')
    const said = screen.getByText((_, el) => el?.tagName === 'P' && el.classList.contains('text-wn-lead'))
    // The name of the task is the student's own text, kept apart from the sentence around it.
    expect(said.textContent.replace(/[⁦-⁩]/g, '')).toBe(`${TITLE}, done. 2 left today.`)
    expect(said.textContent).toMatch(/[⁦-⁨]/)
    // The text on lilac is black, never the grey of a light surface.
    expect(said.closest('.text-wn-ink')).not.toBeNull()
    for (const grey of container.querySelectorAll('.text-wn-muted')) expect(grey.closest('.bg-wn-white')).not.toBeNull()
  })

  it('takes the focus to "Done.", so a screen reader says it', () => {
    show()
    expect(heading()).toHaveAttribute('tabindex', '-1')
    expect(heading()).toHaveFocus()
  })

  it.each([
    [0, 'Nothing left today.'],
    [1, 'One left today.'],
    [2, '2 left today.'],
  ])('with %i left it says "%s"', (left, text) => {
    show(after({ left }))
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent.endsWith(` ${text}`))).toBeInTheDocument()
  })

  it('shows the week with today marked, and today grows in after the rest', () => {
    show()
    const row = screen.getByRole('img', { name: 'This week: done on Sunday, Tuesday and today.' })
    const today = row.children[3]?.children[0] as HTMLElement
    expect(today).toHaveClass('bg-wn-lime', 'text-wn-ink', 'wn-pop')
    expect(today.style.getPropertyValue('--delay')).toBe('0.9s')
    expect(today.querySelector('svg')).not.toBeNull()
    expect(screen.getByText('4 things done this week.')).toBeInTheDocument()
  })

  it('a missed block of an earlier day: that day grows in, and today shows no check', () => {
    show(after({ week: week([1, 0, 0, 0]), day: '2026-11-15' }))
    const row = screen.getByRole('img', { name: 'This week: done on Sunday.' })
    const sunday = row.children[0]?.children[0] as HTMLElement
    const today = row.children[3]?.children[0] as HTMLElement
    expect(sunday).toHaveClass('wn-pop')
    expect(today).not.toHaveClass('wn-pop')
    expect(today.querySelector('svg')).toBeNull()
  })

  it('a block of a day not in the week shown: no circle grows in', () => {
    const { container } = show(after({ week: week([0, 0, 0, 0]), day: null }))
    expect(screen.getByRole('img').querySelector('.wn-pop')).toBeNull()
    expect(container.querySelector('.size-22 > .wn-pop')).not.toBeNull()
  })

  it('with a block after it: the white card of "Then", Keep going to its focus screen, and Enough for today to the main screen', () => {
    show()
    const card = screen.getByText('Then').closest('.bg-wn-white') as HTMLElement
    expect(card).toHaveClass('rounded-wn-row-lg', 'px-5.5', 'py-4.5', 'flex', 'flex-col', 'gap-1.5')
    expect(screen.getByText('Then')).toHaveClass('uppercase')
    expect(screen.getByText('Then').closest('.text-wn-muted')).not.toBeNull()
    expect(screen.getByText(THEN_TITLE).closest('p')).toHaveClass('text-wn-button', 'font-semibold')
    const sub = screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'הסתברות · 30 min')
    expect(sub).toHaveClass('text-wn-body')
    expect(sub.querySelector('.text-wn-muted')).not.toBeNull()
    const go = screen.getByRole('link', { name: 'Keep going' })
    expect(go).toHaveAttribute('href', focusPath('b-b'))
    expect(go).toHaveClass('min-h-17', 'bg-wn-ink', 'text-wn-white')
    expect(go.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Enough for today' })).toHaveAttribute('href', NEXT_PATH)
    // 48px high as on the canvas: it keeps Keep going and the card where the canvas has them.
    expect(screen.getByRole('link', { name: 'Enough for today' })).toHaveClass('min-h-12')
    expect(screen.queryByRole('link', { name: 'That’s it for today' })).not.toBeInTheDocument()
  })

  it('with nothing after it: one button, "That’s it for today", to the main screen', () => {
    show(after({ left: 0, then: null }))
    expect(screen.getByRole('link', { name: 'That’s it for today' })).toHaveAttribute('href', NEXT_PATH)
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.queryByText('Then')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Keep going' })).not.toBeInTheDocument()
  })

  it('comes in as on the canvas: the title, the sentence, the week and the bottom, each a little later; the mark at once', () => {
    const { container } = show()
    const delays = Array.from(container.querySelectorAll<HTMLElement>('.wn-rise')).map((el) => el.className.match(/\[--delay:([\d.]+s)\]/)?.[1] ?? 'default')
    // .wn-rise waits 0.25s by itself (motion.css); the last one ends at 0.6s + 0.45s.
    expect(delays).toEqual(['default', '0.35s', '0.45s', '0.6s'])
    const mark = container.querySelector('.size-22 > .wn-pop')
    expect(mark).not.toBeNull()
    // --delay is inherited: nothing around the big circle may set one, or it would wait for it.
    for (let el = mark?.parentElement ?? null; el !== null; el = el.parentElement) {
      expect(el.className).not.toContain('--delay')
      expect(el.style.getPropertyValue('--delay')).toBe('')
    }
    expect(container.querySelectorAll('.wn-fly')).toHaveLength(6)
  })

  it('uses logical sides alone, so Hebrew mirrors it', () => {
    const { container } = show()
    expect(container.innerHTML).not.toMatch(/\b[mp][lr]-|\b(left|right)-|text-(left|right)/)
  })

  it('speaks Hebrew', () => {
    show(after(), 'he')
    expect(heading('בוצע.')).toHaveFocus()
    const said = screen.getByText((_, el) => el?.tagName === 'P' && el.classList.contains('text-wn-lead'))
    expect(said.textContent.replace(/[⁦-⁩]/g, '')).toBe(`${TITLE}: בוצע. נשארו עוד 2 להיום.`)
    expect(screen.getByRole('img', { name: 'השבוע: בוצע בימים יום ראשון, יום שלישי והיום.' })).toBeInTheDocument()
    expect(screen.getByText('אחר כך')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'הסתברות · 30 דק׳')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'להמשיך' })).toHaveAttribute('href', focusPath('b-b'))
    expect(screen.getByRole('link', { name: 'מספיק להיום' })).toHaveAttribute('href', NEXT_PATH)
    // The logo is a name: left to right in Hebrew too.
    expect(screen.getByText('whatsnext')).toHaveAttribute('dir', 'ltr')
  })

  it('in Hebrew with nothing after it: "זהו להיום"', () => {
    show(after({ left: 0, then: null }), 'he')
    expect(screen.getByRole('link', { name: 'זהו להיום' })).toHaveAttribute('href', NEXT_PATH)
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent.endsWith(' לא נשאר כלום להיום.'))).toBeInTheDocument()
  })

  it('has no axe violation, in English and in Hebrew, with and without a block after it', async () => {
    for (const locale of ['en', 'he'] as const) {
      for (const value of [after(), after({ left: 0, then: null })]) {
        const { container, unmount } = show(value, locale)
        await expectNoAxeViolations(container, { fragment: true })
        unmount()
        window.localStorage.clear()
      }
    }
  })
})
