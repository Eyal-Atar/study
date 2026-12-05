import { useT } from '../i18n/LocaleProvider'
import { useReadOnly } from '../offline/useReadOnly'
import { DayDots, MutedText, SecondaryButton, TextButton } from '../wn'
import { actionErrorKey, useDefer, useNext, useReschedule } from './api'
import { DayDoneCard } from './DayDoneCard'
import { MissedCard } from './MissedCard'
import { calendarPath } from './paths'
import { Screen } from './Screen'
import { StatusLine } from './StatusLine'
import { TaskCard } from './TaskCard'
import { TopBar } from './TopBar'
import type { Next, NextBlock } from './types'

// Past this many blocks in a day the row of dots no longer fits between the two links, so the count
// is written in words instead.
const MAX_DOTS = 8

// Where today stands: a dot for every block of the day, the current one drawn long (DayDots of the
// kit), or the same in words when the day is too long for dots.
function TodayCount({ today }: { today: Next['today'] }) {
  const t = useT()
  const current = today.done
  // A day whose count is behind the block on screen still shows that block as one of its dots.
  const total = Math.max(today.total, current + 1)
  const label = t.next.count(current + 1, total)
  if (total > MAX_DOTS) {
    return (
      <p className="text-wn-small">
        <MutedText>{label}</MutedText>
      </p>
    )
  }
  return <DayDots current={current} total={total} label={label} />
}

// The screen of a block to do now (state task or simulation): the card, and under it the quiet ways
// out. "Not now" moves the block to its next free place; while that request is out nothing else on
// the screen can be pressed. Without a network the saved plan is shown and can be started, but not moved.
function TaskScreen({ next, block }: { next: Next; block: NextBlock }) {
  const t = useT()
  const readOnly = useReadOnly()
  const defer = useDefer()
  const busy = defer.isPending
  // The failure of a "Not now" belongs to the block it was pressed on, not to the one that came after.
  const failed = defer.isError && defer.variables.blockId === block.id
  return (
    <Screen>
      <TopBar />
      <TaskCard block={block} isDisabled={busy} />
      {readOnly ? (
        <StatusLine offline>{t.common.offline}</StatusLine>
      ) : failed ? (
        <StatusLine>{actionErrorKey(defer.error) === 'noRoom' ? t.next.noRoom : t.common.actionError}</StatusLine>
      ) : null}
      <div className="flex items-center justify-between px-1">
        <TextButton
          isDisabled={busy || readOnly}
          onPress={() => {
            defer.mutate({ blockId: block.id })
          }}
        >
          {t.next.notNow}
        </TextButton>
        <TodayCount today={next.today} />
        <TextButton to={calendarPath()} isDisabled={busy}>
          {t.common.calendar}
        </TextButton>
      </div>
    </Screen>
  )
}

// The screen of a block that ended with no mark (state missed): the coral card takes the place of the
// next thing, and under it "Tomorrow" and the calendar, with no dots. Both moves are one request
// (reschedule); while it is out nothing can be pressed, and without a network neither can be asked.
function MissedScreen({ next, block }: { next: Next; block: NextBlock }) {
  const t = useT()
  const readOnly = useReadOnly()
  const reschedule = useReschedule()
  const busy = reschedule.isPending
  // The failure of a move belongs to the block it was pressed on, not to the one that came after.
  const failed = reschedule.isError && reschedule.variables.blockId === block.id
  return (
    <Screen>
      <TopBar />
      <MissedCard
        next={next}
        block={block}
        isDisabled={busy}
        canMove={!readOnly}
        onMoveToday={() => {
          reschedule.mutate({ blockId: block.id, when: 'today' })
        }}
      />
      {readOnly ? (
        <StatusLine offline>{t.common.offline}</StatusLine>
      ) : failed ? (
        <StatusLine>{actionErrorKey(reschedule.error) === 'noRoom' ? t.next.noRoom : t.common.actionError}</StatusLine>
      ) : null}
      <div className="flex items-center justify-between px-1">
        <TextButton
          isDisabled={busy || readOnly}
          onPress={() => {
            reschedule.mutate({ blockId: block.id, when: 'tomorrow' })
          }}
        >
          {t.missed.tomorrow}
        </TextButton>
        <TextButton to={calendarPath()} isDisabled={busy}>
          {t.common.calendar}
        </TextButton>
      </div>
    </Screen>
  )
}

// The screen of a day with nothing left (state day_done): the quiet card, and the calendar alone
// under it, at the far side where it sits on the other states.
function DayDoneScreen({ next }: { next: Next }) {
  const t = useT()
  const readOnly = useReadOnly()
  return (
    <Screen>
      <TopBar />
      <DayDoneCard next={next} />
      {readOnly ? <StatusLine offline>{t.common.offline}</StatusLine> : null}
      <div className="flex items-center justify-end px-1">
        <TextButton to={calendarPath()}>{t.common.calendar}</TextButton>
      </div>
    </Screen>
  )
}

// The main screen: the one next thing (W04). GET /next decides what it is; this draws it.
// Loading draws the top bar alone, with no skeleton: the answer comes from the device snapshot or in
// a moment from the server. An error with nothing to show offers to ask again; an error over an
// answer already on screen (the refresh every minute) keeps the answer.
export function NextPage() {
  const t = useT()
  const next = useNext()

  if (next.data === undefined) {
    if (next.isError) {
      return (
        <Screen>
          <TopBar />
          {/* An alert: the failure is read out when it appears, as on every other screen of the app. */}
          <div role="alert" className="flex flex-col gap-5 pt-5">
            {/* The h1 of this state: the screen has no other title to give a screen reader. */}
            <h1 className="text-wn-lead font-medium">{t.common.loadError}</h1>
            <SecondaryButton
              onPress={() => {
                void next.refetch()
              }}
            >
              {t.common.retry}
            </SecondaryButton>
          </div>
        </Screen>
      )
    }
    return (
      <Screen>
        <TopBar />
        <h1 className="sr-only" data-route-focus="loading">
          {t.common.loading}
        </h1>
      </Screen>
    )
  }

  const { state, block } = next.data
  if (state === 'day_done' || block === null) return <DayDoneScreen next={next.data} />
  if (state === 'missed') return <MissedScreen next={next.data} block={block} />
  return <TaskScreen next={next.data} block={block} />
}
