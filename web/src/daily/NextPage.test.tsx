import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import { makeBlock, makeMe, USER_ID } from '../test/boardFixtures'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { ADD_PATH, calendarPath, focusPath, NEXT_PATH } from './paths'
import type { Next, NextBlock } from './types'

// The main screen (W04 Task 7) through the real routes and providers, against a fake server.

const TITLE = 'לתרגל מסלולים קצרים'
const WHY_EN = `Exam in 51 days. ${en.next.why.phase_practice}`

function block(overrides: Partial<NextBlock> = {}): NextBlock {
  return {
    ...makeBlock({ id: 'b-next', task_title: TITLE, task_kind: 'practice', exam_name: 'אלגוריתמים', why: { code: 'phase_practice' } }),
    minutes: 45,
    days_to_exam: 51,
    ...overrides,
  }
}

function next(overrides: Partial<Next> = {}): Next {
  return {
    state: 'task',
    date: '2026-11-16',
    block: block(),
    then: null,
    move_to: null,
    today: { total: 3, done: 0 },
    week: { days: [{ date: '2026-11-16', done: 0 }], done: 0 },
    ...overrides,
  }
}

function open(data: Next = next(), setup: (fake: FakeApi) => void = () => undefined) {
  const fake = createFakeApi().on('GET /me', makeMe()).on('GET /next', data)
  setup(fake)
  const rendered = renderRoute(NEXT_PATH, { auth: createFakeAuth(fakeSession({ id: USER_ID })), api: fake.api })
  return { fake, ...rendered }
}

const user = userEvent.setup()
const title = () => screen.findByRole('heading', { level: 1, name: TITLE })
// A line whose words are spread over several nodes (the kind, the part and the exam's name).
const line = (text: string) => screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === text)

afterEach(() => {
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('NextPage, the next thing', () => {
  it('shows the task: its title, what it is, why now, and Start to its focus screen', async () => {
    open()
    expect(await title()).toHaveClass('text-wn-title')
    expect(screen.getByRole('link', { name: en.next.start })).toHaveAttribute('href', focusPath('b-next'))
    expect(line('Practice · אלגוריתמים')).toBeInTheDocument()
    expect(screen.getByText(WHY_EN)).toBeInTheDocument()
    expect(screen.getByText('Next')).toBeInTheDocument()
    expect(screen.getByText('45 min')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.common.calendar })).toHaveAttribute('href', calendarPath())
    // Until the add screen is built (W05) the plus leads to the exams, and paths.ts is where that is written.
    expect(ADD_PATH).toBe('/exams')
    expect(screen.getByRole('link', { name: en.common.add })).toHaveAttribute('href', ADD_PATH)
  })

  it('stands alone: no navigation bar of the old shell around it', async () => {
    open()
    await title()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })

  it('names the part of a task that was split', async () => {
    open(next({ block: block({ part_index: 2, part_count: 3 }) }))
    await title()
    expect(line('Practice · Part 2 of 3 · אלגוריתמים')).toBeInTheDocument()
  })

  it('leaves the days out of the reason once the exam date has passed', async () => {
    open(next({ block: block({ days_to_exam: -1 }) }))
    await title()
    expect(screen.getByText(en.next.why.phase_practice)).toBeInTheDocument()
    expect(screen.queryByText(/Exam in/)).not.toBeInTheDocument()
  })

  it('draws a title of up to 28 characters large, and a longer one a size down', async () => {
    const long = 'תרגול: תכנון דינמי, בעיית התרמיל ותת-מחרוזת משותפת'
    open(next({ block: block({ task_title: long }) }))
    const heading = await screen.findByRole('heading', { level: 1, name: long })
    expect(heading).toHaveClass('text-wn-title-sm', 'wrap-anywhere')
    expect(heading).not.toHaveClass('text-wn-title')
  })

  it('shows a dot for every block of today, the current one long', async () => {
    open(next({ today: { total: 3, done: 1 } }))
    await title()
    const dots = screen.getByRole('img', { name: '2 of 3 today' })
    expect(dots).toHaveAttribute('dir', 'ltr')
    expect(dots.children).toHaveLength(3)
    expect(dots.children[1]).toHaveClass('w-5.5', 'bg-wn-ink')
    expect(dots.children[0]).toHaveClass('w-1.5', 'bg-wn-faint')
    expect(dots.children[2]).toHaveClass('w-1.5', 'bg-wn-faint')
  })

  it('writes the count in words when there are more than 8 blocks', async () => {
    open(next({ today: { total: 10, done: 0 } }))
    await title()
    expect(screen.queryByRole('img', { name: '1 of 10 today' })).not.toBeInTheDocument()
    expect(screen.getByText('1 of 10 today')).toBeInTheDocument()
  })

  it('a practice exam is the same card, named "Practice exam"', async () => {
    open(next({ state: 'simulation', block: block({ task_kind: 'simulation', why: { code: 'simulation_spread' } }) }))
    await title()
    expect(line('Practice exam · אלגוריתמים')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.next.start })).toHaveAttribute('href', focusPath('b-next'))
    await expectNoAxeViolations()
  })

  it('has no axe violation, in English', async () => {
    open()
    await title()
    await expectNoAxeViolations()
  })
})

describe('NextPage, the other states', () => {
  it('a missed block takes the place of the next thing', async () => {
    open(next({ state: 'missed', block: block({ state: 'overdue' }), move_to: null }))
    expect(await screen.findByRole('heading', { level: 1, name: en.missed.title(TITLE) })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.missed.doNow })).toHaveAttribute('href', focusPath('b-next'))
    expect(screen.queryByRole('link', { name: en.next.start })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.next.notNow })).not.toBeInTheDocument()
  })

  it('a day with nothing left shows the quiet card, and under it the calendar alone', async () => {
    open(next({ state: 'day_done', block: null, today: { total: 3, done: 3 }, week: { days: [{ date: '2026-11-16', done: 3 }], done: 3 } }))
    expect(await screen.findByRole('heading', { level: 1, name: en.dayDone.title })).toBeInTheDocument()
    expect(screen.getByText('3 things done today.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'This week: done today.' })).toBeInTheDocument()
    const calendar = screen.getByRole('link', { name: en.common.calendar })
    expect(calendar).toHaveAttribute('href', calendarPath())
    // It keeps the far side, where it sits in the other states.
    expect(calendar.parentElement).toHaveClass('justify-end')
    expect(calendar.parentElement?.children).toHaveLength(1)
    expect(screen.queryByRole('button', { name: en.next.notNow })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: en.next.start })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.common.add })).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('the day that is done speaks Hebrew too', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    open(next({ state: 'day_done', block: null, today: { total: 1, done: 1 }, week: { days: [{ date: '2026-11-16', done: 1 }], done: 1 } }), (fake) =>
      fake.on('GET /me', { ...makeMe(), locale: 'he' }),
    )
    expect(await screen.findByRole('heading', { level: 1, name: he.dayDone.title })).toBeInTheDocument()
    expect(screen.getByText('דבר אחד בוצע היום.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'השבוע: בוצע היום.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'יומן' })).toBeInTheDocument()
    await expectNoAxeViolations()
  })
})

describe('NextPage, in Hebrew', () => {
  it('speaks Hebrew, right to left', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    open(next(), (fake) => fake.on('GET /me', { ...makeMe(), locale: 'he' }))
    await title()
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(document.documentElement).toHaveAttribute('lang', 'he')
    expect(screen.getByRole('link', { name: 'להתחיל' })).toHaveAttribute('href', focusPath('b-next'))
    expect(screen.getByRole('button', { name: 'לא עכשיו' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'יומן' })).toBeInTheDocument()
    expect(line('תרגול · אלגוריתמים')).toBeInTheDocument()
    expect(screen.getByText(`המבחן בעוד 51 ימים. ${he.next.why.phase_practice}`)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '1 מתוך 3 היום' })).toHaveAttribute('dir', 'ltr')
    await expectNoAxeViolations()
  })
})

describe('NextPage, "Not now"', () => {
  it('defers the block to its next free place', async () => {
    const { fake } = open(next(), (f) => f.on('POST /blocks/b-next/defer', { blocks: [], version_id: 'v2' }))
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    await waitFor(() => {
      expect(fake.calls('POST', '/blocks/b-next/defer')).toEqual([{ method: 'POST', path: '/blocks/b-next/defer', body: { to: 'next' } }])
    })
    // The board was invalidated, so the screen asks again what is next.
    await waitFor(() => {
      expect(fake.calls('GET', '/next').length).toBeGreaterThan(1)
    })
  })

  it('holds the three controls while the request is out', async () => {
    let answer: (value: unknown) => void = () => undefined
    open(next(), (f) =>
      f.on(
        'POST /blocks/b-next/defer',
        () =>
          new Promise((resolve) => {
            answer = resolve
          }),
      ),
    )
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.next.notNow })).toBeDisabled()
    })
    expect(screen.getByRole('button', { name: en.next.start })).toBeDisabled()
    expect(screen.getByRole('button', { name: en.common.calendar })).toBeDisabled()
    act(() => {
      answer({ blocks: [], version_id: null })
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.next.notNow })).toBeEnabled()
    })
    expect(screen.getByRole('link', { name: en.next.start })).toBeInTheDocument()
  })

  it('says so when there is no other time for it', async () => {
    open(next(), (f) => f.on('POST /blocks/b-next/defer', problem(409, 'placement_failed')))
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    const note = (await screen.findByText(en.next.noRoom)).closest('p')
    expect(note).toHaveAttribute('role', 'status')
    // It starts where the words of "Not now" start: 8px into the column (4px of the row, 4px of the button).
    expect(note).toHaveClass('px-2')
    expect(note).not.toHaveClass('px-1')
    await expectNoAxeViolations()
  })

  it('says a plain failure for any other error', async () => {
    open(next(), (f) => f.on('POST /blocks/b-next/defer', problem(500, 'internal_error')))
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    expect(await screen.findByText(en.common.actionError)).toBeInTheDocument()
    expect(screen.queryByText(/^Moved to/)).not.toBeInTheDocument()
  })
})

// Final review I1: after "Not now" the screen says where the block went, also when the same block
// stays the next thing (the last block of the day) and the screen would look the same.
describe('NextPage, where "Not now" moved it', () => {
  // The block of the fixture is 14:00 to 15:00 in Jerusalem; the server puts it after its end.
  const MOVED = block({ starts_at: '2026-11-16T13:00:00Z', ends_at: '2026-11-16T14:00:00Z' })
  const TOMORROW = block({ starts_at: '2026-11-17T07:00:00Z', ends_at: '2026-11-17T08:00:00Z', study_date: '2026-11-17' })

  it('the same block still next: "Moved to 15:00.", read out as a status', async () => {
    open(next(), (f) =>
      f.on('POST /blocks/b-next/defer', () => {
        f.on('GET /next', next({ block: MOVED }))
        return { blocks: [MOVED], version_id: 'v2' }
      }),
    )
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    const note = (await screen.findByText('Moved to 15:00.')).closest('p')
    expect(note).toHaveAttribute('role', 'status')
    expect(screen.getByRole('button', { name: en.next.notNow })).toBeEnabled()
    await expectNoAxeViolations()
  })

  it('another block next: the line is there too, over the new card', async () => {
    const other = block({ id: 'b-other', task_id: 'task-other', task_title: 'חזרה: עצי חיפוש', starts_at: '2026-11-16T12:30:00Z' })
    const later = block({ starts_at: '2026-11-16T16:00:00Z', ends_at: '2026-11-16T17:00:00Z' })
    open(next(), (f) =>
      f.on('POST /blocks/b-next/defer', () => {
        f.on('GET /next', next({ block: other }))
        return { blocks: [later], version_id: 'v2' }
      }),
    )
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    expect(await screen.findByRole('heading', { level: 1, name: 'חזרה: עצי חיפוש' })).toBeInTheDocument()
    expect(screen.getByText('Moved to 18:00.')).toBeInTheDocument()
  })

  it('to tomorrow: "Moved to tomorrow, 09:00.", also when the day is then done', async () => {
    open(next(), (f) =>
      f.on('POST /blocks/b-next/defer', () => {
        f.on('GET /next', next({ state: 'day_done', block: null, today: { total: 3, done: 3 } }))
        return { blocks: [TOMORROW], version_id: 'v2' }
      }),
    )
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    const note = (await screen.findByText('Moved to tomorrow, 09:00.')).closest('p')
    expect(note).toHaveAttribute('role', 'status')
  })

  it('takes the moved block among the other parts of the task: the first one after the old end', async () => {
    const earlier = block({ id: 'b-part1', starts_at: '2026-11-16T08:00:00Z', ends_at: '2026-11-16T09:00:00Z', status: 'done', state: 'done' })
    const later = block({ id: 'b-part3', starts_at: '2026-11-16T18:00:00Z', ends_at: '2026-11-16T19:00:00Z' })
    open(next(), (f) => f.on('POST /blocks/b-next/defer', { blocks: [earlier, MOVED, later], version_id: 'v2' }))
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    expect(await screen.findByText('Moved to 15:00.')).toBeInTheDocument()
  })

  it('an answer with no place in it: the time is taken from GET /next when it shows the same task later', async () => {
    open(next(), (f) =>
      f.on('POST /blocks/b-next/defer', () => {
        f.on('GET /next', next({ block: MOVED }))
        return { blocks: [], version_id: 'v2' }
      }),
    )
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    expect(await screen.findByText('Moved to 15:00.')).toBeInTheDocument()
  })

  it('with no way to know where: "Moved to later."', async () => {
    open(next(), (f) => f.on('POST /blocks/b-next/defer', { blocks: [], version_id: 'v2' }))
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    expect(await screen.findByText('Moved to later.')).toBeInTheDocument()
  })

  it('the next press takes the line away until its own answer is here', async () => {
    let answer: (value: unknown) => void = () => undefined
    let presses = 0
    open(next(), (f) =>
      f.on('POST /blocks/b-next/defer', () => {
        presses += 1
        if (presses === 1) return { blocks: [MOVED], version_id: 'v2' }
        return new Promise((resolve) => {
          answer = resolve
        })
      }),
    )
    await title()
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    await screen.findByText('Moved to 15:00.')
    await user.click(screen.getByRole('button', { name: en.next.notNow }))
    await waitFor(() => {
      expect(screen.queryByText('Moved to 15:00.')).not.toBeInTheDocument()
    })
    act(() => {
      answer({ blocks: [], version_id: null })
    })
    expect(await screen.findByText('Moved to later.')).toBeInTheDocument()
  })

  it('in Hebrew: "עבר ל-15:00." and "עבר למחר, 09:00."', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    let presses = 0
    open(next(), (f) => {
      f.on('GET /me', { ...makeMe(), locale: 'he' })
      f.on('POST /blocks/b-next/defer', () => {
        presses += 1
        return { blocks: [presses === 1 ? MOVED : TOMORROW], version_id: 'v2' }
      })
    })
    await title()
    await user.click(screen.getByRole('button', { name: 'לא עכשיו' }))
    expect(await screen.findByText('עבר ל-15:00.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'לא עכשיו' }))
    expect(await screen.findByText('עבר למחר, 09:00.')).toBeInTheDocument()
  })
})

describe('NextPage, without a network', () => {
  it('shows the saved plan with a line that says so; "Not now" is off and Start is on', async () => {
    open()
    await title()
    expect(document.querySelector('[data-offline-notice]')).toBeNull()
    act(() => {
      onlineManager.setOnline(false)
    })
    const notice = await waitFor(() => {
      const found = document.querySelector('[data-offline-notice]')
      expect(found).not.toBeNull()
      return found
    })
    expect(notice).toHaveTextContent(en.common.offline)
    expect(notice).toHaveAttribute('role', 'status')
    expect(screen.getByRole('button', { name: en.next.notNow })).toBeDisabled()
    expect(screen.getByRole('link', { name: en.next.start })).toHaveAttribute('href', focusPath('b-next'))
    expect(screen.getByRole('link', { name: en.common.calendar })).toBeInTheDocument()
    await expectNoAxeViolations()
  })
})

describe('NextPage, loading and error', () => {
  it('while it loads: the top bar and a heading for screen readers, no skeleton', async () => {
    open(next(), (f) => f.on('GET /next', () => new Promise(() => undefined)))
    // The screen's own top row: the gate's screen while GET /me loads has a "Loading" heading too.
    expect(await screen.findByRole('link', { name: en.common.add })).toBeInTheDocument()
    const heading = screen.getByRole('heading', { level: 1, name: en.common.loading })
    expect(heading).toHaveClass('sr-only')
    // The focus follows this title to the loaded screen (useRouteFocus), and only this kind.
    expect(heading).toHaveAttribute('data-route-focus', 'loading')
    expect(screen.queryByRole('link', { name: en.next.start })).not.toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('when it fails: says so, and "Try again" asks again', async () => {
    let fail = true
    const { fake } = open(next(), (f) => f.on('GET /next', () => (fail ? problem(500, 'internal_error') : next())))
    expect(await screen.findByRole('heading', { level: 1, name: en.common.loadError })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(en.common.loadError)
    // The words and the button start at the edge of the column, like the card of the other states.
    expect(screen.getByRole('alert').className).not.toMatch(/\bp[xse]-/)
    expect(screen.getByRole('link', { name: en.common.add })).toBeInTheDocument()
    await expectNoAxeViolations()
    const before = fake.calls('GET', '/next').length
    fail = false
    await user.click(screen.getByRole('button', { name: en.common.retry }))
    expect(await title()).toBeInTheDocument()
    expect(fake.calls('GET', '/next').length).toBeGreaterThan(before)
  })

  it('the error screen speaks Hebrew too', async () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    open(next(), (f) => f.on('GET /next', problem(500, 'internal_error')))
    expect(await screen.findByText(he.common.loadError)).toBeInTheDocument()
    expect(within(document.body).getByRole('button', { name: he.common.retry })).toBeInTheDocument()
    await expectNoAxeViolations()
  })
})
