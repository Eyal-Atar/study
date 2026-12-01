import { useMemo } from 'react'
import { errorMessage } from '../api/client'
import { usePlan } from '../board/api'
import { useProfileTimezone } from '../board/time'
import { en } from '../i18n/en'
import { PageHeader } from '../ui/PageHeader'
import { ErrorState, LoadingState } from '../ui/states'
import { useProgress } from './api'
import { ArchiveList } from './ArchiveList'
import { BadgeGrid } from './BadgeGrid'
import { DayStrip } from './DayStrip'
import { GardenCard } from './GardenCard'
import { LevelCard } from './LevelCard'
import { StreakCard } from './StreakCard'
import type { Progress } from './types'
import { useEntrance } from './useEntrance'
import './progress.css'

// The progress board (S19): level, XP, streak and badges, in a quiet tone (spec 7.9): no confetti,
// no red. The garden leads (S33): it adds the exams and their tasks to GET /progress, and its one
// motion plays once when the screen opens. The rest comes from GET /progress; the board only shows it.
// The two cards share one row at every width (S58, P1); inside a half-width card the ring or leaf sits above its words on a phone.
// The eye goes down the page in the order of weight: the garden, the level and the streak, the 14 days, the badges.

// The board itself, once there is data. A component of its own so that the entrance (S60) starts
// when the data shows, not when the loading screen does: data-entering is on for ENTRANCE_MS from
// its mount, and progress.css hangs every entrance motion on it.
function ProgressBoard({ progress, planned, timeZone }: { progress: Progress; planned: ReadonlySet<string> | null; timeZone: string }) {
  const entering = useEntrance()
  return (
    <div className="progress-board space-y-section" {...(entering ? { 'data-entering': '' } : {})}>
      <GardenCard progress={progress} />
      <div className="grid grid-cols-2 gap-3">
        <LevelCard progress={progress} entering={entering} />
        <StreakCard progress={progress} />
      </div>
      <DayStrip days={progress.days} planned={planned} today={progress.streak.today} />
      <BadgeGrid progress={progress} />
      <ArchiveList archive={progress.archive} timeZone={timeZone} />
    </div>
  )
}

export function ProgressPage() {
  const progress = useProgress()
  const timeZone = useProfileTimezone()
  // The one extra request of this screen (S56): which of the 14 days have a block in the plan, for
  // the tea cups of the day strip. Asked only once the days are known; until it answers (or if it
  // fails) the strip shows empty leaves, as before. Not saved on the device (S56 final round): the
  // saved calendar keeps a few plan ranges, and these 14 days would push one of its weeks out.
  const days = progress.data?.days
  const plan = usePlan(days?.[0]?.date, days?.[days.length - 1]?.date, { enabled: days !== undefined, saved: false })
  const planned = useMemo(
    () => (plan.data === undefined ? null : new Set(plan.data.blocks.map((b) => b.study_date))),
    [plan.data],
  )

  return (
    <div className="space-y-section">
      {/* Outside the loading condition: the h1 takes the focus after a navigation. */}
      <PageHeader title={en.progress.title} />
      {progress.isPending ? (
        <>
          {/* The garden's place, at its height (the scene is 360 x 160, at most 16rem high). Hidden,
              like the rows below: one "loading" is announced, by the card after it. */}
          <div aria-hidden="true" className="[&_[data-skeleton-card]]:aspect-[9/4] [&_[data-skeleton-card]]:max-h-64">
            <LoadingState shape="card" />
          </div>
          <LoadingState shape="card" />
          {/* The rows only draw the shape of the badges: one "loading" is announced, not two. */}
          <div aria-hidden="true">
            <LoadingState shape="list" rows={4} />
          </div>
        </>
      ) : progress.isError ? (
        <ErrorState
          message={errorMessage(progress.error)}
          onRetry={() => {
            void progress.refetch()
          }}
        />
      ) : (
        <ProgressBoard progress={progress.data} planned={planned} timeZone={timeZone} />
      )}
    </div>
  )
}
