import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useBoardUserId } from '../board/api'
import { dateIn, hourIn, useProfileTimezone } from '../board/time'
import { useIsDesktop } from '../calendar/useIsDesktop'
import { examState } from '../closure/types'
import { useReadOnly } from '../offline/useReadOnly'
import { examsKey, type Exam } from '../onboarding/api'
import { ArchiAnchor } from './ArchiAnchor'
import { ArchiSheet } from './ArchiSheet'
import { useArchiShownInContent } from './contentArchi'
import { sendIntent, type ArchiIntent } from './intent'
import { readLead, type Lead } from './lead'
import { hasAnchor, screenOf, type ScreenKey } from './screenOf'
import { useTier } from './tier'

// The path is a literal because app/routes.tsx imports AppShell, which renders this (the same
// reason DESTINATIONS of the shell is written in literals).
const CALENDAR = '/calendar'

// What the sheet says about a screen describes what is on it: blocks, rows of exams, an exam's
// plan. A screen in its empty state has none of those, so there he says nothing about it.
// The cache alone answers, as for the lead: the list of exams is the one the calendar, the exams
// screen and an exam's screen already asked for, so it is what the screen behind the sheet shows.
// While the cache does not know (no answer yet, or a failed one), the explanation stays.
function screenIsEmpty(screen: ScreenKey | null, pathname: string, queryClient: QueryClient, userId: string | null): boolean {
  if (screen === null || userId === null) return false
  const exams = queryClient.getQueryData<Exam[]>(examsKey(userId))
  if (exams === undefined) return false
  if (screen === 'calendarPhone' || screen === 'calendarDesktop' || screen === 'exams') return exams.length === 0
  if (screen === 'exam') {
    // The last segment is the exam's id, as the server gave it. Not in the list, waiting for a
    // decision or closed: the screen has no timeline and nothing to edit.
    const id = pathname.replace(/\/$/, '').split('/').pop()
    const exam = exams.find((item) => item.id === id)
    return exam === undefined || examState(exam) !== 'active'
  }
  // The progress and the settings are whole without an exam.
  return false
}

/*
  Archi's presence on a screen (S40, Task 4): the anchor, and the sheet it opens. This is where the
  parts meet: the tier, the network, the path, the cache and the intent store. The sheet itself
  knows none of them.

  Everything he says first is decided on the press and held until the next one (decision 10): the
  lead, and whether the screen behind has something to explain. Both are read from the cache as it
  is: he has no query of his own, so the shell gains no request by having him on every screen.

  The sheet is in the tree only while it is open (decision 9), taken off at once, without an exit
  animation. React Aria gives the focus back to the anchor a frame later, not at once: the frame it
  asks for as the sheet's focus scope unmounts. So a card closes the sheet first and sends the intent
  (and opens the calendar) in a frame asked for after that one: the sheet the calendar then opens
  finds the focus on the anchor and records it as its opener, and closing that sheet brings the
  focus home; the move to the calendar asks the shell to keep the focus where it is (useRouteFocus),
  so the calendar's heading does not take it first. The intent waits in a ref, so StrictMode's double
  effect sends it once; the X and Escape leave none.

  A move to another path (Back, a link) closes the sheet: what he decided on the press was about the
  screen that was left.
*/
export function ArchiCompanion() {
  const [open, setOpen] = useState(false)
  const [lead, setLead] = useState<Lead>(null)
  const [empty, setEmpty] = useState(false)
  // The hour of the profile's clock at the press: the name of the review's card (S29 decision D).
  const [hour, setHour] = useState(0)
  const tier = useTier()
  const readOnly = useReadOnly()
  const desktop = useIsDesktop()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const userId = useBoardUserId()
  const tz = useProfileTimezone()
  const screen = screenOf(pathname, desktop)
  // The card the student chose, until the frame after the sheet has gone.
  const pending = useRef<ArchiIntent | null>(null)
  // The screen draws him in its empty state (S58, contentArchi.ts): one Archi on the screen, so no
  // anchor, and a sheet that was open goes with it (during the render, as a move does below).
  const inContent = useArchiShownInContent()
  if (inContent && open) setOpen(false)

  // During the render, so no frame shows the sheet over the new screen.
  const [shownPath, setShownPath] = useState(pathname)
  if (shownPath !== pathname) {
    setShownPath(pathname)
    if (open) setOpen(false)
  }

  function onPress() {
    const now = Date.now()
    setLead(readLead(queryClient, userId, readOnly, now, tz))
    setHour(hourIn(tz, new Date(now)))
    setEmpty(screenIsEmpty(screen, pathname, queryClient, userId))
    setOpen(true)
  }

  // The intent waits in its store for the calendar to take it (Task 5); from any other screen the
  // calendar is opened for it. Both a frame after the sheet has gone (above).
  function onAct(intent: ArchiIntent) {
    pending.current = intent
    setOpen(false)
  }

  useEffect(() => {
    if (open || pending.current === null) return
    const frame = requestAnimationFrame(() => {
      const intent = pending.current
      if (intent === null) return
      pending.current = null
      sendIntent(intent)
      // keepFocus: the new screen does not take the focus to its title (useRouteFocus). It stays on
      // the anchor, where React Aria put it back, so the sheet the calendar opens records the anchor
      // as its opener and gives the focus back to it (bug 19).
      if (pathname !== CALENDAR) void navigate(CALENDAR, { state: { keepFocus: true } })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [open, pathname, navigate])

  // No anchor beside the form that deletes the account (screenOf.ts); the path closed any open sheet above.
  if (inContent || !hasAnchor(pathname)) return null

  return (
    <>
      <ArchiAnchor onPress={onPress} />
      {open ? (
        <ArchiSheet
          tier={tier}
          screen={empty ? null : screen}
          lead={lead}
          readOnly={readOnly}
          today={dateIn(tz)}
          hour={hour}
          onAct={onAct}
          onClose={() => {
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
