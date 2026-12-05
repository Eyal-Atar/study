import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent, type UserEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Me, MePatch } from '../api/me'
import { codeText } from '../i18n/codes'
import { meTimeText } from '../commitments/model'
import { en } from '../i18n/en'
import { COMPLETED_AT, examFixture, meFixture, previewFixture } from '../test/onboardingFixtures'
import { createFakeApi, problem, type ApiCall, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { renderRoute } from '../test/renderRoute'
import { createFakeStorage } from '../test/fakeStorage'
import { AppProviders } from '../app/AppProviders'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ReplanOfferProvider } from '../plan/ReplanOffer'
import { SettingsPage } from './SettingsPage'
import { expectNoAxeViolations } from '../test/axe'

const t = en.settings.preferences
const s = en.settingsScreen
const r = s.prefs

function server(overrides: Partial<Me> = {}, planAffected = false) {
  const me = meFixture({ onboarding_completed_at: COMPLETED_AT, ...overrides })
  return createFakeApi()
    .on('GET /me', me)
    .on('GET /exams', [examFixture()])
    .on('GET /commitments', { commitments: [] })
    .on('PATCH /me', (call: ApiCall) => ({
      ...me,
      ...(call.body as MePatch),
      plan_affected: planAffected,
    }))
    .on('POST /plan/replan', previewFixture())
}

function open(fake: FakeApi, path = '/settings', queryClient?: QueryClient) {
  return renderRoute(path, {
    auth: createFakeAuth(fakeSession()),
    api: fake.api,
    ...(queryClient === undefined ? {} : { queryClient }),
  })
}

function group(name: string) {
  return screen.getByRole('radiogroup', { name })
}

// The rows of Study preferences are closed until pressed: a row is a button named by its title and
// its summary ("Hours a day 4 hours").
async function openRow(user: UserEvent, title: string) {
  const row = screen.getByRole('button', { name: new RegExp(`^${title}`) })
  if (row.getAttribute('aria-expanded') !== 'true') await user.click(row)
}

// The name of a row button: its title and its summary (the space between them is the browser's).
function rowName(title: string, summary: string) {
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^${escape(title)}\\s*${escape(summary)}$`)
}

function hours() {
  return within(screen.getByRole('group', { name: t.hoursQuestion })).getByRole('status')
}

function saveButton() {
  return screen.getByRole('button', { name: t.save })
}

// A TimeField is a group named by its label, holding an hour and a minute segment (spinbuttons).
function timeField(name: string) {
  return screen.getByRole('group', { name })
}

// Types a whole 'HH:MM' into the two segments: the hour segment moves on to the minutes by itself.
async function setTime(user: UserEvent, name: string, time: string) {
  const [hour] = within(timeField(name)).getAllByRole('spinbutton') as [HTMLElement, HTMLElement]
  await user.click(hour)
  await user.keyboard(time.replace(':', ''))
}

async function ready() {
  await screen.findByRole('heading', { level: 1, name: en.settings.title })
  await screen.findByRole('button', { name: new RegExp(`^${r.hours}`) })
}

function patches(fake: FakeApi) {
  return fake.calls('PATCH', '/me').map((c) => c.body)
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('SettingsPage preferences', () => {
  it('the preference rows are 44px buttons (S62)', async () => {
    open(server({}))
    await ready()
    expect(screen.getByRole('button', { name: new RegExp(`^${r.hours}`) })).toHaveClass('min-h-touch')
  })

  it('shows the current values', async () => {
    open(
      server({
        wake_time: '07:30',
        sleep_time: '23:30',
        study_start_delay_minutes: 30,
        rest_days_before_exam: 2,
      }),
    )
    await ready()
    const user = userEvent.setup()
    for (const title of [r.hours, r.when, r.meTime, r.rest, r.day, r.delay]) await openRow(user, title)
    expect(hours()).toHaveTextContent(en.onboardingSchedule.hours(4))
    expect(screen.getByRole('checkbox', { name: new RegExp(en.onboardingSchedule.windows.morning.label) })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: new RegExp(en.onboardingSchedule.windows.afternoon.label) })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: new RegExp(en.onboardingSchedule.windows.evening.label) })).not.toBeChecked()
    expect(timeField(t.wakeTime)).toHaveTextContent('07:30')
    expect(timeField(t.sleepTime)).toHaveTextContent('23:30')
    expect(
      within(group(t.delayQuestion)).getByRole('radio', {
        name: en.settings.duration(30),
      }),
    ).toBeChecked()
    expect(within(group(t.restQuestion)).getByRole('radio', { name: t.restDays(2) })).toBeChecked()
    expect(screen.getByRole('switch', { name: t.hobbyLabel })).not.toBeChecked()
    expect(screen.queryByRole('group', { name: t.hobbyStart })).not.toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('keeps a current value that is not one of the choices selectable', async () => {
    open(
      server({
        daily_study_minutes: 150,
        study_start_delay_minutes: 200,
        rest_days_before_exam: 5,
      }),
    )
    await ready()
    const user = userEvent.setup()
    for (const title of [r.hours, r.rest, r.delay]) await openRow(user, title)
    expect(hours()).toHaveTextContent(en.settings.duration(150))
    expect(
      within(group(t.delayQuestion)).getByRole('radio', {
        name: en.settings.duration(200),
      }),
    ).toBeChecked()
    expect(within(group(t.restQuestion)).getByRole('radio', { name: t.restDays(5) })).toBeChecked()
  })

  it('nothing changed: "Save" is disabled and sends nothing', async () => {
    const user = userEvent.setup()
    const fake = server()
    open(fake)
    await ready()
    expect(saveButton()).toBeDisabled()
    await user.click(saveButton())
    expect(patches(fake)).toHaveLength(0)
  })

  it('sends only the changed fields', async () => {
    const user = userEvent.setup()
    const fake = server()
    open(fake)
    await ready()
    for (const title of [r.hours, r.when, r.rest, r.day, r.delay]) await openRow(user, title)
    await user.click(within(screen.getByRole('group', { name: t.hoursQuestion })).getByRole('button', { name: en.controls.stepper.less }))
    await setTime(user, t.wakeTime, '07:00')
    await user.click(screen.getByRole('checkbox', { name: new RegExp(en.onboardingSchedule.windows.evening.label) }))
    await user.click(
      within(group(t.delayQuestion)).getByRole('radio', {
        name: en.settings.duration(15),
      }),
    )
    await user.click(within(group(t.restQuestion)).getByRole('radio', { name: t.restDays(0) }))
    await user.click(saveButton())
    await waitFor(() => {
      expect(patches(fake)).toHaveLength(1)
    })
    expect(patches(fake)[0]).toEqual({
      daily_study_minutes: 180,
      wake_time: '07:00',
      study_windows: ['morning', 'afternoon', 'evening'],
      study_start_delay_minutes: 15,
      rest_days_before_exam: 0,
    })
  })

  it('a profile changed elsewhere refreshes the form, so a save does not send the old values back', async () => {
    const user = userEvent.setup()
    const fake = server()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    open(fake, '/settings', queryClient)
    await ready()
    expect(screen.getByRole('button', { name: rowName(r.hours, en.onboardingSchedule.hours(4)) })).toBeInTheDocument()

    fake.on('GET /me', meFixture({ onboarding_completed_at: COMPLETED_AT, daily_study_minutes: 120 }))
    await queryClient.invalidateQueries()
    await waitFor(() => {
      expect(screen.getByRole('button', { name: rowName(r.hours, en.onboardingSchedule.hours(2)) })).toBeInTheDocument()
    })
    expect(saveButton()).toBeDisabled()
    await user.click(saveButton())
    expect(patches(fake)).toHaveLength(0)
  })

  it('a change back to the current value sends nothing', async () => {
    const user = userEvent.setup()
    const fake = server()
    open(fake)
    await ready()
    await openRow(user, r.when)
    await user.click(screen.getByRole('checkbox', { name: new RegExp(en.onboardingSchedule.windows.evening.label) }))
    expect(saveButton()).toBeEnabled()
    await user.click(screen.getByRole('checkbox', { name: new RegExp(en.onboardingSchedule.windows.evening.label) }))
    expect(saveButton()).toBeDisabled()
  })

  it('plan_affected opens the replan offer with the reason', async () => {
    const user = userEvent.setup()
    const fake = server({}, true)
    open(fake)
    await ready()
    await openRow(user, r.hours)
    await user.click(within(screen.getByRole('group', { name: t.hoursQuestion })).getByRole('button', { name: en.controls.stepper.more }))
    await user.click(saveButton())
    const dialog = await screen.findByRole('dialog', { name: en.replan.title })
    expect(within(dialog).getByText(t.replanReason)).toBeInTheDocument()
    expect(fake.calls('POST', '/plan/replan').filter((c) => (c.body as { preview: boolean }).preview)).toHaveLength(1)
  })

  it('without plan_affected shows "Saved", and the form has nothing left to save', async () => {
    const user = userEvent.setup()
    const fake = server({}, false)
    open(fake)
    await ready()
    await openRow(user, r.hours)
    await user.click(within(screen.getByRole('group', { name: t.hoursQuestion })).getByRole('button', { name: en.controls.stepper.more }))
    await user.click(saveButton())
    expect(await screen.findByText(t.saved)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => {
      expect(saveButton()).toBeDisabled()
    })
  })

  it('turning the hobby on sends its start and length together', async () => {
    const user = userEvent.setup()
    const fake = server()
    open(fake)
    await ready()
    await openRow(user, r.meTime)
    await user.click(screen.getByRole('switch', { name: t.hobbyLabel }))
    await setTime(user, t.hobbyStart, '19:30')
    await user.click(
      within(group(t.hobbyMinutes)).getByRole('radio', {
        name: en.settings.duration(45),
      }),
    )
    await user.click(saveButton())
    await waitFor(() => {
      expect(patches(fake)).toHaveLength(1)
    })
    expect(patches(fake)[0]).toEqual({
      hobby_start: '19:30',
      hobby_minutes: 45,
    })
  })

  it('changing only the hobby length still sends both fields', async () => {
    const user = userEvent.setup()
    const fake = server({ hobby_start: '18:00', hobby_minutes: 60 })
    open(fake)
    await ready()
    await openRow(user, r.meTime)
    expect(screen.getByRole('switch', { name: t.hobbyLabel })).toBeChecked()
    expect(timeField(t.hobbyStart)).toHaveTextContent('18:00')
    await user.click(
      within(group(t.hobbyMinutes)).getByRole('radio', {
        name: en.settings.duration(90),
      }),
    )
    await user.click(saveButton())
    await waitFor(() => {
      expect(patches(fake)).toHaveLength(1)
    })
    expect(patches(fake)[0]).toEqual({
      hobby_start: '18:00',
      hobby_minutes: 90,
    })
  })

  it('turning the hobby off sends both as null', async () => {
    const user = userEvent.setup()
    const fake = server({ hobby_start: '18:00', hobby_minutes: 60 })
    open(fake)
    await ready()
    await openRow(user, r.meTime)
    await user.click(screen.getByRole('switch', { name: t.hobbyLabel }))
    await user.click(saveButton())
    await waitFor(() => {
      expect(patches(fake)).toHaveLength(1)
    })
    expect(patches(fake)[0]).toEqual({
      hobby_start: null,
      hobby_minutes: null,
    })
  })

  it('the same wake and sleep time is refused before sending', async () => {
    const user = userEvent.setup()
    const fake = server()
    open(fake)
    await ready()
    await openRow(user, r.day)
    await setTime(user, t.sleepTime, '08:00')
    await user.click(saveButton())
    expect(await screen.findByText(t.sameTimes)).toBeInTheDocument()
    expect(patches(fake)).toHaveLength(0)
  })

  it('a sleep time before the wake time says it is after midnight', async () => {
    open(
      server({
        wake_time: '16:00',
        sleep_time: '04:00',
        rest_days_before_exam: 1,
      }),
    )
    await ready()
    expect(screen.getByText(t.afterMidnight)).toBeInTheDocument()
    expect(screen.getByText(t.nightShiftRest)).toBeInTheDocument()
  })

  it('no after-midnight note for an ordinary day', async () => {
    open(server())
    await ready()
    expect(screen.queryByText(t.afterMidnight)).not.toBeInTheDocument()
  })

  it('every study window unchecked is refused before sending', async () => {
    const user = userEvent.setup()
    const fake = server({ study_windows: ['morning'] })
    open(fake)
    await ready()
    await openRow(user, r.when)
    await user.click(screen.getByRole('checkbox', { name: new RegExp(en.onboardingSchedule.windows.morning.label) }))
    await user.click(saveButton())
    expect(await screen.findByText(t.windowsRequired)).toBeInTheDocument()
    expect(patches(fake)).toHaveLength(0)
  })

  it('a validation_error from the server shows next to its field', async () => {
    const user = userEvent.setup()
    const fake = server().on(
      'PATCH /me',
      problem(422, 'validation_error', {
        errors: [{ loc: ['body', 'sleep_time'], type: 'same_as_wake_time' }],
      }),
    )
    open(fake)
    await ready()
    await openRow(user, r.day)
    await setTime(user, t.wakeTime, '07:00')
    await user.click(saveButton())
    const sleep = timeField(t.sleepTime)
    await waitFor(() => {
      // The description of a TimeField starts with the chosen time (React Aria), then the error.
      expect(sleep).toHaveAccessibleDescription(expect.stringContaining(t.sameTimes))
    })
    expect(sleep).toHaveAttribute('data-invalid', 'true')
    expect(timeField(t.wakeTime)).not.toHaveAccessibleDescription(expect.stringContaining(t.sameTimes))
  })

  it('a validation_error on a choice field shows under its group', async () => {
    const user = userEvent.setup()
    const fake = server().on(
      'PATCH /me',
      problem(422, 'validation_error', {
        errors: [{ loc: ['body', 'rest_days_before_exam'], type: 'less_than_equal' }],
      }),
    )
    open(fake)
    await ready()
    await openRow(user, r.rest)
    await user.click(within(group(t.restQuestion)).getByRole('radio', { name: t.restDays(3) }))
    await user.click(saveButton())
    await waitFor(() => {
      expect(group(t.restQuestion)).toHaveAccessibleDescription(t.invalidField)
    })
  })

  // Review Focus 4: the button is pending (not disabled) while the request is out.
  it('a double press on "Save" sends one request, and the button keeps its text', async () => {
    const user = userEvent.setup()
    let release: (value: unknown) => void = () => undefined
    const me = meFixture({ onboarding_completed_at: COMPLETED_AT })
    const fake = server().on('PATCH /me', () => new Promise((resolve) => (release = resolve)))
    open(fake)
    await ready()
    await openRow(user, r.hours)
    await user.click(within(screen.getByRole('group', { name: t.hoursQuestion })).getByRole('button', { name: en.controls.stepper.more }))
    await user.dblClick(saveButton())
    await user.click(saveButton())
    expect(patches(fake)).toHaveLength(1)
    expect(saveButton()).toBeInTheDocument()
    release({ ...me, daily_study_minutes: 300, plan_affected: false })
    expect(await screen.findByText(t.saved)).toBeInTheDocument()
  })

  // Decision 13: a cleared segment reports '', and the form keeps the last whole time.
  it('a cleared time segment does not change what is saved', async () => {
    const user = userEvent.setup()
    const fake = server()
    open(fake)
    await ready()
    await openRow(user, r.day)
    const [, minute] = within(timeField(t.wakeTime)).getAllByRole('spinbutton') as [HTMLElement, HTMLElement]
    await user.click(minute)
    await user.keyboard('{Backspace}{Backspace}')
    expect(saveButton()).toBeDisabled()
    await user.click(saveButton())
    expect(patches(fake)).toHaveLength(0)
  })

  it('the preferences are rows of one card, each with its summary, and one Save under it', async () => {
    open(server())
    await ready()
    const card = screen.getByRole('region', { name: t.title })
    const names = within(card)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(names).toEqual([
      `${r.hours} ${en.onboardingSchedule.hours(4)}`,
      `${r.when} ${[en.onboardingSchedule.windows.morning.label, en.onboardingSchedule.windows.afternoon.label].join(', ')}`,
      `${r.meTime} ${r.off}`,
      `${r.rest} ${t.restDays(1)}`,
      `${r.day} 08:00–23:00`,
      `${r.delay} ${en.settings.duration(60)}`,
      `${en.settings.pace.title} ${en.settings.pace.summaryNone}`,
    ])
    // The one Save sits under the card, not in it, and before Busy time.
    expect(within(card).queryByRole('button', { name: t.save })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: t.save })).toHaveLength(1)
    const busy = screen.getByRole('region', { name: s.busy.title })
    expect(card.compareDocumentPosition(saveButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(saveButton().compareDocumentPosition(busy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  // Review Focus 5: a veteran's Me time is one row of the preferences, and not in Busy time.
  it('a veteran with Me time sees one row "Me time every day: 18:00, 1 hour" and no Me time in Busy time', async () => {
    const user = userEvent.setup()
    const days = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      id: `m${String(weekday)}`,
      title: 'Me time',
      kind: 'other',
      weekday,
      start_time: '18:00',
      end_time: '19:00',
      valid_from: '2026-11-01',
      valid_until: null,
      source_job_id: null,
      created_at: '2026-11-01T08:00:00Z',
    }))
    const fake = server({ hobby_start: '18:00', hobby_minutes: 60 }).on('GET /commitments', { commitments: days })
    open(fake)
    await ready()
    const card = screen.getByRole('region', { name: t.title })
    expect(within(card).getByRole('button', { name: rowName(r.meTime, meTimeText('18:00', 60)) })).toBeInTheDocument()
    expect(meTimeText('18:00', 60)).toBe('18:00, 1 hour')
    const busy = screen.getByRole('region', { name: s.busy.title })
    await within(busy).findByText(s.busy.empty)
    expect(within(busy).queryByText(/Me time/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/Me time every day/)).toHaveLength(2)
    // Changing it and saving sends the pair and offers the replan.
    await openRow(user, r.meTime)
    await user.click(within(group(t.hobbyMinutes)).getByRole('radio', { name: en.settings.duration(90) }))
    await user.click(saveButton())
    await waitFor(() => {
      expect(patches(fake)).toEqual([{ hobby_start: '18:00', hobby_minutes: 90 }])
    })
  })

  it('a change to Me time that touches the plan offers the replan', async () => {
    const user = userEvent.setup()
    const fake = server({ hobby_start: '18:00', hobby_minutes: 60 }, true)
    open(fake)
    await ready()
    await openRow(user, r.meTime)
    await user.click(within(group(t.hobbyMinutes)).getByRole('radio', { name: en.settings.duration(30) }))
    await user.click(saveButton())
    const dialog = await screen.findByRole('dialog', { name: en.replan.title })
    expect(within(dialog).getByText(t.replanReason)).toBeInTheDocument()
  })

  it('a server error on the preferences keeps the row open and shows its message', async () => {
    const user = userEvent.setup()
    const fake = server().on('PATCH /me', problem(422, 'too_many_commitments'))
    open(fake)
    await ready()
    await openRow(user, r.meTime)
    await user.click(screen.getByRole('switch', { name: t.hobbyLabel }))
    await user.click(saveButton())
    expect(await screen.findByText(r.tooManyBusy)).toBeInTheDocument()
  })

  it('another failure shows its message', async () => {
    const user = userEvent.setup()
    const fake = server().on('PATCH /me', problem(503, 'database_unavailable'))
    open(fake)
    await ready()
    await openRow(user, r.hours)
    await user.click(within(screen.getByRole('group', { name: t.hoursQuestion })).getByRole('button', { name: en.controls.stepper.more }))
    await user.click(saveButton())
    expect(await screen.findByText(codeText('database_unavailable'))).toBeInTheDocument()
  })
})

// S48 Task 10: what I measure about the student, said in the preferences. A sentence only: the pace
// does not change the plan, so there is nothing to switch off.
describe('SettingsPage pace', () => {
  const p = en.settings.pace

  function paceRow() {
    return screen.getByRole('button', { name: new RegExp(`^${p.title}`) })
  }

  // The panel of the row: what its button controls.
  function pacePanel() {
    const panel = document.getElementById(paceRow().getAttribute('aria-controls') ?? '')
    if (panel === null) throw new Error('the pace row controls no panel')
    return panel
  }

  it('a measured pace: the row says "About 70%", and inside what I measure, what I do with it, and the best time of day', async () => {
    const user = userEvent.setup()
    open(server({ pace: { percent: 70, preferred_window: 'evening' } }))
    await ready()
    expect(screen.getByRole('button', { name: rowName(p.title, 'About 70%') })).toHaveClass('min-h-touch')
    await openRow(user, p.title)
    const panel = pacePanel()
    expect(within(panel).getByText(p.measured(70))).toBeInTheDocument()
    expect(within(panel).getByText(p.fullHours)).toBeInTheDocument()
    expect(within(panel).getByText(p.mostDone('evening'))).toBeInTheDocument()
    expect(within(panel).queryByText(p.none)).not.toBeInTheDocument()
    await expectNoAxeViolations()
  })

  it('a measured pace without a best time of day says nothing about one', async () => {
    const user = userEvent.setup()
    open(server({ pace: { percent: 70, preferred_window: null } }))
    await ready()
    await openRow(user, p.title)
    expect(pacePanel().querySelectorAll('p')).toHaveLength(2)
  })

  it('no measurement yet: the row says so, shows no number, and explains when the measuring starts', async () => {
    const user = userEvent.setup()
    open(server({ pace: { percent: null, preferred_window: null } }))
    await ready()
    expect(screen.getByRole('button', { name: rowName(p.title, p.summaryNone) })).toBeInTheDocument()
    await openRow(user, p.title)
    const panel = pacePanel()
    expect(within(panel).getByText(p.none)).toBeInTheDocument()
    expect(panel.textContent).not.toMatch(/\d/)
    await expectNoAxeViolations()
  })

  it('a profile from before the pace (an old device snapshot) reads as not measured', async () => {
    open(server())
    await ready()
    expect(screen.getByRole('button', { name: rowName(p.title, p.summaryNone) })).toBeInTheDocument()
  })

  it('a pace of 100: all of it, and no promise of a warning', async () => {
    const user = userEvent.setup()
    open(server({ pace: { percent: 100, preferred_window: null } }))
    await ready()
    expect(screen.getByRole('button', { name: rowName(p.title, p.summary(100)) })).toBeInTheDocument()
    await openRow(user, p.title)
    expect(within(pacePanel()).getByText(p.fullHoursCovered)).toBeInTheDocument()
    expect(within(pacePanel()).queryByText(p.fullHours)).not.toBeInTheDocument()
  })

  it('the row is the last of the preferences, holds no control, and changes nothing to save', async () => {
    const user = userEvent.setup()
    const fake = server({ pace: { percent: 70, preferred_window: 'evening' } })
    open(fake)
    await ready()
    const card = screen.getByRole('region', { name: t.title })
    const headings = within(card).getAllByRole('heading', { level: 3 })
    expect(headings.at(-1)).toHaveTextContent(p.title)
    await openRow(user, p.title)
    const panel = pacePanel()
    for (const role of ['switch', 'checkbox', 'radio', 'button', 'textbox', 'spinbutton', 'link'] as const) {
      expect(within(panel).queryByRole(role)).not.toBeInTheDocument()
    }
    expect(saveButton()).toBeDisabled()
    expect(patches(fake)).toHaveLength(0)
  })
})

describe('SettingsPage other sections', () => {
  it('the cards come in the order of the settings: preferences, Save, Busy time, Reminders, Appearance, account', async () => {
    open(server())
    await ready()
    // A folding section's h2 holds its title and its summary: the title comes first.
    const names = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    const expected = [t.title, s.busy.title, en.notifications.title, s.appearance.title, r.accountTitle]
    expect(names).toHaveLength(expected.length)
    expected.forEach((title, i) => {
      expect(names[i]?.startsWith(title)).toBe(true)
    })
  })

  it('Appearance sits after Reminders and before the account', async () => {
    open(server())
    await ready()
    const names = screen.getAllByRole('region').map((region) => within(region).queryAllByRole('heading', { level: 2 })[0]?.textContent ?? '')
    const at = (title: string) => names.findIndex((name) => name.startsWith(title))
    const reminders = at(en.notifications.title)
    expect(reminders).toBeGreaterThanOrEqual(0)
    expect(at(s.appearance.title)).toBe(reminders + 1)
    expect(at(r.accountTitle)).toBe(reminders + 2)
  })

  // S58 S1: OnboardingGate waits for GET /me and shows its loading and its failure, so the page has
  // no loading or error of its own for the profile; rendered alone, it shows nothing for it.
  it('has no loading or error state of its own for GET /me: the gate holds them', () => {
    const fake = server().on('GET /me', () => new Promise<never>(() => undefined))
    const router = createMemoryRouter([{ path: '/settings', element: <SettingsPage /> }], { initialEntries: ['/settings'] })
    render(
      <AppProviders
        auth={createFakeAuth(fakeSession()).client}
        api={fake.api}
        storage={createFakeStorage().client}
        queryClient={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ReplanOfferProvider>
          <RouterProvider router={router} />
        </ReplanOfferProvider>
      </AppProviders>,
    )
    expect(screen.queryByRole('region', { name: t.title })).not.toBeInTheDocument()
    // The only loading on the page is the one inside Busy time.
    const busy = screen.getByRole('region', { name: s.busy.title })
    for (const status of screen.queryAllByRole('status')) if (status.textContent.includes(en.common.loading)) expect(busy).toContainElement(status)
    expect(screen.getByRole('heading', { level: 2, name: new RegExp(`^${s.appearance.title}`) })).toBeInTheDocument()
  })

  // S58 S2: every section after the preferences folds; what is open lives in the page only.
  it('Busy time is open, Reminders and Appearance are closed, each with its summary, and a press opens one', async () => {
    const user = userEvent.setup()
    open(server())
    await ready()
    const trigger = (title: string) => within(screen.getByRole('heading', { level: 2, name: new RegExp(`^${title}`) })).getByRole('button')
    expect(trigger(s.busy.title)).toHaveAttribute('aria-expanded', 'true')
    expect(trigger(en.notifications.title)).toHaveAttribute('aria-expanded', 'false')
    expect(trigger(s.appearance.title)).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => {
      expect(trigger(s.busy.title)).toHaveAccessibleName(rowName(s.busy.title, s.busy.summary(0)))
    })
    // No VAPID key in the test env: this device gets no reminders.
    expect(trigger(en.notifications.title)).toHaveAccessibleName(rowName(en.notifications.title, en.notifications.summaryUnavailable))
    expect(trigger(s.appearance.title)).toHaveAccessibleName(rowName(s.appearance.title, s.appearance.auto))
    expect(screen.queryByRole('radiogroup', { name: s.appearance.label })).not.toBeInTheDocument()
    await user.click(trigger(s.appearance.title))
    expect(trigger(s.appearance.title)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('radiogroup', { name: s.appearance.label })).toBeInTheDocument()
  })

  it('the account holds two rows with a chevron, Export your data and Delete my account, each 44px', async () => {
    open(server())
    await ready()
    const account = screen.getByRole('region', { name: r.accountTitle })
    const exportRow = within(account).getByRole('button', { name: en.settings.export.title })
    const del = within(account).getByRole('link', { name: en.settings.danger.link })
    for (const row of [exportRow, del]) {
      expect(row).toHaveClass('min-h-touch')
      expect(row.querySelector('svg.lucide-chevron-right')).not.toBeNull()
    }
    expect(exportRow).toHaveAttribute('aria-expanded', 'false')
    expect(within(account).queryByRole('button', { name: en.settings.export.button })).not.toBeInTheDocument()
  })

  it('a link to /settings#export opens the export row', async () => {
    open(server(), '/settings#export')
    await ready()
    expect(screen.getByRole('button', { name: en.settings.export.title })).toHaveAttribute('aria-expanded', 'true')
    // The row comes into view and takes the focus, so the student lands on it.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.settings.export.title })).toHaveFocus()
    })
    expect(document.getElementById('export')).toContainElement(screen.getByRole('button', { name: en.settings.export.button }))
  })

  it('a link to /settings#reminders opens Reminders', async () => {
    open(server(), '/settings#reminders')
    await ready()
    const trigger = within(screen.getByRole('heading', { level: 2, name: new RegExp(`^${en.notifications.title}`) })).getByRole('button')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => {
      expect(trigger).toHaveFocus()
    })
  })

  it('hosts the reminder settings of S16 in one card, with no card inside it', async () => {
    const user = userEvent.setup()
    open(server())
    await ready()
    await user.click(screen.getByRole('button', { name: new RegExp(`^${en.notifications.title}`) }))
    // Without a VAPID key in the test env, the card says reminders are not set up here.
    const card = screen.getByRole('region', { name: en.notifications.title })
    expect(within(card).getByText(en.notifications.notConfigured)).toBeInTheDocument()
    expect(within(card).getByRole('radiogroup', { name: en.notifications.leadLabel })).toBeInTheDocument()
    expect(within(card).queryByRole('region')).not.toBeInTheDocument()
    expect(card.querySelectorAll('.rounded-card')).toHaveLength(0)
  })

  it('export downloads the JSON as whatsnext-export-<local date>.json', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 16, 23, 30))
    const user = userEvent.setup()
    const data = {
      format: 'studyflow-export',
      version: 1,
      exams: [{ id: 'e1' }],
    }
    const fake = server().on('GET /me/export', data)
    const blobs: Blob[] = []
    const createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob)
      return 'blob:export'
    })
    const revokeObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    const clicked: { download: string; href: string }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href })
    })
    open(fake)
    await ready()
    await user.click(screen.getByRole('button', { name: en.settings.export.title }))
    expect(document.getElementById('export')).toContainElement(screen.getByRole('button', { name: en.settings.export.button }))
    await user.click(screen.getByRole('button', { name: en.settings.export.button }))
    await waitFor(() => {
      expect(clicked).toHaveLength(1)
    })
    expect(fake.calls('GET', '/me/export')).toHaveLength(1)
    expect(clicked[0]).toEqual({
      download: 'whatsnext-export-2026-11-16.json',
      href: 'blob:export',
    })
    expect(blobs[0]?.type).toBe('application/json')
    expect(await blobs[0]?.text()).toBe(JSON.stringify(data, null, 2))
    await waitFor(() => {
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:export')
    })
  })

  it('a failed export shows a message', async () => {
    const user = userEvent.setup()
    const fake = server().on('GET /me/export', problem(503, 'database_unavailable'))
    open(fake)
    await ready()
    await user.click(screen.getByRole('button', { name: en.settings.export.title }))
    await user.click(screen.getByRole('button', { name: en.settings.export.button }))
    expect(await screen.findByText(codeText('database_unavailable'))).toBeInTheDocument()
  })

  it('the account card ends the screen: Export your data, then Delete my account in the danger colour', async () => {
    open(server())
    await ready()
    const account = screen.getByRole('region', { name: r.accountTitle })
    const regions = screen.getAllByRole('region')
    expect(regions.at(-1)).toBe(account)
    expect(account.className).not.toContain('bg-danger-soft')
    const del = within(account).getByRole('link', { name: new RegExp(en.settings.danger.link) })
    expect(del.className).toContain('text-danger')
    expect(within(account).getByRole('button', { name: en.settings.export.title })).toBeInTheDocument()
    const text = account.textContent
    expect(text.indexOf(en.settings.export.title)).toBeLessThan(text.indexOf(en.settings.danger.link))
  })

  it('the danger zone links to the account deletion page', async () => {
    const user = userEvent.setup()
    const { router } = open(server())
    await ready()
    await user.click(screen.getByRole('link', { name: new RegExp(en.settings.danger.link) }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/settings/delete-account')
    })
  })
})
