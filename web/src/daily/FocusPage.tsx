import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { ApiError } from '../api/client'
import { useBoardUserId, useToday } from '../board/api'
import type { Block } from '../board/types'
import { useT } from '../i18n/LocaleProvider'
import { useReadOnly } from '../offline/useReadOnly'
import { WnCheckIcon } from '../ui/icons/wn'
import { UserText } from '../ui/UserText'
import { Label, MutedText, PrimaryButton, TextButton, TimerText } from '../wn'
import { advanceNext, afterDone, type AfterDone } from './afterDone'
import { nextKey, useComplete, useNext } from './api'
import { DoneView } from './DoneView'
import { clockText } from './focusSession'
import { NEXT_PATH } from './paths'
import { addPending } from './pendingDone'
import { Screen } from './Screen'
import { StatusLine } from './StatusLine'
import type { Next, NextBlock } from './types'
import { useFocusTimer } from './useFocusTimer'
import { useWakeLock } from './useWakeLock'

const MINUTE = 60_000

// What the done view shows: worked out at the press on Done, from the answer GET /next had then.
interface Finished {
  after: AfterDone
  today: string
}

// What the screen needs of a block, whichever answer it was found in.
type FocusBlock = Pick<NextBlock, 'id' | 'minutes' | 'task_title' | 'task_kind' | 'exam_name'>

// A block of GET /today has no length of its own: it is the time between its two ends.
function minutesOf(block: Block): number {
  return Math.max(1, Math.round((Date.parse(block.ends_at) - Date.parse(block.starts_at)) / MINUTE))
}

function leave() {
  return <Navigate to={NEXT_PATH} replace />
}

function Loading() {
  const t = useT()
  return (
    <Screen tone="ink">
      <h1 className="sr-only" data-route-focus="loading">
        {t.common.loading}
      </h1>
    </Screen>
  )
}

// The clock of one block, and the three ways out of it: Done, Pause and Stop.
// Done with a network waits for the server, and a failure that is the server's keeps the screen and
// says so. Done without a network (or with one that drops under the request) is kept on the device
// (pendingDone) and sent later by the sender above the frames; the screen leaves as after any Done.
// Either way the cached answer of GET /next moves on past this block before leaving, so the main
// screen shows what comes after it with no wait. What the done view shows is taken from that answer
// as it was at the press, before it moved on (and before any refresh that the Done itself sets off):
// null when GET /next gave no answer at all, and then there is nothing to draw a done view from.
function Clock({ block, onFinished }: { block: FocusBlock; onFinished: (finished: Finished | null) => void }) {
  const t = useT()
  const navigate = useNavigate()
  const client = useQueryClient()
  const userId = useBoardUserId()
  const readOnly = useReadOnly()
  const complete = useComplete()
  const timer = useFocusTimer(block)
  // The screen is kept on while the clock runs: not in a pause, and not once it reached 00:00.
  useWakeLock(!timer.paused && timer.remainingMs > 0)

  const busy = complete.isPending
  // Rounded up, as the digits are: the last minute is "1 minute left", and at the end "Time is up.".
  const minutesLeft = Math.ceil(timer.remainingMs / MINUTE)

  const finish = (finished: Finished | null) => {
    timer.stop()
    client.setQueryData<Next>(nextKey(userId), (next) => (next === undefined ? next : advanceNext(next, block.id)))
    onFinished(finished)
  }

  const done = () => {
    const at = Date.now()
    const focusedMinutes = timer.focusedMinutes()
    const before = client.getQueryData<Next>(nextKey(userId))
    const finished = before === undefined ? null : { after: afterDone(before, block.id), today: before.date }
    const keep = () => {
      if (userId !== null) addPending(userId, block.id, at, focusedMinutes)
      finish(finished)
    }
    if (readOnly) {
      keep()
      return
    }
    complete.mutate(
      { blockId: block.id, focusedMinutes, completedAt: new Date(at).toISOString() },
      {
        onSuccess: () => {
          finish(finished)
        },
        onError: (error) => {
          if (error instanceof ApiError && (error.code === 'network' || error.code === 'timeout')) keep()
        },
      },
    )
  }

  return (
    <Screen tone="ink">
      {/* The three parts of the canvas, held apart over the whole height: the top row, the clock, the buttons. */}
      <div className="flex flex-1 flex-col justify-between gap-5">
        <div className="flex items-center justify-between px-1">
          <MutedText>
            <Label>{t.focus.now}</Label>
          </MutedText>
          <TextButton
            isDisabled={busy}
            onPress={() => {
              timer.stop()
              void navigate(NEXT_PATH, { replace: true })
            }}
          >
            {t.focus.stop}
          </TextButton>
        </div>

        <div className="flex flex-col items-center gap-5 px-1 text-center">
          <TimerText>{clockText(timer.remainingMs)}</TimerText>
          {/* The digits are hidden from a screen reader; this says the same once a minute, and at 00:00 that the time is up. */}
          <span role="timer" className="sr-only">
            {minutesLeft > 0 ? t.focus.left(minutesLeft) : t.focus.timeUp}
          </span>
          <h1 className="font-wn-display text-wn-heading font-semibold wrap-anywhere">
            <UserText>{block.task_title}</UserText>
          </h1>
          <p className="text-wn-lead-sm wrap-anywhere">
            <MutedText>
              {t.next.kind[block.task_kind]}
              {' · '}
              <UserText>{block.exam_name}</UserText>
            </MutedText>
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <PrimaryButton iconStart={WnCheckIcon} isDisabled={busy} onPress={done}>
            {t.focus.done}
          </PrimaryButton>
          <TextButton size="tall" isDisabled={busy} onPress={timer.toggle}>
            {timer.paused ? t.focus.resume : t.focus.pause}
          </TextButton>
          {complete.isError && !busy ? (
            <div className="text-center">
              <StatusLine>{t.common.actionError}</StatusLine>
            </div>
          ) : null}
        </div>
      </div>
    </Screen>
  )
}

// The rare way in: a block that GET /next does not hold (it shows the next block and the one after
// it) is looked for in today. Asked only then, so the usual way in costs no second request.
function FromToday({ blockId, onFound }: { blockId: string; onFound: (block: FocusBlock) => void }) {
  const today = useToday()
  const found = today.data?.blocks.find((b) => b.id === blockId)
  // Planned alone: a block of today that was missed or skipped has already been replaced, and a clock
  // on it would mark a dead block done while its replacement stays planned.
  const block = found?.status === 'planned' ? found : undefined
  useEffect(() => {
    if (block !== undefined) onFound({ ...block, minutes: minutesOf(block) })
  }, [block, onFound])
  // Not there, no longer planned, or nothing could be loaded: the main screen is where to go on from.
  if (block === undefined && !today.isPending) return leave()
  return <Loading />
}

// One visit to the focus screen of one block. The block is looked for in GET /next (the next block,
// then the one after it) and then in today; once found it is held, so the minute-by-minute refresh
// of GET /next, and its move past the block on Done, cannot take the screen away in the middle.
// After Done the same visit draws the done view (W04 Task 11) in place of the clock, from what was
// worked out at the press: it is held here, so no later answer of GET /next changes it. It is a state
// and not an address: a refresh finds a block that is done and goes to the main screen.
function Focus({ blockId }: { blockId: string }) {
  const next = useNext()
  const [held, setHeld] = useState<FocusBlock | null>(null)
  const [finished, setFinished] = useState<Finished | 'leave' | null>(null)

  if (finished === 'leave') return leave()
  if (finished !== null && held !== null) return <DoneView title={held.task_title} after={finished.after} today={finished.today} />
  if (held !== null) {
    return (
      <Clock
        block={held}
        onFinished={(result) => {
          setFinished(result ?? 'leave')
        }}
      />
    )
  }
  const inNext = [next.data?.block, next.data?.then].find((b) => b?.id === blockId)
  if (inNext != null) {
    if (inNext.status === 'done') return leave()
    // Found while rendering: held from this render on (React renders again at once, before any paint).
    setHeld(inNext)
    return <Loading />
  }
  if (next.isPending) return <Loading />
  return <FromToday blockId={blockId} onFound={setHeld} />
}

// The focus screen (W04 Task 10): Focus.dc.html in its task mode. The clock reads its block once, so
// each block gets a visit of its own (the key): going from one block's address to another's starts
// that block's clock.
export function FocusPage() {
  const { blockId = '' } = useParams()
  return <Focus key={blockId} blockId={blockId} />
}
