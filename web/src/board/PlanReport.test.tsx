import { screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { errorMessage } from '../api/client'
import { shortfallText, unscheduledText } from '../i18n/codes'
import { en } from '../i18n/en'
import { EXAM_ID, EXAMS, USER_ID, makeMe, makePlan, makePreview, renderBoard } from '../test/boardFixtures'
import { createFakeApi, problem } from '../test/fakeApi'
import { planKey } from './api'
import { PlanReport } from './PlanReport'
import { durationText } from './time'
import type { ReplanPreview, Unplaced } from './types'

const EXAM_2 = 'exam-2'
const exams = [...EXAMS, { id: EXAM_2, name: 'הסתברות' }]

const UNPLACED: Unplaced[] = [
  { task_id: 'task-1', exam_id: EXAM_ID, exam_color_index: 0, title: 'פרק 3: גרפים', minutes: 90 },
  { task_id: 'task-2', exam_id: EXAM_ID, exam_color_index: 0, title: 'סימולציה 1', minutes: 180 },
]

function setup({ unplaced = UNPLACED, preview = makePreview() }: { unplaced?: Unplaced[]; preview?: ReplanPreview | Error } = {}) {
  const fake = createFakeApi()
    .on('GET /me', makeMe())
    .on({ method: 'GET', path: /^\/plan/ }, makePlan([], { unplaced }))
    .on('GET /exams', exams)
    .on('POST /plan/replan', preview)
  const rendered = renderBoard(<PlanReport />, { api: fake.api })
  return { fake, ...rendered }
}

async function report() {
  return within(await screen.findByRole('region', { name: en.board.report.title }))
}

// The region exists only while a toast shows.
async function toasts() {
  return within(await screen.findByRole('region', { name: en.common.notifications }))
}

const withReasons = makePreview({
  unscheduled: [
    { task_id: 'task-1', minutes: 90, reason: 'not_enough_time', blocked_by: null },
    { task_id: 'task-2', minutes: 180, reason: 'dependency_cycle', blocked_by: null },
  ],
  shortfalls: [{ exam_id: EXAM_ID, minutes: 270, daily_minutes: 300 }],
})

describe('PlanReport', () => {
  it('renders nothing and never asks for a preview when everything fits', async () => {
    const { fake, container, queryClient } = setup({ unplaced: [] })
    await waitFor(() => {
      expect(queryClient.getQueryData(planKey(USER_ID))).toBeDefined()
    })
    expect(container.querySelector('#report')).toBeNull()
    expect(screen.queryByText(en.board.report.title)).not.toBeInTheDocument()
    expect(fake.calls('POST', '/plan/replan')).toHaveLength(0)
  })

  it('asks the preview, and shows the shortfall with the exam name and every task with its reason', async () => {
    const { fake, container } = setup({ preview: withReasons })
    const r = await report()
    expect(container.querySelector('#report')).not.toBeNull()
    expect(await r.findByText(shortfallText('אלגוריתמים', 270, 300))).toBeInTheDocument()
    expect(fake.calls('POST', '/plan/replan').map((c) => c.body)).toEqual([{ preview: true }])

    const items = r.getAllByRole('listitem').filter((li) => li.textContent.includes('('))
    expect(items[0]).toHaveTextContent(en.board.report.task('פרק 3: גרפים', durationText(90)))
    expect(items[0]).toHaveTextContent(unscheduledText('not_enough_time'))
    expect(unscheduledText('not_enough_time')).toBe(en.codes.not_enough_time)
    expect(items[1]).toHaveTextContent(en.board.report.task('סימולציה 1', durationText(180)))
    expect(items[1]).toHaveTextContent(unscheduledText('dependency_cycle'))
    // The reason follows a colon (design language 5.2: no dash between the details).
    expect(items[0]).toHaveTextContent(
      `${en.board.report.task('פרק 3: גרפים', durationText(90))}${en.board.report.reason(unscheduledText('not_enough_time'))}`,
    )
    expect(items[0]?.textContent).not.toContain('—')
  })

  it('is a warning card that holds no muted text (ink-muted is not a pair on a state fill)', async () => {
    const { container } = setup({ preview: withReasons })
    const r = await report()
    await r.findByText(shortfallText('אלגוריתמים', 270, 300))
    const card = container.querySelector('#report')
    expect(card).toHaveClass('border-warning', 'bg-warning-soft')
    expect(card?.querySelector('.text-ink-muted')).toBeNull()
    expect(r.getByRole('heading', { level: 2, name: en.board.report.title })).toBeInTheDocument()
  })

  it('says it is checking why while the preview is on its way', async () => {
    const fake = createFakeApi()
      .on('GET /me', makeMe())
      .on({ method: 'GET', path: /^\/plan/ }, makePlan([], { unplaced: UNPLACED }))
      .on('GET /exams', exams)
      .on('POST /plan/replan', () => new Promise(() => undefined))
    renderBoard(<PlanReport />, { api: fake.api })
    const r = await report()
    expect(await r.findByRole('status')).toHaveTextContent(en.board.report.loading)
    expect(r.getByText(en.board.report.task('סימולציה 1', durationText(180)))).toBeInTheDocument()
  })

  it('the raise button shows that it is on its way and cannot be sent twice', async () => {
    const user = userEvent.setup()
    const { fake } = setup({ preview: withReasons })
    fake.on('PATCH /me', () => new Promise(() => undefined))
    const r = await report()
    const raise = await r.findByRole('button', { name: en.board.report.raise(durationText(300)) })
    await user.click(raise)
    await waitFor(() => {
      expect(raise).toHaveAttribute('data-pending')
    })
    await user.click(raise)
    expect(fake.calls('PATCH', '/me')).toHaveLength(1)
  })

  it('raises the daily minutes, then offers a replan', async () => {
    const user = userEvent.setup()
    const { fake } = setup({ preview: withReasons })
    fake.on('PATCH /me', { ...makeMe(), daily_study_minutes: 300 })
    const r = await report()

    await user.click(await r.findByRole('button', { name: en.board.report.raise(durationText(300)) }))
    expect(fake.calls('PATCH', '/me').map((c) => c.body)).toEqual([{ daily_study_minutes: 300 }])
    const dialog = within(await screen.findByRole('dialog', { name: en.replan.title }))
    expect(dialog.getByText(en.board.report.raised(durationText(300)))).toBeInTheDocument()
  })

  it('raises to the largest daily minutes over every exam', async () => {
    const user = userEvent.setup()
    const { fake } = setup({
      preview: makePreview({
        shortfalls: [
          { exam_id: EXAM_ID, minutes: 120, daily_minutes: 240 },
          { exam_id: EXAM_2, minutes: 60, daily_minutes: 300 },
          { exam_id: 'exam-3', minutes: 60, daily_minutes: null },
        ],
      }),
    })
    fake.on('PATCH /me', makeMe())
    const r = await report()
    expect(await r.findByText(shortfallText('הסתברות', 60, 300))).toBeInTheDocument()
    expect(r.getByText(shortfallText('אלגוריתמים', 120, 240))).toBeInTheDocument()

    await user.click(r.getByRole('button', { name: en.board.report.raise(durationText(300)) }))
    expect(fake.calls('PATCH', '/me').map((c) => c.body)).toEqual([{ daily_study_minutes: 300 }])
  })

  it('has no raise button when no daily minutes would fit', async () => {
    setup({ preview: makePreview({ shortfalls: [{ exam_id: EXAM_ID, minutes: 120, daily_minutes: null }] }) })
    const r = await report()
    expect(await r.findByText(shortfallText('אלגוריתמים', 120, null))).toBeInTheDocument()
    expect(r.queryByRole('button')).not.toBeInTheDocument()
  })

  it('a failed raise says why and does not offer a replan', async () => {
    const user = userEvent.setup()
    const { fake } = setup({ preview: withReasons })
    const failure = problem(422, 'validation_error')
    fake.on('PATCH /me', failure)
    const r = await report()

    await user.click(await r.findByRole('button', { name: en.board.report.raise(durationText(300)) }))
    const t = await toasts()
    expect(await t.findByText(errorMessage(failure))).toBeInTheDocument()
    expect(t.queryByText(en.board.report.raised(durationText(300)))).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: en.replan.title })).not.toBeInTheDocument()
  })

  it('a failed preview says so, still lists the tasks, and retry asks again', async () => {
    const user = userEvent.setup()
    const { fake } = setup({ preview: problem(0, 'network') })
    const r = await report()
    expect(await r.findByRole('alert')).toHaveTextContent(en.board.report.failed)
    expect(r.getByText(en.board.report.task('פרק 3: גרפים', durationText(90)))).toBeInTheDocument()

    fake.on('POST /plan/replan', withReasons)
    await user.click(r.getByRole('button', { name: en.common.retry }))
    expect(await r.findByText(shortfallText('אלגוריתמים', 270, 300))).toBeInTheDocument()
    expect(r.queryByRole('alert')).not.toBeInTheDocument()
    expect(fake.calls('POST', '/plan/replan')).toHaveLength(2)
  })
})

describe('PlanReport bare', () => {
  it('has no card or title, and the same list and button', async () => {
    const fake = createFakeApi()
      .on('GET /me', makeMe())
      .on({ method: 'GET', path: /^\/plan/ }, makePlan([], { unplaced: UNPLACED }))
      .on('GET /exams', exams)
      .on('POST /plan/replan', withReasons)
    renderBoard(<PlanReport bare />, { api: fake.api })
    expect(await screen.findByText(shortfallText('אלגוריתמים', 270, 300))).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: en.board.report.title })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: en.board.report.title })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.board.report.raise(durationText(300)) })).toBeInTheDocument()
  })
})

describe('PlanReport extra tasks (S47)', () => {
  it('is not shown when only extra tasks are missing', async () => {
    const fake = createFakeApi()
      .on('GET /me', makeMe())
      .on({ method: 'GET', path: /^\/plan/ }, makePlan([], { unplaced: [], unplaced_optional: 2 }))
      .on('GET /exams', exams)
      .on('POST /plan/replan', makePreview())
    const { container, queryClient } = renderBoard(<PlanReport />, { api: fake.api })
    await waitFor(() => {
      expect(queryClient.getQueryData(planKey(USER_ID))).toBeDefined()
    })
    expect(container.querySelector('#report')).toBeNull()
    expect(screen.queryByText(en.board.report.extraLeft(2))).not.toBeInTheDocument()
    expect(fake.calls('POST', '/plan/replan')).toHaveLength(0)
  })

  it('adds the quiet line with the count when core tasks are missing too', async () => {
    const fake = createFakeApi()
      .on('GET /me', makeMe())
      .on({ method: 'GET', path: /^\/plan/ }, makePlan([], { unplaced: UNPLACED, unplaced_optional: 2 }))
      .on('GET /exams', exams)
      .on('POST /plan/replan', withReasons)
    renderBoard(<PlanReport />, { api: fake.api })
    const r = await report()
    expect(await r.findByText(en.board.report.extraLeft(2))).toBeInTheDocument()
  })

  it('has no quiet line when none is left over', async () => {
    setup({ preview: withReasons })
    const r = await report()
    await r.findByText(shortfallText('אלגוריתמים', 270, 300))
    expect(r.queryByText(en.board.report.extraLeft(0))).not.toBeInTheDocument()
    expect(r.queryByText(/extra task/)).not.toBeInTheDocument()
  })
})
