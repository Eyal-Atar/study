import { useT } from '../i18n/LocaleProvider'
import { useReadOnly } from '../offline/useReadOnly'
import { SecondaryButton, TextButton, useSurface } from '../wn'
import { BG, cx, SURFACES, TEXT } from '../wn/surfaces'
import { actionErrorKey, useDefer, useNext } from './api'
import { calendarPath } from './paths'
import { Screen } from './Screen'
import { StatusLine } from './StatusLine'
import { TaskCard } from './TaskCard'
import { TopBar } from './TopBar'
import type { Next, NextBlock } from './types'

// Past this many blocks in a day the row of dots no longer fits between the two links, so the count
// is written in words instead.
const MAX_DOTS = 8

// Where today stands: a dot for every block of the day, the current one drawn long. The order is the
// order of the day in both languages (dir="ltr"), as on the canvas.
function DayDots({ today }: { today: Next['today'] }) {
  const t = useT()
  const { muted } = SURFACES[useSurface()]
  const current = today.done
  // A day whose count is behind the block on screen still shows that block as one of its dots.
  const total = Math.max(today.total, current + 1)
  const label = t.next.count(current + 1, total)
  if (total > MAX_DOTS) return <p className={cx('text-wn-small', TEXT[muted])}>{label}</p>
  return (
    <div dir="ltr" role="img" aria-label={label} className="flex items-center gap-1.5">
      {Array.from({ length: total }, (_, index) => (
        // The dots of a day are told apart by place alone.
        <div key={index} className={cx('h-1.5 rounded-full', index === current ? cx('w-5.5', BG.ink) : cx('w-1.5', BG.faint))} />
      ))}
    </div>
  )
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
        <DayDots today={next.today} />
        <TextButton to={calendarPath()} isDisabled={busy}>
          {t.common.calendar}
        </TextButton>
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
          <div role="alert" className="flex flex-col gap-5 px-1 pt-5">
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
        <h1 className="sr-only">{t.common.loading}</h1>
      </Screen>
    )
  }

  const { state, block } = next.data
  if ((state === 'task' || state === 'simulation') && block !== null) return <TaskScreen next={next.data} block={block} />
  // missed and day_done are drawn by W04 Task 8; until then the frame alone.
  return (
    <Screen>
      <TopBar />
    </Screen>
  )
}
