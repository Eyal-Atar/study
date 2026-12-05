import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { isolate } from '../i18n/bidi'
import { en } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { expectNoAxeViolations } from '../test/axe'
import { makeBlock, makeMe, USER_ID } from '../test/boardFixtures'
import { createFakeApi, problem, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { calendarPath, focusPath, NEXT_PATH } from './paths'
import type { Next, NextBlock } from './types'

// The missed card (W04 Task 8) on the main screen, through the real routes, against a fake server.
// The block was planned for 16:00 in Jerusalem (UTC+2 in November) and can still move to 18:00.

const TITLE = 'לתרגל מסלולים קצרים'
const RESCHEDULE = 'POST /blocks/b-missed/reschedule'

function block(overrides: Partial<NextBlock> = {}): NextBlock {
  return {
    ...makeBlock({
      id: 'b-missed',
      task_title: TITLE,
      task_kind: 'practice',
      exam_name: 'אלגוריתמים',
      starts_at: '2026-11-16T14:00:00Z',
      ends_at: '2026-11-16T14:45:00Z',
      study_date: '2026-11-16',
      state: 'overdue',
    }),
    minutes: 45,
    days_to_exam: 51,
    ...overrides,
  }
}

function missed(overrides: Partial<Next> = {}): Next {
  return {
    state: 'missed',
    date: '2026-11-16',
    block: block(),
    then: null,
    move_to: '2026-11-16T16:00:00Z',
    today: { total: 3, done: 0 },
    week: { days: [{ date: '2026-11-16', done: 0 }], done: 0 },
    ...overrides,
  }
}

function open(data: Next = missed(), setup: (fake: FakeApi) => void = () => undefined) {
  const fake = createFakeApi().on('GET /me', makeMe()).on('GET /next', data)
  setup(fake)
  const rendered = renderRoute(NEXT_PATH, { auth: createFakeAuth(fakeSession({ id: USER_ID })), api: fake.api })
  return { fake, ...rendered }
}

const user = userEvent.setup()
const title = () => screen.findByRole('heading', { level: 1, name: en.missed.title(TITLE) })
const line = (text: string) => screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === text)
const moved = { blocks: [], version_id: 'v2' }

afterEach(() => {
  onlineManager.setOnline(true)
  window.localStorage.clear()
})

describe('the missed card', () => {
  it('says what slipped, that it still fits today, and when it was planned', async () => {
    open()
    const heading = await title()
    expect(heading).toHaveClass('text-wn-title', 'font-wn-display', 'wrap-anywhere')
    // The name is the student's own content: it is isolated inside the sentence.
    expect(heading.textContent).toBe(`${isolate(TITLE)} slipped.`)
    expect(screen.getByText('Missed one')).toHaveClass('uppercase')
    expect(screen.getByText(en.missed.fitsToday)).toHaveClass('text-wn-lead', 'font-medium')
    expect(line('Planned for 16:00 · אלגוריתמים · 45 min')).toHaveClass('text-wn-body')
    // A coral card, with no chip of a length: the length is in the line.
    expect(heading.closest('.bg-wn-coral')).toHaveClass('flex-1', 'rounded-wn-card')
    expect(screen.getAllByText(/45 min/)).toHaveLength(1)
  })

  it('offers to do it now, to move it later today, to leave it for tomorrow, and the calendar', async () => {
    open()
    await title()
    expect(screen.getByRole('link', { name: en.missed.doNow })).toHaveAttribute('href', focusPath('b-missed'))
    expect(screen.getByRole('button', { name: 'Move it to 18:00' })).toHaveClass('min-h-15', 'bg-wn-white')
    expect(screen.getByRole('button', { name: en.missed.tomorrow })).toBeEnabled()
    expect(screen.getByRole('link', { name: en.common.calendar })).toHaveAttribute('href', calendarPath())
    // No dots of the day on this screen.
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('"Move it to 18:00" asks for a place later today', async () => {
    const { fake } = open(missed(), (f) => f.on(RESCHEDULE, moved))
    await title()
    await user.click(screen.getByRole('button', { name: 'Move it to 18:00' }))
    await waitFor(() => {
      expect(fake.calls('POST', '/blocks/b-missed/reschedule')).toEqual([
        { method: 'POST', path: '/blocks/b-missed/reschedule', body: { today_only: true } },
      ])
    })
    // The board was invalidated, so the screen asks again what is next.
    await waitFor(() => {
      expect(fake.calls('GET', '/next').length).toBeGreaterThan(1)
    })
  })

  it('"Tomorrow" asks for a place tomorrow', async () => {
    const { fake } = open(missed(), (f) => f.on(RESCHEDULE, moved))
    await title()
    await user.click(screen.getByRole('button', { name: en.missed.tomorrow }))
    await waitFor(() => {
      expect(fake.calls('POST', '/blocks/b-missed/reschedule')).toEqual([
        { method: 'POST', path: '/blocks/b-missed/reschedule', body: { tomorrow: true } },
      ])
    })
  })

  it('with no room left today has no move button and says what can be done', async () => {
    open(missed({ move_to: null }))
    await title()
    expect(screen.getByText('It happens. Do it now, or leave it for tomorrow.')).toBeInTheDocument()
    expect(he.missed.noRoomToday).toBe('זה קורה. אפשר לעשות עכשיו, או מחר.')
    expect(screen.queryByText(en.missed.fitsToday)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Move it to/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: en.missed.doNow })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.missed.tomorrow })).toBeEnabled()
    await expectNoAxeViolations()
  })

  it('names the day of a block missed on an earlier day', async () => {
    open(missed({ block: block({ starts_at: '2026-11-15T14:00:00Z', ends_at: '2026-11-15T14:45:00Z', study_date: '2026-11-15' }) }))
    await title()
    expect(line('Planned for Sun, 15 November, 16:00 · אלגוריתמים · 45 min')).toBeInTheDocument()
  })

  it('draws a name longer than 28 characters a size down', async () => {
    const long = 'תרגול: תכנון דינמי, בעיית התרמיל ותת-מחרוזת משותפת'
    open(missed({ block: block({ task_title: long }) }))
    const heading = await screen.findByRole('heading', { level: 1, name: en.missed.title(long) })
    expect(heading).toHaveClass('text-wn-title-sm')
    expect(heading).not.toHaveClass('text-wn-title')
  })

  it('holds every control while a move is out', async () => {
    let answer: (value: unknown) => void = () => undefined
    open(missed(), (f) =>
      f.on(
        RESCHEDULE,
        () =>
          new Promise((resolve) => {
            answer = resolve
          }),
      ),
    )
    await title()
    await user.click(screen.getByRole('button', { name: en.missed.tomorrow }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.missed.tomorrow })).toBeDisabled()
    })
    expect(screen.getByRole('button', { name: en.missed.doNow })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move it to 18:00' })).toBeDisabled()
    expect(screen.getByRole('button', { name: en.common.calendar })).toBeDisabled()
    act(() => {
      answer(moved)
    })
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.missed.tomorrow })).toBeEnabled()
    })
  })

  it('says so when no place was found, and a plain failure for any other error', async () => {
    let code = 'placement_failed'
    open(missed(), (f) => f.on(RESCHEDULE, () => problem(code === 'placement_failed' ? 409 : 500, code)))
    await title()
    await user.click(screen.getByRole('button', { name: en.missed.tomorrow }))
    const note = (await screen.findByText(en.next.noRoom)).closest('p')
    expect(note).toHaveAttribute('role', 'status')
    await expectNoAxeViolations()
    code = 'internal_error'
    await user.click(screen.getByRole('button', { name: 'Move it to 18:00' }))
    expect(await screen.findByText(en.common.actionError)).toBeInTheDocument()
  })

  it.each([
    ['en', en, undefined],
    ['he', he, 'he'],
  ] as const)('keeps Tomorrow on when Move fails with no time today (%s)', async (_name, dict, locale) => {
    if (locale) window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    open(missed(), (f) => {
      if (locale) f.on('GET /me', { ...makeMe(), locale })
      f.on(RESCHEDULE, (call: { body: unknown }) =>
        JSON.stringify(call.body).includes('tomorrow') ? moved : problem(409, 'placement_failed', { reason: 'no_time_today' }),
      )
    })
    await screen.findByRole('heading', { level: 1, name: dict.missed.title(TITLE) })
    await user.click(screen.getByRole('button', { name: dict.missed.moveTo('18:00') }))
    expect(await screen.findByText(dict.next.noRoom)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: dict.missed.tomorrow })).toBeEnabled()
  })

  it('without a network the two moves are off and "Do it now" is on', async () => {
    open()
    await title()
    act(() => {
      onlineManager.setOnline(false)
    })
    await waitFor(() => {
      expect(document.querySelector('[data-offline-notice]')).toHaveTextContent(en.common.offline)
    })
    expect(screen.getByRole('button', { name: 'Move it to 18:00' })).toBeDisabled()
    expect(screen.getByRole('button', { name: en.missed.tomorrow })).toBeDisabled()
    expect(screen.getByRole('link', { name: en.missed.doNow })).toHaveAttribute('href', focusPath('b-missed'))
    expect(screen.getByRole('link', { name: en.common.calendar })).toBeInTheDocument()
  })

  it('has no axe violation, in English', async () => {
    open()
    await title()
    await expectNoAxeViolations()
  })
})

describe('the missed card, in Hebrew', () => {
  function openHebrew(data: Next = missed()) {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    return open(data, (fake) => fake.on('GET /me', { ...makeMe(), locale: 'he' }))
  }

  it('speaks Hebrew, with the name isolated in the title', async () => {
    openHebrew()
    const heading = await screen.findByRole('heading', { level: 1, name: he.missed.title(TITLE) })
    expect(heading.textContent).toBe(`התפספס: ${isolate(TITLE)}`)
    expect(document.documentElement).toHaveAttribute('dir', 'rtl')
    expect(screen.getByText('פספוס אחד')).toBeInTheDocument()
    expect(screen.getByText(he.missed.fitsToday)).toBeInTheDocument()
    expect(line('תוכנן ל-16:00 · אלגוריתמים · 45 דק׳')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'לעשות עכשיו' })).toHaveAttribute('href', focusPath('b-missed'))
    expect(screen.getByRole('button', { name: 'להזיז ל-18:00' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'מחר' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'יומן' })).toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('names the day of a block missed on an earlier day', async () => {
    openHebrew(missed({ block: block({ starts_at: '2026-11-15T14:00:00Z', ends_at: '2026-11-15T14:45:00Z', study_date: '2026-11-15' }) }))
    await screen.findByRole('heading', { level: 1, name: he.missed.title(TITLE) })
    expect(line('תוכנן: יום א׳, 15 בנובמבר, 16:00 · אלגוריתמים · 45 דק׳')).toBeInTheDocument()
  })
})
