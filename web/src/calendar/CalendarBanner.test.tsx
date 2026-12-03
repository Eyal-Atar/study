import { act, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blockName } from '../board/blockName'
import { dayLabel, durationText, formatRange } from '../board/time'
import type { Block } from '../board/types'
import { isolate } from '../i18n/bidi'
import { en } from '../i18n/en'
import { makeBlock, makeMe, makePlan, makeToday, renderBoard } from '../test/boardFixtures'
import type { Closures } from '../closure/types'
import { makeClosureItem } from '../test/closureFixtures'
import { createFakeApi, problem } from '../test/fakeApi'
import { BANNER_ROWS, CalendarBanner, type BannerRequest, type CalendarBannerProps } from './CalendarBanner'
import type { Ghost } from './ghost'
import { studyDateOf, type SplitOffer, type SplitPart } from './splitOffers'
import { CAL_NOW, CAL_TODAY, CAL_TZ, makeSplitOffer } from './testFixtures'

const OVERDUE = makeBlock({ id: 'b1', task_title: 'Graphs', state: 'overdue' })

const s = en.calendar.side.banner.split
const ME = makeMe(CAL_TZ)
// The block the offer of makeSplitOffer is about: 16:00–17:30 in Jerusalem, today.
const FRICTION = makeBlock({
  id: 'block-1',
  task_id: 'task-1',
  task_title: 'Practice: malloc and free',
  task_kind: 'practice',
  exam_color_index: 2,
  study_date: CAL_TODAY,
  starts_at: '2026-11-24T14:00:00Z',
  ends_at: '2026-11-24T15:30:00Z',
})

type BannerProps = Omit<CalendarBannerProps, 'focusAfter'>

// The banner under the heading the calendar gives it (the place the focus goes when a row leaves).
function Harness(props: BannerProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  return (
    <>
      <h2 ref={heading} tabIndex={-1}>
        {en.calendar.page.planHeading}
      </h2>
      <CalendarBanner {...props} focusAfter={heading} />
    </>
  )
}

// offers: what GET /split-offers answers (a dismissed offer leaves it); null leaves the route with no handler.
// closures: what GET /closures answers (S45); null (the default) leaves the route with no handler, a 404.
function setup(props: Partial<BannerProps> = {}, review = [OVERDUE], offers: SplitOffer[] | null = [], closures: Closures | Error | null = null) {
  const unplaced = props.unplacedCount ?? 0
  const server = { offers: offers ?? [] }
  const onPreview = vi.fn<(ghosts: Ghost[]) => void>()
  const onOpenClosure = vi.fn<(examId: string) => void>()
  const fake = createFakeApi()
    .on('GET /me', ME)
    .on('GET /today', makeToday([]))
    .on('GET /review', { blocks: review })
    .on(
      { method: 'GET', path: /^\/plan/ },
      makePlan([], {
        unplaced: Array.from({ length: unplaced }, (_, i) => ({ task_id: `t${String(i)}`, exam_id: 'exam-1', exam_color_index: 0, title: `Unfit ${String(i)}`, minutes: 60 })),
      }),
    )
    .on('GET /exams', [])
    .on('POST /plan/replan', { unscheduled: [], shortfalls: [], blocks: [], moves: [] })
  if (offers !== null) {
    fake
      .on('GET /split-offers', () => ({ offers: server.offers }))
      .on({ method: 'POST', path: /^\/tasks\/[^/]+\/split\/dismiss$/ }, (call: { path: string }) => {
        server.offers = server.offers.filter((o) => !call.path.includes(`/${o.task_id}/`))
        return undefined
      })
  }
  if (closures !== null) fake.on('GET /closures', closures)
  const view = renderBoard(
    <Harness unplacedCount={0} onPreview={onPreview} onOpenClosure={onOpenClosure} blocks={[FRICTION]} exams={[]} me={ME} tz={CAL_TZ} now={Date.parse(CAL_NOW)} today={CAL_TODAY} {...props} />,
    { api: fake.api },
  )
  return { fake, onPreview, onOpenClosure, ...view }
}

function rowNames(container: HTMLElement) {
  return Array.from(container.querySelectorAll('[data-banner-row]')).map((r) => r.getAttribute('data-banner-row'))
}

function splitRow(container: HTMLElement) {
  const row = container.querySelector<HTMLElement>('[data-banner-row="split"]')
  if (row === null) throw new Error('no split row')
  return row
}

function partText(part: SplitPart) {
  return s.part(dayLabel(studyDateOf(part.starts_at, ME, CAL_TZ), CAL_TODAY), formatRange(part, CAL_TZ), durationText(part.minutes))
}

function partTexts(container: HTMLElement) {
  return within(within(splitRow(container)).getByRole('list')).getAllByRole('listitem').map((li) => li.textContent)
}

// The ghosts of the last preview, as [tone, date] or, for a block that leaves, [tone, id].
function lastPreview(onPreview: ReturnType<typeof vi.fn<(ghosts: Ghost[]) => void>>) {
  return (onPreview.mock.lastCall?.[0] ?? []).map((g) => [g.tone, g.tone === 'leaving' ? g.id : g.date])
}

describe('CalendarBanner', () => {
  it('renders nothing without a review and without unplaced tasks', async () => {
    const { container, fake } = setup({}, [])
    await vi.waitFor(() => {
      expect(fake.calls('GET', '/review').length).toBeGreaterThan(0)
    })
    expect(container.querySelector('[data-banner-row]')).toBeNull()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('the row arrow turns with a transition and the open panel fades in', async () => {
    const { container } = setup()
    await screen.findByText(en.review.title)
    const toggle = rowToggle(container, 'review')
    const arrow = toggle.querySelector('svg')
    expect(arrow).toHaveClass('motion-safe:transition-transform')
    expect(arrow).not.toHaveClass('rotate-90')
    await userEvent.click(toggle)
    expect(rowToggle(container, 'review').querySelector('svg')).toHaveClass('rotate-90', 'motion-safe:transition-transform')
    const panelId = rowToggle(container, 'review').getAttribute('aria-controls')
    const panel = panelId === null ? null : document.getElementById(panelId)
    expect(panel).toHaveClass('motion-safe:starting:opacity-0', 'motion-safe:transition-opacity')
  })

  // S29 decision D: the name of the review follows the profile's clock (Jerusalem is UTC+2 here).
  it.each([
    ['09:00', '2026-11-24T07:00:00Z', 'Morning review'],
    ['11:59', '2026-11-24T09:59:00Z', 'Morning review'],
    ['12:00', '2026-11-24T10:00:00Z', 'Earlier blocks'],
    ['19:00', '2026-11-24T17:00:00Z', 'Earlier blocks'],
  ])('at %s the review row is named %s, and its sentence does not change', async (_time, now, title) => {
    const { container } = setup({ now: Date.parse(now) })
    expect(await screen.findByText(title)).toBeInTheDocument()
    const other = title === 'Morning review' ? 'Earlier blocks' : 'Morning review'
    expect(screen.queryByText(other)).not.toBeInTheDocument()
    expect(container.querySelector('[data-banner-row="review"]')).toHaveTextContent(`${title}. ${en.review.lead(1)}`)
  })

  it('the two names of the review are the dictionary’s', () => {
    expect(en.review.title).toBe('Morning review')
    expect(en.review.titleLater).toBe('Earlier blocks')
  })

  it('shows the review row closed, then opens it', async () => {
    setup()
    expect(await screen.findByText(en.review.title)).toBeInTheDocument()
    expect(screen.getByText(en.review.lead(1), { exact: false })).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: en.calendar.side.banner.review })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: en.calendar.side.banner.hide })).toHaveAttribute('aria-expanded', 'true')
    const name = blockName(OVERDUE)
    expect(await screen.findByRole('button', { name: en.review.completeLabel(name) })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.review.moveTodayLabel(name) })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.review.skipLabel(name) })).toBeInTheDocument()
  })

  // S32 final review, M8: the toggle points at its panel only while the panel is there.
  it('aria-controls names the panel only while it is open', async () => {
    setup()
    const toggle = await screen.findByRole('button', { name: en.calendar.side.banner.review })
    expect(toggle).not.toHaveAttribute('aria-controls')
    await userEvent.click(toggle)
    const open = screen.getByRole('button', { name: en.calendar.side.banner.hide })
    const id = open.getAttribute('aria-controls')
    expect(id).not.toBeNull()
    expect(document.getElementById(id ?? '')).not.toBeNull()
  })

  it('shows the report row for unplaced tasks', async () => {
    setup({ unplacedCount: 1 }, [])
    expect(await screen.findByText(en.calendar.side.banner.report(1))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en.calendar.side.banner.details })).toHaveAttribute('aria-expanded', 'false')
  })

  // S58 Task 13 (C2, Eyal): the fold of an open row is called Hide; Close is not said any more.
  it('an open review row and an open report row fold with "Hide", and no button says "Close"', async () => {
    const { container } = setup({ unplacedCount: 1 })
    await screen.findByText(en.review.title)
    expect(en.calendar.side.banner.hide).toBe('Hide')
    expect(Object.keys(en.calendar.side.banner)).not.toContain('close')
    await userEvent.click(rowToggle(container, 'review'))
    expect(rowToggle(container, 'review')).toHaveTextContent('Hide')
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    await userEvent.click(rowToggle(container, 'report'))
    expect(rowToggle(container, 'report')).toHaveTextContent('Hide')
    expect(rowToggle(container, 'report')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
  })

  it('shows both rows, the review first, and only one open at a time', async () => {
    const { container } = setup({ unplacedCount: 1 })
    await screen.findByText(en.review.title)
    const rows = container.querySelectorAll('[data-banner-row]')
    expect(Array.from(rows).map((r) => r.getAttribute('data-banner-row'))).toEqual(['review', 'report'])
    await userEvent.click(within(rows[0] as HTMLElement).getByRole('button'))
    await userEvent.click(within(container.querySelectorAll('[data-banner-row]')[1] as HTMLElement).getByRole('button'))
    const open = Array.from(container.querySelectorAll('[data-banner-row]')).map((r) => within(r as HTMLElement).getByRole('button').getAttribute('aria-expanded'))
    expect(open).toEqual(['false', 'true'])
  })

  it('opens the report on mount with expandTo and scrolls to it without animation', async () => {
    // jsdom has no scrollIntoView; the spy stands in for it during this test only.
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    try {
      setup({ unplacedCount: 1, expandTo: 'report' }, [])
      expect(await screen.findByRole('button', { name: en.calendar.side.banner.hide })).toHaveAttribute('aria-expanded', 'true')
      expect(await screen.findByText(/Unfit 0/)).toBeInTheDocument()
      expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    }
  })

  it('lists the rows in order', () => {
    // S59: the row of a plan that is still being built comes first.
    expect([...BANNER_ROWS]).toEqual(['building', 'closure', 'review', 'report', 'split'])
  })
})

// S40 Task 5: Archi's request for a row. The harness stands in for CalendarPage: each press of its
// button is a new request (a new id) for the same row.
// `focus`: what the request says of the focus (S56 Task 9); left out, the request says nothing.
function RequestHarness({ row, focus, ...props }: BannerProps & { row: 'review' | 'report'; focus?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [request, setRequest] = useState<BannerRequest | null>(null)
  return (
    <>
      <h2 ref={heading} tabIndex={-1}>
        {en.calendar.page.planHeading}
      </h2>
      <button
        type="button"
        onClick={() => {
          setRequest((current) => ({ row, id: (current?.id ?? 0) + 1, ...(focus === undefined ? {} : { focus }) }))
        }}
      >
        test: request
      </button>
      <CalendarBanner {...props} request={request} focusAfter={heading} />
    </>
  )
}

function setupRequest(
  row: 'review' | 'report',
  { unplacedCount = 0, review = [OVERDUE], focus, onRequestTaken }: { unplacedCount?: number; review?: Block[]; focus?: boolean; onRequestTaken?: (id: number) => void } = {},
) {
  const fake = createFakeApi()
    .on('GET /me', ME)
    .on('GET /today', makeToday([]))
    .on('GET /review', { blocks: review })
    .on(
      { method: 'GET', path: /^\/plan/ },
      makePlan([], {
        unplaced: Array.from({ length: unplacedCount }, (_, i) => ({ task_id: `t${String(i)}`, exam_id: 'exam-1', exam_color_index: 0, title: `Unfit ${String(i)}`, minutes: 60 })),
      }),
    )
    .on('GET /exams', [])
    .on('GET /split-offers', { offers: [] })
  return renderBoard(
    <RequestHarness
      row={row}
      {...(focus === undefined ? {} : { focus })}
      {...(onRequestTaken === undefined ? {} : { onRequestTaken })}
      unplacedCount={unplacedCount}
      onPreview={vi.fn()}
      onOpenClosure={vi.fn()}
      blocks={[FRICTION]}
      exams={[]}
      me={ME}
      tz={CAL_TZ}
      now={Date.parse(CAL_NOW)}
      today={CAL_TODAY}
    />,
    { api: fake.api },
  )
}

function rowToggle(container: HTMLElement, name: 'review' | 'report') {
  const row = container.querySelector<HTMLElement>(`[data-banner-row="${name}"]`)
  if (row === null) throw new Error(`no ${name} row`)
  const button = row.querySelector<HTMLElement>('button[aria-expanded]')
  if (button === null) throw new Error(`no toggle on ${name}`)
  return button
}

describe('CalendarBanner: Archi asks for a row (S40)', () => {
  let scroll: ReturnType<typeof vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>>
  beforeEach(() => {
    // jsdom has no scrollIntoView.
    scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>()
    Element.prototype.scrollIntoView = scroll
  })
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('a request opens the review row, scrolls to it and moves the focus to its button', async () => {
    const { container } = setupRequest('review')
    await screen.findByText(en.review.title)
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'test: request' }))
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => {
      expect(rowToggle(container, 'review')).toHaveFocus()
    })
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('on a phone the row clears the sticky header: its scroll margin is the header’s height, and the focus does not scroll', async () => {
    // The phone's header and day strip (CalendarPage), 120px tall.
    const sticky = document.createElement('div')
    sticky.setAttribute('data-calendar-sticky', '')
    sticky.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 390, height: 120 })
    document.body.append(sticky)
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    try {
      const { container } = setupRequest('review')
      await screen.findByText(en.review.title)
      await userEvent.click(screen.getByRole('button', { name: 'test: request' }))
      await waitFor(() => {
        expect(rowToggle(container, 'review')).toHaveFocus()
      })
      const row = container.querySelector<HTMLElement>('[data-banner-row="review"]')
      expect(row?.style.scrollMarginTop).toBe('120px')
      expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
      const call = focus.mock.calls.at(-1)
      expect(focus.mock.contexts.at(-1)).toBe(rowToggle(container, 'review'))
      expect(call).toEqual([{ preventScroll: true }])
    } finally {
      sticky.remove()
    }
  })

  it('a request opens the report row', async () => {
    const { container } = setupRequest('report', { unplacedCount: 1, review: [] })
    await screen.findByText(en.calendar.side.banner.report(1))
    await userEvent.click(screen.getByRole('button', { name: 'test: request' }))
    expect(rowToggle(container, 'report')).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => {
      expect(rowToggle(container, 'report')).toHaveFocus()
    })
  })

  it('a new request for the same row, after it was closed, opens it again', async () => {
    const { container } = setupRequest('review')
    await screen.findByText(en.review.title)
    await userEvent.click(screen.getByRole('button', { name: 'test: request' }))
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(rowToggle(container, 'review'))
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'test: request' }))
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => {
      expect(rowToggle(container, 'review')).toHaveFocus()
    })
  })

  it('a request for a row that is not shown does nothing', async () => {
    const { container } = setupRequest('report')
    await screen.findByText(en.review.title)
    const ask = screen.getByRole('button', { name: 'test: request' })
    await userEvent.click(ask)
    expect(rowNames(container)).toEqual(['review'])
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'false')
    // A frame later the focus is still where the press left it.
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(ask).toHaveFocus()
    expect(scroll).not.toHaveBeenCalled()
  })

  // S56 Task 9: the review that opens by itself on a phone asks with focus: false.
  it('a request with focus: false opens the review row, leaves the focus and the scroll alone, and is taken', async () => {
    const onRequestTaken = vi.fn<(id: number) => void>()
    const { container } = setupRequest('review', { focus: false, onRequestTaken })
    await screen.findByText(en.review.title)
    const ask = screen.getByRole('button', { name: 'test: request' })
    await userEvent.click(ask)
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => {
      expect(onRequestTaken).toHaveBeenCalledWith(1)
    })
    // A frame later the focus is still where the press left it, and nothing scrolled.
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
    expect(ask).toHaveFocus()
    expect(scroll).not.toHaveBeenCalled()
  })

  it('a request with focus: false leaves a row the student opened as it is', async () => {
    const onRequestTaken = vi.fn<(id: number) => void>()
    const { container } = setupRequest('review', { focus: false, onRequestTaken, unplacedCount: 1 })
    await screen.findByText(en.review.title)
    await userEvent.click(rowToggle(container, 'report'))
    expect(rowToggle(container, 'report')).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'test: request' }))
    await waitFor(() => {
      expect(onRequestTaken).toHaveBeenCalledWith(1)
    })
    expect(rowToggle(container, 'report')).toHaveAttribute('aria-expanded', 'true')
    expect(rowToggle(container, 'review')).toHaveAttribute('aria-expanded', 'false')
  })

  it('expandTo="report" still opens the report on mount, with no request', async () => {
    setup({ unplacedCount: 1, expandTo: 'report', request: null }, [])
    expect(await screen.findByRole('button', { name: en.calendar.side.banner.hide })).toHaveAttribute('aria-expanded', 'true')
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' })
  })
})

describe('CalendarBanner: the closure row (S45)', () => {
  const r = en.closure.row

  it('one pending exam: the row comes first, says the question, and its button opens the sheet', async () => {
    const item = makeClosureItem()
    const { container, onOpenClosure } = setup({ unplacedCount: 1 }, [OVERDUE], [makeSplitOffer()], { pending: [item], waiting: [] })
    expect(await screen.findByText(r.say(item.exam_name))).toBeInTheDocument()
    await screen.findByText(s.say(FRICTION.task_title, 90, 30))
    expect(rowNames(container)).toEqual(['closure', 'review', 'report', 'split'])
    const row = container.querySelector<HTMLElement>('[data-banner-row="closure"]')
    if (row === null) throw new Error('no closure row')
    const button = within(row).getByRole('button', { name: r.open })
    expect(button).toHaveAttribute('aria-haspopup', 'dialog')
    expect(button).not.toHaveAttribute('aria-expanded')
    expect(button).not.toHaveAttribute('aria-controls')
    await userEvent.click(button)
    expect(onOpenClosure).toHaveBeenCalledWith('exam-1')
    // It opens no panel in place, and the other rows stay as they were.
    expect(row.children).toHaveLength(2)
    const others = Array.from(container.querySelectorAll('[data-banner-row]:not([data-banner-row="closure"])')).map((el) =>
      within(el as HTMLElement).getAllByRole('button')[0]?.getAttribute('aria-expanded'),
    )
    expect(others).toEqual(['false', 'false', 'false'])
  })

  it('opening the closure row leaves an open row open', async () => {
    const { onOpenClosure } = setup({}, [OVERDUE], [], { pending: [makeClosureItem()], waiting: [] })
    await userEvent.click(await screen.findByRole('button', { name: en.calendar.side.banner.review }))
    await userEvent.click(screen.getByRole('button', { name: r.open }))
    expect(onOpenClosure).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: en.calendar.side.banner.hide })).toHaveAttribute('aria-expanded', 'true')
  })

  it('two pending exams: the row counts them and opens the first', async () => {
    const pending = [makeClosureItem(), makeClosureItem({ exam_id: 'exam-2', exam_name: 'Algorithms' })]
    const { onOpenClosure } = setup({}, [], [], { pending, waiting: [] })
    expect(await screen.findByText(r.sayMany(2))).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: r.open }))
    expect(onOpenClosure).toHaveBeenCalledWith('exam-1')
  })

  it('only exams waiting for Moed B: no row', async () => {
    const { container, fake } = setup({}, [], [], { pending: [], waiting: [makeClosureItem({ state: 'waiting_moed_b' })] })
    await waitFor(() => {
      expect(fake.calls('GET', '/closures').length).toBeGreaterThan(0)
    })
    await waitFor(() => {
      expect(fake.calls('GET', '/review').length).toBeGreaterThan(0)
    })
    expect(container.querySelector('[data-banner-row]')).toBeNull()
  })

  it('a failed GET /closures shows no row and says nothing', async () => {
    const { container, fake } = setup({}, [], [], problem(500, 'internal'))
    await waitFor(() => {
      expect(fake.calls('GET', '/closures').length).toBeGreaterThan(0)
    })
    await waitFor(() => {
      expect(fake.calls('GET', '/review').length).toBeGreaterThan(0)
    })
    expect(container.querySelector('[data-banner-row]')).toBeNull()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('CalendarBanner: the split offer (S44)', () => {
  it('renders nothing with no offer and no other row', async () => {
    const { container, fake } = setup({}, [], [])
    await waitFor(() => {
      expect(fake.calls('GET', '/split-offers').length).toBeGreaterThan(0)
    })
    await waitFor(() => {
      expect(fake.calls('GET', '/review').length).toBeGreaterThan(0)
    })
    expect(container.querySelector('[data-banner-row]')).toBeNull()
  })

  it('a failed GET /split-offers shows no row and says nothing', async () => {
    const { container, fake } = setup({}, [], null)
    await waitFor(() => {
      expect(fake.calls('GET', '/split-offers').length).toBeGreaterThan(0)
    })
    await waitFor(() => {
      expect(fake.calls('GET', '/review').length).toBeGreaterThan(0)
    })
    expect(container.querySelector('[data-banner-row]')).toBeNull()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('shows the offer closed, last after the review and the report, with nothing previewed', async () => {
    const offer = makeSplitOffer()
    const { container, onPreview } = setup({ unplacedCount: 1 }, [OVERDUE], [offer])
    expect(await screen.findByText(s.say(offer.task_title, 90, 30))).toBeInTheDocument()
    await screen.findByText(en.review.title)
    expect(rowNames(container)).toEqual(['review', 'report', 'split'])
    const toggle = within(splitRow(container)).getByRole('button', { name: s.show })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).not.toHaveAttribute('aria-controls')
    expect(within(splitRow(container)).queryByRole('list')).not.toBeInTheDocument()
    expect(onPreview.mock.calls.every(([ghosts]) => ghosts.length === 0)).toBe(true)
  })

  // Review Focus 7: the title is the student's own text, isolated inside Archi's sentence.
  it('says a Hebrew task title inside the sentence, isolated', async () => {
    const title = 'תרגול: הקצאת זיכרון'
    setup({}, [], [makeSplitOffer({ task_title: title })])
    const say = await screen.findByText(s.say(title, 90, 30))
    expect(say.textContent).toContain(isolate(title))
  })

  it('opens to the parts in words, the two buttons and the ghosts; closing clears the ghosts', async () => {
    const offer = makeSplitOffer()
    const { container, onPreview } = setup({}, [], [offer])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    const row = within(splitRow(container))
    const close = row.getByRole('button', { name: en.calendar.side.banner.hide })
    expect(close).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById(close.getAttribute('aria-controls') ?? '')).not.toBeNull()
    expect(row.getByText(s.where(3))).toBeInTheDocument()
    expect(partTexts(container)).toEqual(offer.parts.map(partText))
    expect(partTexts(container)[0]).toBe('Today, 16:00–16:30, 30 min')
    expect(partTexts(container)[2]).toBe('Thu, 26 Nov, 09:00–09:30, 30 min')
    expect(row.getByRole('button', { name: 'Split into 3×30m' })).toBeInTheDocument()
    expect(row.getByRole('button', { name: s.notNow })).toBeInTheDocument()
    expect(row.queryByText(s.whole(durationText(offer.split_minutes)))).not.toBeInTheDocument()
    expect(lastPreview(onPreview)).toEqual([
      ['target', '2026-11-24'],
      ['target', '2026-11-25'],
      ['target', '2026-11-26'],
      ['leaving', 'block-1'],
    ])
    expect((onPreview.mock.lastCall?.[0] ?? []).filter((g) => g.tone === 'target').every((g) => g.colorIndex === 2 && g.front === true)).toBe(true)
    await userEvent.click(close)
    expect(onPreview).toHaveBeenLastCalledWith([])
    expect(within(splitRow(container)).getByRole('button', { name: s.show })).toHaveAttribute('aria-expanded', 'false')
  })

  it('a refresh that changes nothing does not preview again', async () => {
    const { onPreview, queryClient } = setup({}, [], [makeSplitOffer()])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    const calls = onPreview.mock.calls.length
    await queryClient.invalidateQueries()
    await screen.findByRole('button', { name: 'Split into 3×30m' })
    expect(onPreview.mock.calls).toHaveLength(calls)
  })

  // Review Focus 5: no number of parts and no length is fixed.
  it('an offer of two parts has two lines and "Split into 2×30m"', async () => {
    const base = makeSplitOffer()
    const offer = makeSplitOffer({ block: { ...base.block, ends_at: '2026-11-24T15:00:00Z', minutes: 60 }, split_minutes: 60, parts: base.parts.slice(0, 2) })
    const { container, onPreview } = setup({ blocks: [{ ...FRICTION, ends_at: '2026-11-24T15:00:00Z' }] }, [], [offer])
    expect(await screen.findByText(s.say(offer.task_title, 60, 30))).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: s.show }))
    expect(screen.getByText(s.where(2))).toBeInTheDocument()
    expect(partTexts(container)).toEqual(offer.parts.map(partText))
    expect(screen.getByRole('button', { name: 'Split into 2×30m' })).toBeInTheDocument()
    expect(lastPreview(onPreview).filter(([tone]) => tone === 'target')).toHaveLength(2)
  })

  it('an offer of uneven parts (30 + 45) names only the bite', async () => {
    const base = makeSplitOffer()
    const parts: SplitPart[] = [
      { starts_at: '2026-11-24T14:00:00Z', ends_at: '2026-11-24T14:30:00Z', minutes: 30 },
      { starts_at: '2026-11-25T07:00:00Z', ends_at: '2026-11-25T07:45:00Z', minutes: 45 },
    ]
    const offer = makeSplitOffer({ block: { ...base.block, ends_at: '2026-11-24T15:15:00Z', minutes: 75 }, split_minutes: 75, parts })
    const { container, onPreview } = setup({}, [], [offer])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    expect(screen.getByRole('button', { name: 'Split into 30m bites' })).toBeInTheDocument()
    expect(partTexts(container)).toEqual(['Today, 16:00–16:30, 30 min', 'Tomorrow, 09:00–09:45, 45 min'])
    // The ghosts draw the same two lengths.
    const targets = (onPreview.mock.lastCall?.[0] ?? []).filter((g) => g.tone === 'target')
    expect(targets.map((g) => g.endMin - g.startMin)).toEqual([30, 45])
  })

  it('says so when the split takes more than the deferred block', async () => {
    const base = makeSplitOffer()
    const more: SplitPart[] = [27, 28, 29].map((day) => ({ starts_at: `2026-11-${String(day)}T07:00:00Z`, ends_at: `2026-11-${String(day)}T07:30:00Z`, minutes: 30 }))
    const offer = makeSplitOffer({ split_minutes: 180, parts: [...base.parts, ...more] })
    const other: Block = { ...FRICTION, id: 'block-2', study_date: '2026-11-27', starts_at: '2026-11-27T07:00:00Z', ends_at: '2026-11-27T08:30:00Z' }
    const { onPreview } = setup({ blocks: [FRICTION, other] }, [], [offer])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    expect(screen.getByText(s.whole(durationText(180)))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Split into 6×30m' })).toBeInTheDocument()
    expect(lastPreview(onPreview).filter(([tone]) => tone === 'leaving')).toEqual([
      ['leaving', 'block-1'],
      ['leaving', 'block-2'],
    ])
  })

  it('shows one offer at a time; after "Not now" the next one comes, closed, and the focus goes to the heading', async () => {
    const first = makeSplitOffer()
    const second = makeSplitOffer({ task_id: 'task-2', task_title: 'Read: pointers', basis: 'basis-2' })
    const { container, fake, onPreview } = setup({}, [], [first, second])
    expect(await screen.findByText(s.say(first.task_title, 90, 30))).toBeInTheDocument()
    expect(screen.queryByText(s.say(second.task_title, 90, 30))).not.toBeInTheDocument()
    expect(container.querySelectorAll('[data-banner-row="split"]')).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: s.show }))
    await userEvent.click(screen.getByRole('button', { name: s.notNow }))
    expect(await screen.findByText(s.say(second.task_title, 90, 30))).toBeInTheDocument()
    expect(fake.calls('POST', `/tasks/${first.task_id}/split/dismiss`)).toHaveLength(1)
    expect(screen.queryByText(s.say(first.task_title, 90, 30))).not.toBeInTheDocument()
    expect(within(splitRow(container)).getByRole('button', { name: s.show })).toHaveAttribute('aria-expanded', 'false')
    expect(onPreview).toHaveBeenLastCalledWith([])
    expect(screen.getByRole('heading', { name: en.calendar.page.planHeading })).toHaveFocus()
  })

  it('"Not now" on the only offer takes the row away, clears the ghosts and moves the focus to the heading', async () => {
    const { container, onPreview } = setup({}, [], [makeSplitOffer()])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    await userEvent.click(screen.getByRole('button', { name: s.notNow }))
    await waitFor(() => {
      expect(container.querySelector('[data-banner-row]')).toBeNull()
    })
    expect(onPreview).toHaveBeenLastCalledWith([])
    expect(screen.getByRole('heading', { name: en.calendar.page.planHeading })).toHaveFocus()
  })

  // S44 final review, M3 (Review Focus 3): a refresh that takes the offer away under the open row.
  it('a refresh that takes the offer away removes the open row and clears the ghosts', async () => {
    const { container, fake, onPreview, queryClient } = setup({}, [], [makeSplitOffer()])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    expect(lastPreview(onPreview)).toHaveLength(4)
    fake.on('GET /split-offers', { offers: [] })
    await queryClient.invalidateQueries()
    await waitFor(() => {
      expect(container.querySelector('[data-banner-row="split"]')).toBeNull()
    })
    expect(onPreview).toHaveBeenLastCalledWith([])
  })

  // S44 final review, M3 (decision 12): the focus moves to the heading only when it fell to the body.
  it('when the offer leaves, a focus on another control stays there', async () => {
    const { container, fake, queryClient } = setup({}, [OVERDUE], [makeSplitOffer()])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    const review = await screen.findByRole('button', { name: en.calendar.side.banner.review })
    act(() => {
      review.focus()
    })
    fake.on('GET /split-offers', { offers: [] })
    await queryClient.invalidateQueries()
    await waitFor(() => {
      expect(container.querySelector('[data-banner-row="split"]')).toBeNull()
    })
    expect(review).toHaveFocus()
  })

  it('only one row is open: opening the review closes the split and clears its ghosts', async () => {
    const { container, onPreview } = setup({}, [OVERDUE], [makeSplitOffer()])
    await userEvent.click(await screen.findByRole('button', { name: s.show }))
    expect(lastPreview(onPreview)).toHaveLength(4)
    await userEvent.click(await screen.findByRole('button', { name: en.calendar.side.banner.review }))
    expect(onPreview).toHaveBeenLastCalledWith([])
    expect(within(splitRow(container)).getByRole('button', { name: s.show })).toHaveAttribute('aria-expanded', 'false')
    expect(within(splitRow(container)).queryByRole('list')).not.toBeInTheDocument()
  })
})

// S44 final review, I1: the server places the first bite at the running minute when today has free
// time, so the offer on screen is stale a minute later. While the row is open, the offers are asked
// for again once the first part's start has passed; never while it is closed.
describe('CalendarBanner: the open offer follows the clock (S44 I1)', () => {
  const NOW = Date.parse(CAL_NOW)
  const at = (ms: number) => new Date(ms).toISOString().replace('.000Z', 'Z')
  // The first part 40 seconds from now, the other two as in makeSplitOffer.
  function soon(shift: number, basis: string): SplitOffer {
    const base = makeSplitOffer()
    const first: SplitPart = { starts_at: at(NOW + shift), ends_at: at(NOW + shift + 30 * 60_000), minutes: 30 }
    return makeSplitOffer({ parts: [first, ...base.parts.slice(1)], basis })
  }
  const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) })

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  async function offersAsked(fake: ReturnType<typeof setup>['fake'], before: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    return fake.calls('GET', '/split-offers').length - before
  }

  it('an open row asks again when its first part starts, and shows the new times', async () => {
    const first = soon(40_000, 'basis-a')
    const next = soon(100_000, 'basis-b')
    const { container, fake, onPreview } = setup({}, [], [first])
    await user().click(await screen.findByRole('button', { name: s.show }))
    expect(partTexts(container)[0]).toBe(partText(first.parts[0] as SplitPart))
    fake.on('GET /split-offers', { offers: [next] })
    const before = fake.calls('GET', '/split-offers').length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000)
    })
    expect(fake.calls('GET', '/split-offers')).toHaveLength(before)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000)
    })
    await waitFor(() => {
      expect(partTexts(container)[0]).toBe(partText(next.parts[0] as SplitPart))
    })
    expect(fake.calls('GET', '/split-offers')).toHaveLength(before + 1)
    expect(within(splitRow(container)).getByRole('button', { name: en.calendar.side.banner.hide })).toHaveAttribute('aria-expanded', 'true')
    expect((onPreview.mock.lastCall?.[0] ?? []).find((g) => g.tone === 'target')?.label).toBe(formatRange(next.parts[0] as SplitPart, CAL_TZ))
  })

  it('an offer that comes back the same does not ask again', async () => {
    const first = soon(40_000, 'basis-a')
    const { fake } = setup({}, [], [first])
    await user().click(await screen.findByRole('button', { name: s.show }))
    const before = fake.calls('GET', '/split-offers').length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000)
    })
    // One refetch at the expiry; the same answer arms no second timer.
    expect(await offersAsked(fake, before)).toBe(1)
  })

  it('a closed row does not ask, also after it was open and closed', async () => {
    const { fake } = setup({}, [], [soon(40_000, 'basis-a')])
    const toggle = await screen.findByRole('button', { name: s.show })
    const u = user()
    await u.click(toggle)
    await u.click(screen.getByRole('button', { name: en.calendar.side.banner.hide }))
    const before = fake.calls('GET', '/split-offers').length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000)
    })
    expect(await offersAsked(fake, before)).toBe(0)
  })

  it('an open row whose offer is hours ahead does not ask within five minutes', async () => {
    const { fake } = setup({}, [], [makeSplitOffer()])
    await user().click(await screen.findByRole('button', { name: s.show }))
    const before = fake.calls('GET', '/split-offers').length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000)
    })
    expect(await offersAsked(fake, before)).toBe(0)
  })

  it('unmounting the banner clears the timer', async () => {
    const { fake, unmount } = setup({}, [], [soon(40_000, 'basis-a')])
    await user().click(await screen.findByRole('button', { name: s.show }))
    const before = fake.calls('GET', '/split-offers').length
    unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000)
    })
    expect(fake.calls('GET', '/split-offers')).toHaveLength(before)
  })
})

// S41: the gesture of a row. "Did not fit" and the split offer are things Archi thinks over: both are
// `flow` and ponder; the review is not, and arrives with no gesture.
describe('CalendarBanner: the rows ponder (S41)', () => {
  const frameOf = (row: HTMLElement) => row.querySelector('[data-mood]')

  it('the report row is flow and ponders; the review row has no gesture', async () => {
    const { container } = setup({ unplacedCount: 1 })
    await screen.findByText(en.calendar.side.banner.report(1))
    await screen.findByText(en.review.title)
    const report = container.querySelector<HTMLElement>('[data-banner-row="report"]')
    const review = container.querySelector<HTMLElement>('[data-banner-row="review"]')
    expect(frameOf(report as HTMLElement)).toHaveAttribute('data-mood', 'flow')
    expect(frameOf(report as HTMLElement)).toHaveAttribute('data-entrance', 'ponder')
    expect(frameOf(review as HTMLElement)).not.toHaveAttribute('data-entrance')
  })

  it('the split offer is flow and ponders', async () => {
    const offer = makeSplitOffer()
    const { container } = setup({}, [], [offer])
    await screen.findByText(s.say(offer.task_title, 90, 30))
    const frame = frameOf(splitRow(container))
    expect(frame).toHaveAttribute('data-mood', 'flow')
    expect(frame).toHaveAttribute('data-entrance', 'ponder')
  })
})
