import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Me } from '../api/me'
import { PlanReport } from '../board/PlanReport'
import { useReview } from '../board/review'
import { hourIn, reviewTitle } from '../board/time'
import type { Block } from '../board/types'
import { useClosures } from '../closure/api'
import { en } from '../i18n/en'
import type { Exam } from '../onboarding/types'
import { ReviewCard } from '../today/ReviewCard'
import { Row, type BannerRow, type RowProps } from './BannerRow'
import { BuildingRow } from './BuildingRow'
import type { CalendarBuild } from './buildingState'
import { ClosureRow } from './ClosureRow'
import type { Ghost } from './ghost'
import { useSplitOffers } from './splitOffers'
import { SplitRow } from './SplitRow'
import { STICKY_ATTRIBUTE } from './useAutoScroll'

// The strip of rows above the calendar: what Archi asks before the day starts. Each row is a
// closed line (Archi, a sentence, a button) that opens in place (Row, BannerRow.tsx); only one is
// open at a time.
//
// A row is a component that takes RowProps and shows only when it has something to say. It is
// listed in BANNER_ROWS, and in the two places below that read the array (the row's component and
// the rule for when it shows).
//
// `onPreview` is the banner's own list of ghosts on the grid (bannerGhosts of CalendarPage), apart
// from the one the sheets write: only the split row (S44) calls it, while it is open.
//
// The building row (S59) comes first, while the first plan is still being built or was just finished:
// it is what the whole calendar under it is about. It has no panel either (its button opens a sheet).
//
// The closure row (S45) comes next: an exam waiting for the student's decision is the news of the
// evening. It opens the closure sheet (onOpenClosure, one of CalendarPage's sheets), not a panel in
// place, so it never takes part in `open`.
// The task fixes this array as an export of this file (a plain constant next to the components).
// The names are typed in BannerRow.tsx (so the row imports nothing from here); the test of the order
// also keeps every name in the array.
// eslint-disable-next-line react-refresh/only-export-components
export const BANNER_ROWS = ['building', 'closure', 'review', 'report', 'split'] as const satisfies readonly BannerRow[]

function ReviewRow({ expanded, onToggle, count, title }: RowProps & { count: number; title: string }) {
  return (
    <Row
      name="review"
      mood="intentions"
      expanded={expanded}
      onToggle={onToggle}
      label={expanded ? en.calendar.side.banner.hide : en.calendar.side.banner.review}
      panel={<ReviewCard bare />}
    >
      <span className="font-semibold">{title}</span>
      {/* At nothing left the open card under the line says it is all done, next to where the
          focus falls; said here too, it would be said twice. */}
      {count === 0 ? null : `. ${en.review.lead(count)}`}
    </Row>
  )
}

function ReportRow({ expanded, onToggle, count, scrollOnMount }: RowProps & { count: number; scrollOnMount: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (scrollOnMount) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [scrollOnMount])
  return (
    <Row
      ref={ref}
      name="report"
      mood="flow"
      entrance="ponder"
      expanded={expanded}
      onToggle={onToggle}
      label={expanded ? en.calendar.side.banner.hide : en.calendar.side.banner.details}
      panel={<PlanReport bare />}
    >
      {en.calendar.side.banner.report(count)}
    </Row>
  )
}

// A row Archi was asked for (S40): each request has a new id, so the same row can be asked for again
// after it was closed. `focus: false` (S56, the review that opens by itself; on a computer too since S58): the row opens
// where it stands, with no scroll and no move of the focus, and only when no other row is open (the
// student's own choice stays). Left out, it is true.
export interface BannerRequest {
  row: 'review' | 'report'
  id: number
  focus?: boolean
}

export interface CalendarBannerProps {
  unplacedCount: number
  // Opens the report on mount and scrolls to it (the "what did not fit" link of other screens).
  expandTo?: 'report'
  // Opens that row, scrolls to it and moves the focus to its button; a row that is not shown is
  // left alone.
  request?: BannerRequest | null
  // Said once the banner took the request (opened its row, or found it not shown): the page owns the
  // request and clears it, so a banner that mounts again (after the network came back) never takes
  // it a second time.
  onRequestTaken?: (id: number) => void
  onPreview: (ghosts: Ghost[]) => void
  // The closure row's "Tell me": opens the closure sheet of that exam.
  onOpenClosure: (examId: string) => void
  // What the split row reads: the blocks on screen, the exams (for the colour), the profile's
  // waking hours, and the clock.
  blocks: Block[]
  exams: Exam[]
  me: Me | undefined
  tz: string
  now: number
  today: string
  // Where the focus goes when the split row leaves from under it (the heading above the banner).
  focusAfter: RefObject<HTMLElement | null>
  // S59: the first plan is being built, or was just finished (buildingState.ts); left out otherwise.
  build?: CalendarBuild | null
  onOpenSummary?: () => void
}

export function CalendarBanner({ unplacedCount, expandTo, request = null, onRequestTaken, onPreview, onOpenClosure, blocks, exams, me, tz, now, today, focusAfter, build = null, onOpenSummary }: CalendarBannerProps) {
  const review = useReview()
  // While the closures load, or if they fail, there is no row and no message (as the split offer).
  const closures = useClosures()
  const pending = closures.data?.pending ?? []
  // One offer at a time, the server's first. While the offers load, or if they fail, there is no
  // row and no message: the offer is an extra, not a state of the screen.
  const offers = useSplitOffers()
  const offer = offers.data?.offers[0]
  const offerId = offer?.task_id
  const [open, setOpen] = useState<BannerRow | null>(expandTo ?? null)
  // While the split row is open, the offer on it follows the clock (S44 I1): the server places the
  // first bite from the running minute when today has free time, so the offer it gives (and its
  // basis) is another one once the first part, or the block, has started. At that moment the offers
  // are asked for again, once. Closed or absent, there is no timer (no refetch by the minute, decision
  // 9). An answer with the same basis arms nothing, so a browser clock that runs ahead makes no loop.
  const refetchOffers = offers.refetch
  const basis = offer?.basis
  const expiresAt = offer === undefined ? null : Math.min(Date.parse(offer.block.starts_at), ...offer.parts.map((p) => Date.parse(p.starts_at)))
  useEffect(() => {
    if (open !== 'split' || expiresAt === null) return
    // A second past the start, so the server's running minute has moved on; an offer already past
    // asks at once.
    const timer = setTimeout(() => {
      void refetchOffers()
    }, Math.max(0, expiresAt - Date.now()) + 1000)
    return () => {
      clearTimeout(timer)
    }
  }, [open, basis, expiresAt, refetchOffers])
  // The offer left or gave way to the next one: that one shows closed (during the render, so no
  // frame shows it open).
  const [shownOffer, setShownOffer] = useState(offerId)
  if (shownOffer !== offerId) {
    setShownOffer(offerId)
    if (open === 'split') setOpen(null)
  }
  // The buttons of the open row left the tree with it. If the focus fell to the body, it goes to
  // the heading above the banner; the toast says what happened. A focus that is anywhere else stays.
  const last = useRef({ offerId, splitOpen: false })
  useEffect(() => {
    const { offerId: lastId, splitOpen } = last.current
    if (lastId !== offerId && splitOpen && (document.activeElement === null || document.activeElement === document.body)) {
      focusAfter.current?.focus()
    }
    last.current = { offerId, splitOpen: open === 'split' }
  }, [offerId, open, focusAfter])
  const count = (review.data?.blocks ?? []).filter((block) => block.status === 'planned').length
  // Archi's request (S40), during the render as the offer above, so no frame shows the row closed.
  // A request for the review waits for GET /review to answer: until then the row is not known to be
  // missing. Each id is taken once; a row that is not shown takes it and nothing opens.
  const [handled, setHandled] = useState<number | null>(null)
  const [focusRow, setFocusRow] = useState<BannerRequest | null>(null)
  const requestKnown = request !== null && (request.row === 'report' || review.data !== undefined || review.isError)
  if (request !== null && requestKnown && request.id !== handled) {
    setHandled(request.id)
    const shown = request.row === 'review' ? count > 0 : unplacedCount > 0
    if (shown && request.focus === false) {
      // A request with focus: false that finds another row open opens nothing, and is still taken
      // (handled above): the page already marked the day, so it is not asked for again.
      if (open === null) setOpen(request.row)
    } else if (shown) {
      setOpen(request.row)
      setFocusRow(request)
    }
  }
  // After the commit that opened the row, so the request is never cleared before it acted. Twice in
  // StrictMode: the page clears only the request of this id, so the second call changes nothing.
  useEffect(() => {
    if (handled !== null) onRequestTaken?.(handled)
  }, [handled, onRequestTaken])
  // The focus moves to the row's button in a frame: React Aria gives the focus back to the anchor in a
  // frame it asks for as Archi's sheet unmounts, a commit before this one, so this frame comes after
  // it (as CalendarSheets does for the closure).
  // On a phone the window scrolls under the sticky header and day strip, which scrollIntoView and
  // focus() know nothing of: the row keeps the header's height as its scroll margin (the measure
  // useAutoScroll takes), and the focus moves without a scroll of its own. On a computer there is no
  // sticky block, and the margin is 0.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusRow === null) return
    const frame = requestAnimationFrame(() => {
      const row = root.current?.querySelector<HTMLElement>(`[data-banner-row="${focusRow.row}"]`)
      if (row === null || row === undefined) return
      const sticky = document.querySelector(`[${STICKY_ATTRIBUTE}]`)?.getBoundingClientRect().height ?? 0
      row.style.scrollMarginTop = `${String(sticky)}px`
      row.scrollIntoView({ block: 'nearest' })
      row.querySelector<HTMLElement>('button[aria-expanded]')?.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [focusRow])
  // The review row stays while it is open, so the last "Done" does not take the row from under the
  // focus: it says it is all done until it is closed.
  const showReview = count > 0 || open === 'review'
  const showReport = unplacedCount > 0
  const [firstPending, ...restPending] = pending
  if (build === null && firstPending === undefined && !showReview && !showReport && offer === undefined) return null
  const toggle = (row: BannerRow) => () => {
    setOpen((current) => (current === row ? null : row))
  }
  return (
    <div ref={root} className="bg-surface">
      {build === null ? null : <BuildingRow build={build} onOpenSummary={() => onOpenSummary?.()} />}
      {firstPending === undefined ? null : <ClosureRow pending={[firstPending, ...restPending]} onOpen={onOpenClosure} />}
      {showReview ? <ReviewRow expanded={open === 'review'} onToggle={toggle('review')} onPreview={onPreview} count={count} title={reviewTitle(hourIn(tz, new Date(now)))} /> : null}
      {showReport ? (
        <ReportRow expanded={open === 'report'} onToggle={toggle('report')} onPreview={onPreview} count={unplacedCount} scrollOnMount={expandTo === 'report'} />
      ) : null}
      {offer === undefined ? null : (
        <SplitRow
          key={offer.task_id}
          expanded={open === 'split'}
          onToggle={toggle('split')}
          onPreview={onPreview}
          offer={offer}
          blocks={blocks}
          exams={exams}
          me={me}
          tz={tz}
          now={now}
          today={today}
        />
      )}
    </div>
  )
}
