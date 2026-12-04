import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { errorMessage } from '../api/client'
import { useShellFrame } from '../app/shellFrame'
import { ShellToolbar } from '../app/ShellToolbar'
import { Archie } from '../archie/Archie'
import { useBlockActions } from '../board/actions'
import { useBoardUserId } from '../board/api'
import { REPORT_HASH } from '../board/offerReplan'
import { useReview } from '../board/review'
import { addDays, dateIn, useProfileTimezone } from '../board/time'
import type { Block } from '../board/types'
import { takeEvents, useInboxSize } from '../celebrate/inbox'
import { dayCelebration, pickCelebration } from '../celebrate/rules'
import { readCelebrated, writeCelebrated } from '../celebrate/seen'
import { useClosures } from '../closure/api'
import { seenKey, wasShown } from '../closure/seen'
import { useArchiInContent } from '../companion/contentArchi'
import { takeIntent, useIntentWaiting } from '../companion/intent'
import { cachedGardenExams } from '../garden/useGardenExams'
import { en } from '../i18n/en'
import { OfflineNotice } from '../offline/OfflineNotice'
import { useReadOnly } from '../offline/useReadOnly'
import { sortByStart } from '../today/chooseNext'
import { Button } from '../ui/Button'
import { ButtonLink } from '../ui/ButtonLink'
import { useModalOpen } from '../ui/modalOpen'
import { Note } from '../ui/Note'
import { ErrorFigure } from '../companion/ErrorFigure'
import { ErrorState, LoadingState } from '../ui/states'
import { archiMoment, noteArchiInterrupt } from './archi'
import { useHiddenBusy } from './busyActions'
import { instantOf } from './busyTime'
import { BreakNotice } from './BreakNotice'
import { DraftSheet, PlanReadySheet } from './BuildingSheets'
import { draftItems, pendingDays, revealDays, useCalendarBuild, type DraftItem } from './buildingState'
import { CalendarBanner, type BannerRequest } from './CalendarBanner'
import { CalendarSheets, type SheetState } from './CalendarSheets'
import { CalendarToolbar } from './CalendarToolbar'
import { useCalendarUrl } from './calendarUrl'
import { DayStrip } from './DayStrip'
import { GridSkeleton } from './GridSkeleton'
import { restDays, shortDate, streakDays, wakingSpan, weekDays, weekRangeText } from './days'
import { gridSpan, HOUR_PX, localMinutes } from './geometry'
import type { Ghost } from './ghost'
import { PhoneHeader } from './PhoneHeader'
import { readReviewOpened, shouldAutoOpenReview, writeReviewOpened } from './reviewAutoOpen'
import { Sidebar } from './Sidebar'
import { TasksSheet } from './TasksSheet'
import { TimeGrid } from './TimeGrid'
import { STICKY_ATTRIBUTE, useAutoScroll } from './useAutoScroll'
import { useCalendarData } from './useCalendarData'
import { useIsDesktop } from './useIsDesktop'
import { useNow } from './useNow'
import { XpBurst } from './XpBurst'

const HOUR_MS = 3_600_000
const NO_DAYS = new Set<string>()
// The sheets that only read (S38): a block's actions (each one disabled there), a commitment, and the
// celebration of a Done (which a read-only calendar cannot earn). Every other sheet is a write.
const READ_ONLY_SHEETS = new Set<NonNullable<SheetState>['kind']>(['block', 'commitment', 'celebration'])

// The blocks of the range, with today's column taken from GET /today (the fresher of the two: the
// side panel and the minutes read it), each block once.
function mergeBlocks(planBlocks: Block[], todayBlocks: Block[], today: string | undefined): Block[] {
  const ids = new Set(todayBlocks.map((b) => b.id))
  return [...planBlocks.filter((b) => b.study_date !== today && !ids.has(b.id)), ...todayBlocks]
}

// The next round hour, for an hour, on `date`: the busy time that "Mark busy time" starts from.
function nextHourDraft(date: string, today: string, now: number, tz: string): { date: string; startsAt: string; endsAt: string } {
  let hour = Math.floor(localMinutes(new Date(now).toISOString(), today, tz) / 60) + 1
  let day = date
  if (day === today && hour >= 24) day = addDays(day, Math.floor(hour / 24))
  hour %= 24
  const start = instantOf(day, `${String(hour).padStart(2, '0')}:00`, tz) ?? now
  return { date: day, startsAt: new Date(start).toISOString(), endsAt: new Date(start + HOUR_MS).toISOString() }
}

// The calendar (S32): the home of the app. Every part was built on its own (Tasks 0–12); this is
// where they meet.
//
// - Data: the week of the date in the URL (or of today) from GET /plan, the seven days from today
//   from GET /plan with no range (Up next, the free-time list, the empty state), today from
//   GET /today, and the profile's waking hours for the other days (useCalendarData).
// - On a computer: the side panel, and beside it the banner and the grid of the week or the day, in
//   a box that scrolls under the shell's top bar; the toolbar lives in the shell's header
//   (ShellToolbar). The only h1 is out of sight: the title and the range.
// - On a phone: the header (the h1) and the strip of days stay at the top, the grid of one day
//   scrolls with the window, and the tasks bar sits above the navigation.
// - One sheet at a time (CalendarSheets), and two lists of ghosts, of which the grid draws one:
//   `ghosts` is the open sheet's, and a move to another date or view closes the sheet and clears it;
//   `bannerGhosts` is the banner's (the split offer of S44, while its row is open). The parts of a
//   split spread over days, sometimes into the next week, so that list stays across a move, and
//   only the row clears it. An open sheet has the grid to itself; when it closes, the banner's
//   ghosts show again.
// - The closure of an exam (S45): GET /closures' `pending` is the server's word on which exams wait
//   for the student's decision (it opens them two hours after the exam starts, and at 19:00 that day
//   when the exam has no start time; S48). The closure sheet is a branch of SheetState: the banner's row opens it, and it opens by itself once per exam and
//   sitting on this device (closure/seen.ts), when no other sheet is open. It is not about the week on
//   screen, so a move to another date or view leaves it open.
// - The celebration of S33 (plan decision 15): the Done events of this session wait in the inbox
//   (celebrate/inbox.ts) and are pulled when nothing else is open or about to open: no sheet, no
//   tasks sheet, GET /closures answered, GET /today and GET /progress not on their way, and no
//   closure opening by itself in the same pass (that one goes first: it is a decision, the
//   celebration can wait). Not about the week either, so a move leaves it open.
// - Without a network (S38): read only (useReadOnly, the one condition, passed down as `readOnly`).
//   The banner gives its place to the offline notice, no sheet that writes opens (openSheet), the
//   grid has no gestures, every action button is disabled, and a week the device never saved says so
//   instead of showing the last week under its header.
// - Archi's requests (S40): his sheet sends an intent (companion/intent.ts) and closes; the calendar
//   takes it once it is ready and opens what was asked for (the free-time sheet, today's summary, or
//   a row of the banner). His sheet is a Dialog but not one of CalendarSheets, so `sheet` is null
//   while it is open: `modalOpen` holds the closure and the celebration back while any Dialog is up,
//   and `intentWaiting` while a request waits (plan decision 11: what the student asked for first).
// - The first plan, while it is still being built (S59; buildingState.ts): the student is brought here
//   with a draft of the first study days. The draft's blocks are on the grid as DraftBlocks (a press
//   opens DraftSheet), the days after them say they are still being written, and the banner's first row
//   says what is happening. A calendar with only a draft is not "empty", and no day of it is a free day.
//   When the final plan has loaded, the draft gives way to it in one render, the days after the draft
//   come in one after the other, and the row offers the summary (PlanReadySheet); closing that ends it.
//   Both sheets are Dialogs of their own, so `modalOpen` holds the closure and the celebration back.
export function CalendarPage() {
  useShellFrame({ fullBleed: true, ownPhoneHeader: true })
  const desktop = useIsDesktop()
  const { view, date, setDate, setView, goToday } = useCalendarUrl()
  const tz = useProfileTimezone()
  const now = useNow()
  const data = useCalendarData(date)
  const build = useCalendarBuild({
    fetching: data.plan.isFetching || data.today.isFetching || data.ahead.isFetching,
    stamp: [data.plan.data, data.plan.dataUpdatedAt, data.today.data, data.today.dataUpdatedAt, data.ahead.data, data.ahead.dataUpdatedAt],
  })
  const writing = build?.phase === 'writing'
  // The draft block whose sheet is open, and whether the summary is.
  const [openDraft, setOpenDraft] = useState<DraftItem | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)
  // The draft left the grid (the final plan came): its sheet goes with it. During the render.
  if (openDraft !== null && !writing) setOpenDraft(null)
  const review = useReview()
  const actions = useBlockActions()
  // The events deleted on screen whose Undo window is still open (busyActions.ts).
  const hidden = useHiddenBusy()
  const location = useLocation()
  const [sheet, setSheet] = useState<SheetState>(null)
  const readOnly = useReadOnly()
  // Every sheet the page and its children ask for: while read only, only those that only read.
  const openSheet = (next: SheetState) => {
    if (readOnly && next !== null && !READ_ONLY_SHEETS.has(next.kind)) return
    setSheet(next)
  }
  // The phone's tasks sheet (TasksSheet): a sheet too, though not one of CalendarSheets'.
  const [tasksOpen, setTasksOpen] = useState(false)
  const userId = useBoardUserId()
  const queryClient = useQueryClient()
  const closures = useClosures()
  const pendingClosures = closures.data?.pending
  // The closures that were pending when the sheet last opened by itself. Each is offered by itself
  // once in this visit: the X on the first of two exams of the same evening leaves the second to the
  // banner's row (which counts them), instead of opening it at once.
  const offered = useRef(new Set<string>())
  // Set when the closure effect below opened the sheet in this pass: the celebration effect after it
  // still sees `sheet === null` there (and again in StrictMode's second run), so it waits for it.
  // Any sheet on screen clears it.
  const closureOpening = useRef(false)
  const inboxSize = useInboxSize()
  const intentWaiting = useIntentWaiting()
  const modalOpen = useModalOpen()
  // The row of the banner Archi was asked for; each request a new id (the same row can be asked
  // for again).
  const [bannerRequest, setBannerRequest] = useState<BannerRequest | null>(null)
  const requestCount = useRef(0)
  // The banner took it: cleared here, its one owner, so a banner that mounts again finds none.
  const bannerRequestTaken = useCallback((id: number) => {
    setBannerRequest((current) => (current?.id === id ? null : current))
  }, [])
  const [ghosts, setGhosts] = useState<Ghost[]>([])
  const [bannerGhosts, setBannerGhosts] = useState<Ghost[]>([])
  // The heading above the banner: where the focus goes when the split row leaves from under it.
  const planHeading = useRef<HTMLHeadingElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const gridBox = useRef<HTMLDivElement>(null)

  // A move to another date or view leaves no sheet open and no ghost behind (Review Focus 6).
  // During the render, so no frame shows a sheet of the range that was left.
  const navigation = `${view}|${date ?? ''}`
  const [shownNavigation, setShownNavigation] = useState(navigation)
  if (shownNavigation !== navigation) {
    setShownNavigation(navigation)
    // The closure sheet is about an exam, not the range that was left.
    if (sheet?.kind !== 'closure' && sheet?.kind !== 'celebration') setSheet(null)
    setGhosts([])
    setOpenDraft(null)
  }

  const todayData = data.today.data
  const planData = data.plan.data
  const today = todayData?.date

  // Archi's request (S40), before the closure's effect: in the pass that takes it, the closure and
  // the celebration still see `intentWaiting` and wait, so two sheets are never asked for in the
  // same pass. takeIntent empties the store, so StrictMode's second run (and any later pass) finds
  // nothing; an intent older than INTENT_TTL_MS reads as none. Read only, only today's summary is
  // done: the other leads and the free-time card are not offered then, and one that came anyway is
  // dropped.
  // It waits for GET /plan as well as GET /today, whatever the intent: the store gives the intent only
  // by taking it, and the banner (the review and the report) is drawn only with both. The grid waits
  // for both too, so the free-time sheet and the summary do not open over a loading calendar.
  // GET /plan failed: the calendar cannot answer, and an intent left waiting would hold the closure
  // and the celebration back for the whole visit. It is taken and dropped.
  const planKnown = planData !== undefined
  const planFailed = !planKnown && data.plan.isError
  useEffect(() => {
    if (!intentWaiting) return
    if (planFailed) {
      takeIntent(Date.now())
      return
    }
    if (modalOpen || sheet !== null || tasksOpen || today === undefined || !planKnown) return
    const intent = takeIntent(Date.now())
    if (intent === null) return
    if (readOnly && intent !== 'day') return
    // The store is external and its read takes the intent out: it cannot happen during the render
    // (StrictMode renders twice), so what it asks for is set here, once.
    switch (intent) {
      case 'freeTime':
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer to an external store, once
        setSheet({ kind: 'freeTime' })
        return
      case 'day':
        // The student asked for it: not a celebration, so nothing is stored as celebrated and Archi's
        // interruption clock is left alone.
        setSheet({ kind: 'celebration', celebration: dayCelebration(today) })
        return
      case 'review':
      case 'report':
        requestCount.current += 1
        setBannerRequest({ row: intent, id: requestCount.current })
    }
  }, [intentWaiting, planFailed, modalOpen, sheet, tasksOpen, today, planKnown, readOnly])

  // The morning review opens by itself (S56, Eyal's decision; on a computer too since S58): on the
  // first visit of the study day, and only when a past block waits for an answer (reviewAutoOpen.ts). After Archi's
  // request, and never in the same pass as one: an intent, a request the banner has not taken yet, or
  // any Dialog makes it wait. Like the intent it waits for GET /plan, so the banner is drawn. The day
  // is marked once checked, whether the row opens or there was nothing to review. The row opens in
  // place (focus: false): no scroll and no move of the focus, and the phone's first scroll stops at the
  // top of the banner (useAutoScroll), so it is on screen; a computer's banner sits above the box that
  // scrolls, so it always is. It is not a Dialog: the closure sheet and the
  // celebration keep their own rules. The day is read here and written before the request is set, so
  // StrictMode's second run finds the day marked.
  // A fresh GET /review, not only a cached one: a calendar that stayed mounted (a PWA back from the
  // background the next morning) holds yesterday's review, and the new day may answer before the
  // review's refetch (on mount, focus or reconnect) does. While it is on its way, or after it failed,
  // the decision waits.
  // The same for GET /today (S56 final round): the saved calendar has no age limit, so the cached
  // day may be yesterday's. A day that is on its way, or whose refetch failed, decides nothing.
  const reviewKnown = review.data !== undefined && !review.isFetching && !review.isError
  const freshToday = data.today.isFetching || data.today.isError ? undefined : today
  const reviewCount = (review.data?.blocks ?? []).filter((block) => block.status === 'planned').length
  const requestWaiting = bannerRequest !== null
  useEffect(() => {
    if (userId === null || !planKnown) return
    const decision = shouldAutoOpenReview({
      readOnly,
      today: freshToday,
      reviewKnown,
      reviewCount,
      lastOpened: readReviewOpened(userId),
      waiting: intentWaiting || requestWaiting || modalOpen,
    })
    // `freshToday === undefined` is already a 'wait'; said again only so TypeScript knows it below.
    if (decision === 'wait' || freshToday === undefined) return
    writeReviewOpened(userId, freshToday)
    if (decision === 'mark') return
    requestCount.current += 1
    setBannerRequest({ row: 'review', id: requestCount.current, focus: false })
  }, [userId, planKnown, readOnly, freshToday, reviewKnown, reviewCount, intentWaiting, requestWaiting, modalOpen])

  // The closure sheet opens by itself (plan decisions 1–2): the first pending exam whose sheet this
  // device has not shown yet, once the calendar has its day and no other sheet is open, the phone's
  // tasks sheet included (it waits for that one to close). It counts as shown when it shows
  // (CalendarSheets, onShown), not here.
  useEffect(() => {
    // Read only: the decision waits for the network (the row, and this, come back with it).
    if (readOnly) return
    if (today === undefined || sheet !== null || tasksOpen || userId === null || pendingClosures === undefined) return
    // Another Dialog is up (Archi's sheet), or the student asked Archi for something that waits:
    // that comes first, the closure after it (S40, plan decision 11).
    if (modalOpen || intentWaiting) return
    const item = pendingClosures.find((i) => !wasShown(userId, i) && !offered.current.has(seenKey(i)))
    if (item === undefined) return
    for (const i of pendingClosures) offered.current.add(seenKey(i))
    closureOpening.current = true
    setSheet({ kind: 'closure', examId: item.exam_id })
  }, [readOnly, today, sheet, tasksOpen, userId, pendingClosures, modalOpen, intentWaiting])

  // The celebration (plan decisions 3, 13–15): after the closure's effect, so a closure that opens by
  // itself goes first. The events are taken out of the inbox and what they earned is stored as
  // celebrated at once, even if the sheet is replaced later: a moment is offered once.
  const closuresKnown = pendingClosures !== undefined || closures.isError
  const badgeList = data.progress.data?.badges
  // Today as the server has it after the Done: a calendar that comes back from another screen first
  // shows the cache from before, and a refetch is on its way.
  const todayFetching = data.today.isFetching
  // And GET /progress: a Done patches only total_xp and level in the cache, so after a level up the
  // bounds are the old level's (the ring and the leaves would say too much) until settle()'s refetch,
  // which starts only after the event. A total outside its level's bounds is that patched cache. A
  // failed refetch stops the wait: the sheet then says what it has.
  const progressData = data.progress.data
  const progressStale =
    progressData !== undefined &&
    !data.progress.isError &&
    (progressData.total_xp < progressData.level_start_xp ||
      (progressData.next_level_xp !== null && progressData.total_xp >= progressData.next_level_xp))
  const progressFetching = data.progress.isFetching || progressStale
  useEffect(() => {
    if (sheet !== null) {
      closureOpening.current = false
      return
    }
    // Archi's sheet, or a request he passed on, comes first too (S40).
    const waiting =
      tasksOpen ||
      todayData === undefined ||
      todayFetching ||
      progressFetching ||
      userId === null ||
      !closuresKnown ||
      modalOpen ||
      intentWaiting
    if (inboxSize === 0 || waiting) return
    if (closureOpening.current) return
    const events = takeEvents()
    if (events.length === 0) return
    const { celebration, seen } = pickCelebration({
      events,
      now: Date.now(),
      today: todayData.date,
      todayBlocks: todayData.blocks,
      seen: readCelebrated(userId),
      badgeOrder: (badgeList ?? []).map((badge) => badge.key),
    })
    writeCelebrated(userId, seen)
    if (celebration === null) return
    noteArchiInterrupt(Date.now())
    // The inbox is an external store whose read takes the events out: it cannot happen during the
    // render (StrictMode renders twice), so the sheet it earns is set here, once.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer to an external store, once
    setSheet({ kind: 'celebration', celebration })
  }, [inboxSize, sheet, tasksOpen, todayData, todayFetching, progressFetching, userId, closuresKnown, badgeList, modalOpen, intentWaiting])
  const selected = date ?? today
  const week = selected === undefined ? [] : weekDays(selected)
  const days = selected === undefined ? [] : view === 'week' ? week : [selected]
  const todayBlocks = todayData?.blocks ?? []
  const blocks = mergeBlocks(planData?.blocks ?? [], todayBlocks, today)
  const busy = data.busy.filter((item) => !hidden.has(item.id))
  const me = data.me.data
  const rangeText = selected === undefined ? '' : view === 'week' ? weekRangeText(days) : shortDate(selected)
  const unplacedCount = planData?.unplaced.length ?? 0
  const drafts = draftItems(build, data.exams.data ?? [], tz)

  const dayBounds = useCallback(
    (day: string) => {
      if (todayData !== undefined && day === todayData.date) {
        const { day_starts_at: start, day_ends_at: end } = todayData
        return { dayStart: start === null ? null : Date.parse(start), dayEnd: end === null ? null : Date.parse(end) }
      }
      return wakingSpan(day, me, tz)
    },
    [todayData, me, tz],
  )

  const ready = todayData !== undefined && planData !== undefined && selected !== undefined && today !== undefined
  // A block still to come in the seven days from today (whatever week is on screen). While that
  // answer loads the calendar is not called empty; if it fails, the range alone decides.
  const aheadBlocks = data.ahead.data?.blocks ?? []
  const blockAhead = data.ahead.isPending || aheadBlocks.some((block) => block.state === 'upcoming')
  // Nothing at all to show: no block in the range or ahead, nothing that did not fit and nothing to
  // review. A past week with nothing in it is only a past week.
  // While the plan is being built the calendar is never the empty one: its blocks are on their way.
  const empty =
    ready &&
    !writing &&
    blocks.length === 0 &&
    !blockAhead &&
    unplacedCount === 0 &&
    reviewCount === 0 &&
    (days[days.length - 1] ?? '') >= today
  const showGrid = ready && !empty
  // The tasks sheet leaves the tree with its bar (a computer's width, a day that empties) without
  // calling onOpenChange: an open flag left behind would hold the closure sheet back for the whole
  // visit. Reset during the render, as the navigation above.
  const tasksShown = !desktop && todayData !== undefined && !empty
  if (!tasksShown && tasksOpen) setTasksOpen(false)
  // Not on the previous week kept on screen while the next one loads (placeholder data): that grid
  // has no block of the new week, and would take the one scroll the new week gets (decision 13).
  useAutoScroll(scroller, gridBox, `${view}|${days[0] ?? ''}`, showGrid && !data.plan.isPlaceholderData)

  // No free days while I write: a day without blocks is only a day I have not reached.
  const rest = ready && !writing ? restDays(week, blocks, today) : NO_DAYS
  const streak = streakDays(data.progress.data)
  const hour = today === undefined ? 0 : Math.floor(localMinutes(new Date(now).toISOString(), today, tz) / 60) % 24
  const moment = archiMoment({
    reviewCount,
    unplacedCount,
    todayIsRest: today !== undefined && rest.has(today),
    todayBlocks,
    hour,
    building: writing,
  })
  // What the free-time sheet can bring forward: the next blocks from now, not the week on screen.
  // Tomorrow's first planned block, for the celebration of a completed day.
  const tomorrow = today === undefined ? undefined : addDays(today, 1)
  const tomorrowFirst = sortByStart(aheadBlocks.filter((b) => b.study_date === tomorrow && b.status === 'planned'))[0] ?? null
  const upcoming = sortByStart(
    mergeBlocks(aheadBlocks, todayBlocks, today).filter((b) => b.status === 'planned' && Date.parse(b.starts_at) > now),
  )

  const openBlock = (block: Block) => {
    openSheet({ kind: 'block', block })
  }
  const deferBlock = (block: Block) => {
    openSheet({ kind: 'defer', block })
  }
  const freeTime = () => {
    openSheet({ kind: 'freeTime' })
  }
  const markBusy = () => {
    if (today === undefined || selected === undefined) return
    openSheet({ kind: 'busyNew', draft: nextHourDraft(selected < today ? today : selected, today, now, tz) })
  }
  const move = (step: number) => {
    if (selected !== undefined) setDate(addDays(selected, step))
  }

  const stale = (data.today.isError && todayData !== undefined) || (data.plan.isError && planData !== undefined)
  const retry = () => {
    void data.today.refetch()
    void data.plan.refetch()
  }

  // Read only, LoadingState says in words that nothing is saved: it needs the page's gutters (the
  // online skeleton keeps its own look).
  const notSaved = (
    <div className="px-4 py-6">
      <LoadingState shape="card" />
    </div>
  )

  // The answer the screen could not do without, when it failed and nothing of it is kept: then the
  // calendar is an error with Archi (S58, C1), in the place of the grid. On a computer, when it is
  // GET /today that failed, in the place of both columns, since the side panel has nothing it can
  // trust either; when only GET /plan failed, the side panel and the banner stay.
  const failedQuery = todayData === undefined ? data.today : planData === undefined ? data.plan : null
  const failed = failedQuery !== null && failedQuery.isError && !(readOnly && data.plan.isPlaceholderData) ? failedQuery : null
  const failure =
    failed === null ? null : (
      <ErrorState
        figure={<ErrorFigure />}
        message={errorMessage(failed.error)}
        onRetry={() => {
          void failed.refetch()
        }}
      />
    )
  const wholeScreen = failed !== null && todayData === undefined

  // What stands in the place of the grid: the loading, an error, the empty calendar, or the grid.
  // The loading is the grid's own shape (GridSkeleton, S58), in the page's gutters on a phone.
  function body(hourPx: number, onSwipeDay?: (direction: 1 | -1) => void) {
    // Read only, a week the device never saved has nothing to show: not even the last week kept on
    // screen while it loads (placeholder data), which would sit under the new week's header.
    if (readOnly && data.plan.isPlaceholderData) return notSaved
    if (todayData === undefined || planData === undefined) {
      if (failure !== null) return <div className="px-page py-section">{failure}</div>
      if (readOnly) return notSaved
      const skeleton = <GridSkeleton hourPx={hourPx} days={view === 'week' && desktop ? 7 : 1} />
      return desktop ? skeleton : <div className="px-page py-section">{skeleton}</div>
    }
    if (!showGrid) return <EmptyCalendar />
    return (
      <div ref={gridBox}>
        <TimeGrid
          days={days}
          today={today}
          view={view}
          span={gridSpan({
            days,
            blocks: [...blocks, ...drafts.map((d) => ({ study_date: d.date, starts_at: d.block.starts_at, ends_at: d.block.ends_at }))],
            busy,
            wake: me?.wake_time ?? null,
            sleep: me?.sleep_time ?? null,
            tz,
          })}
          hourPx={hourPx}
          blocks={blocks}
          busy={busy}
          ghosts={sheet === null ? bannerGhosts : ghosts}
          tz={tz}
          now={now}
          restDays={rest}
          streakDays={streak}
          showHeader={desktop}
          rangeText={rangeText}
          onOpenBlock={openBlock}
          readOnly={readOnly}
          onOpenBusy={(item) => {
            openSheet(item.source === 'event' ? { kind: 'busyEdit', item } : { kind: 'commitment', item })
          }}
          dayBounds={dayBounds}
          onSwipeAction={(block, action) => {
            if (readOnly) return
            if (action === 'defer') deferBlock(block)
            else actions.skip(block)
          }}
          onCreateBusy={(range) => {
            openSheet({ kind: 'busyNew', draft: range })
          }}
          {...(onSwipeDay === undefined ? {} : { onSwipeDay })}
          drafts={drafts}
          onOpenDraft={setOpenDraft}
          pendingDays={pendingDays(build, days, today, drafts)}
          revealDays={revealDays(build, days)}
        />
      </div>
    )
  }

  // Read only, the notice already says the calendar is as of a time: no second note about it.
  const staleNote = stale && !readOnly ? (
    <div className="px-4 py-2">
      <Note
        tone="warning"
        action={
          <Button variant="secondary" onPress={retry}>
            {en.common.retry}
          </Button>
        }
      >
        {en.calendar.page.stale}
      </Note>
    </div>
  ) : null

  // Read only, every row of the banner is a write (a review, a preview, a split, a closure).
  const banner = ready && !readOnly ? (
    <CalendarBanner
      unplacedCount={unplacedCount}
      request={bannerRequest}
      onRequestTaken={bannerRequestTaken}
      {...(location.hash === REPORT_HASH ? { expandTo: 'report' as const } : {})}
      onPreview={setBannerGhosts}
      onOpenClosure={(examId) => {
        openSheet({ kind: 'closure', examId })
      }}
      blocks={blocks}
      exams={data.exams.data ?? []}
      me={me}
      tz={tz}
      now={now}
      today={today}
      focusAfter={planHeading}
      build={build}
      onOpenSummary={() => {
        setSummaryOpen(true)
      }}
    />
  ) : null

  // The sheets of the build, beside the calendar's own (they read, and never write).
  const buildSheets = (
    <>
      <DraftSheet
        draft={openDraft}
        tz={tz}
        onClose={() => {
          setOpenDraft(null)
        }}
      />
      {build?.phase === 'ready' ? (
        <PlanReadySheet
          result={build.result}
          exams={data.exams.data ?? []}
          isOpen={summaryOpen}
          onClose={() => {
            setSummaryOpen(false)
            build.dismiss()
          }}
        />
      ) : null}
    </>
  )

  const sheets =
    today === undefined ? null : (
      <CalendarSheets
        sheet={sheet}
        setSheet={openSheet}
        setGhosts={setGhosts}
        blocks={blocks}
        upcoming={upcoming}
        tz={tz}
        today={today}
        now={now}
        pending={pendingClosures ?? []}
        focusAfter={planHeading}
        progress={data.progress.data}
        todayBlocks={todayBlocks}
        tomorrowFirst={tomorrowFirst}
        gardenExams={sheet?.kind === 'celebration' ? cachedGardenExams(queryClient, userId, data.exams.data ?? []) : []}
      />
    )

  const breakNotice = todayData === undefined ? null : <BreakNotice todayBlocks={todayBlocks} now={now} tz={tz} />

  if (desktop) {
    return (
      <>
        <h1 className="sr-only">{en.calendar.page.heading(selected === undefined ? null : rangeText)}</h1>
        {selected === undefined ? null : (
          <ShellToolbar>
            <CalendarToolbar
              view={view}
              rangeText={rangeText}
              onToday={goToday}
              onPrevious={() => {
                move(view === 'week' ? -7 : -1)
              }}
              onNext={() => {
                move(view === 'week' ? 7 : 1)
              }}
              onView={setView}
            />
          </ShellToolbar>
        )}
        {wholeScreen ? (
          <div className="mx-auto max-w-md px-page py-section">{failure}</div>
        ) : (
          <div className="grid h-[calc(100dvh-var(--spacing-topbar))] grid-cols-[300px_1fr]">
            <div data-calendar-side="" className="flex min-h-0">
              {todayData === undefined ? (
                // The side panel's place while GET /today loads (S58): its lines, not an empty column.
                // Hidden from screen readers: the grid's skeleton already says "Loading…" once. Read
                // only, nothing loads, and the grid's place alone says the week is not on this device.
                readOnly ? null : (
                  <div aria-hidden="true" className="w-full px-4 py-6">
                    <LoadingState shape="text" rows={4} />
                  </div>
                )
              ) : (
                <Sidebar
                  todayData={todayData}
                  ahead={data.ahead.data}
                  exams={data.exams.data ?? []}
                  tz={tz}
                  moment={moment}
                  now={now}
                  onFreeTime={freeTime}
                  onMarkBusy={markBusy}
                  onDefer={deferBlock}
                  onOpenBlock={openBlock}
                  readOnly={readOnly}
                />
              )}
            </div>
            <div className="relative flex min-h-0 min-w-0 flex-col">
              {/* The banner's rows are h3 (the review's blocks): their parent, out of sight. */}
              <h2 ref={planHeading} tabIndex={-1} className="sr-only">
                {en.calendar.page.planHeading}
              </h2>
              {banner}
              {readOnly ? (
                <div className="px-4 py-2">
                  <OfflineNotice />
                </div>
              ) : null}
              {staleNote}
              <div ref={scroller} data-calendar-scroller="" className="min-h-0 flex-1 overflow-y-auto pb-anchor-clear-lg">
                {body(HOUR_PX.desktop)}
              </div>
              {breakNotice}
            </div>
          </div>
        )}
        {sheets}
        {buildSheets}
        <XpBurst />
      </>
    )
  }

  const phoneDate = selected ?? dateIn(tz)
  return (
    // Room under the last hour for the tasks bar, which floats above the navigation.
    <div className="pb-16">
      <div {...{ [STICKY_ATTRIBUTE]: '' }} className="sticky top-0 z-30 bg-canvas">
        {/* Above the header, as in the prototype, but in the sticky block: the page opens scrolled to
            now, and the notice must be on screen. It takes the notch's padding from the header, and
            padding (not margin), so no gap above the block lets the grid show through. */}
        {readOnly ? (
          <div className="px-3.5 pt-[calc(env(safe-area-inset-top)+0.25rem)] pb-1.5">
            <OfflineNotice />
          </div>
        ) : null}
        <PhoneHeader
          padNotch={!readOnly}
          date={phoneDate}
          today={today ?? phoneDate}
          onWeek={(step) => {
            move(step * 7)
          }}
        />
        {selected === undefined || today === undefined ? null : (
          <DayStrip
            days={week}
            selected={selected}
            today={today}
            blocks={empty ? [] : blocks}
            streakDays={empty ? NO_DAYS : streak}
            onSelect={setDate}
            drafts={drafts}
          />
        )}
      </div>
      <h2 ref={planHeading} tabIndex={-1} className="sr-only">
        {en.calendar.page.planHeading}
      </h2>
      {banner}
      {staleNote}
      {/* The empty calendar has no tasks bar (as in the prototype): there is no block to list.
          It comes before the grid in the DOM (M16, S29), so the keyboard reaches the summary of the
          day before every block of it; it is fixed above the bottom navigation, so this does not
          move it on screen. */}
      {todayData === undefined || empty ? null : (
        <TasksSheet
          todayData={todayData}
          tz={tz}
          onFreeTime={freeTime}
          onMarkBusy={markBusy}
          onOpenBlock={openBlock}
          readOnly={readOnly}
          open={tasksOpen}
          onOpenChange={setTasksOpen}
          {...(writing ? { note: en.calendar.archi.building } : {})}
        />
      )}
      {body(HOUR_PX.phone, move)}
      {breakNotice}
      {sheets}
      {buildSheets}
      <XpBurst />
    </div>
  )
}

// Nothing on the calendar at all: Archi at rest, and the way to a plan, which starts at the exams.
// He is here, so not in the anchor too (S58, C10).
function EmptyCalendar() {
  useArchiInContent()
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-page py-section text-center">
      <div className="w-[270px]">
        <Archie mood="rest" decorative />
      </div>
      <h2 className="text-title font-semibold">{en.today.noTasks}</h2>
      <p className="text-ink-muted">{en.today.noTasksHint}</p>
      <ButtonLink to="/exams" variant="primary">
        {en.today.toExams}
      </ButtonLink>
    </div>
  )
}
