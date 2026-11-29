import { useEffect, useMemo, useRef, useState } from 'react'
import { Archie } from '../archie/Archie'
import { blockMinutes, durationText, formatTime } from '../board/time'
import type { Block } from '../board/types'
import { BadgeStone } from '../garden/BadgeStone'
import { GardenScene } from '../garden/GardenScene'
import '../garden/garden.css'
import { badgeTier, gardenModel, stageFor, summaryOf, type GardenExam } from '../garden/model'
import { en } from '../i18n/en'
import { formatNumber } from '../progress/format'
import { levelPercent } from '../progress/levelPercent'
import { LevelRing } from '../progress/LevelRing'
import type { Progress } from '../progress/types'
import { Button } from '../ui/Button'
import { Chip } from '../ui/Chip'
import { Dialog } from '../ui/Dialog'
import { StreakLeafIcon, XpSparkIcon } from '../ui/icons'
import { prefersReducedMotion } from '../ui/reducedMotion'
import type { Celebration } from './rules'
import { badgeName, knownBadgeName } from '../progress/badgeNames'

/*
  The celebration sheet of the calendar (S33, Task 9; plan decisions 3, 11, 16): one sheet for the
  moment a Done earned, the biggest moment leading (a new stage, a level, a badge, the day), and a
  line for each thing that happened with it. Archi eureka hops once on the sheet's edge. It closes
  with one tap (Close, the X, Escape or the scrim), never by itself, and asks the server nothing.

  The motion plays once, and only for whoever did not ask for less (read once, at the entrance):
  the level ring fills from 0 (Element.animate, --duration-celebrate), the garden "after" enters
  (garden-enter) and the stone settles (garden-settle). With less motion the end state shows at once.
*/

const t = en.garden.celebrate

// --duration-celebrate (index.css) and --ease-standard, for the ring's Element.animate.
const CELEBRATE_MS = 600
const EASE_STANDARD = 'cubic-bezier(0.2, 0, 0, 1)'
const RING_SIZE = 96
const RING_STROKE = 8
const STONE_SIZE = 96

export interface CelebrationSheetProps {
  celebration: Celebration
  // GET /progress, when the calendar has it: the chips, the ring, the gardens and the stone.
  progress: Progress | undefined
  todayBlocks: Block[]
  // The first block planned tomorrow, from the calendar's seven days ahead.
  tomorrowFirst: Block | null
  // The live exams with their percent, from the calendar's cache (no query here).
  gardenExams: GardenExam[]
  tz: string
  onClose: () => void
}

export function CelebrationSheet({ celebration, progress, todayBlocks, tomorrowFirst, gardenExams, tz, onClose }: CelebrationSheetProps) {
  const [motion] = useState(() => !prefersReducedMotion())
  const { lead } = celebration
  // A badge the web does not know yet (a newer API) has no name to say: it is left out of the lines,
  // and only a sheet led by it alone falls back to the generic name.
  const known = celebration.badges.filter((key) => knownBadgeName(key) !== null)
  const leadBadge = lead === 'badge' ? (known[0] ?? celebration.badges[0] ?? null) : null

  let title: string
  if (lead === 'stage' && celebration.stageAfter !== null) title = t.stageTitle(en.garden.scene.stage[celebration.stageAfter])
  else if ((lead === 'level' || lead === 'stage') && celebration.level !== null) title = t.levelTitle(celebration.level)
  else if (lead === 'badge') title = t.badgeTitle(leadBadge === null ? en.progress.badges.unknown.name : badgeName(leadBadge))
  else title = t.dayTitle

  const others = known.filter((key) => key !== leadBadge).map((key) => knownBadgeName(key) ?? '')
  const also = [
    // Unreachable today: rules.ts lets a level always lead, or stageBody states it. Kept for the key.
    celebration.level !== null && lead !== 'level' && lead !== 'stage' ? t.alsoLevel(celebration.level) : null,
    others.length > 0 ? t.alsoBadges(others) : null,
    celebration.day !== null && lead !== 'day' ? t.alsoDay : null,
  ].filter((line): line is string => line !== null)

  return (
    <Dialog
      title={<span className="font-display text-[2.5rem] leading-none font-bold">{title}</span>}
      isOpen
      titleAlign="center"
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      figure={
        <div className="w-[150px]">
          <Archie mood="eureka" entrance="hop" decorative />
        </div>
      }
      footer={
        <Button variant="primary" className="flex-1" onPress={onClose}>
          {t.close}
        </Button>
      }
    >
      {lead === 'day' ? (
        <DayPart day={celebration.day} progress={progress} todayBlocks={todayBlocks} tomorrowFirst={tomorrowFirst} tz={tz} />
      ) : null}
      {lead === 'level' && celebration.level !== null ? (
        <LevelPart level={celebration.level} progress={progress} motion={motion} />
      ) : null}
      {/* Without GET /progress there is no garden to show: the level's words, not "before and after". */}
      {lead === 'stage' && celebration.level !== null && progress === undefined ? (
        <LevelPart level={celebration.level} progress={progress} motion={motion} />
      ) : null}
      {lead === 'stage' && celebration.level !== null && progress !== undefined ? (
        <>
          <Gardens celebration={celebration} level={celebration.level} progress={progress} exams={gardenExams} tz={tz} motion={motion} />
          <p className="text-body">{t.stageBody(celebration.level)}</p>
        </>
      ) : null}
      {lead === 'badge' ? <BadgePart badge={leadBadge} progress={progress} motion={motion} /> : null}
      {also.map((line) => (
        <p key={line} className="text-body">
          {line}
        </p>
      ))}
    </Dialog>
  )
}

function DayPart({
  day,
  progress,
  todayBlocks,
  tomorrowFirst,
  tz,
}: {
  day: string | null
  progress: Progress | undefined
  todayBlocks: Block[]
  tomorrowFirst: Block | null
  tz: string
}) {
  const done = todayBlocks.filter((b) => b.study_date === day && b.status === 'done')
  const minutes = done.reduce((sum, b) => sum + blockMinutes(b), 0)
  const xp = progress?.days.find((d) => d.date === day)?.xp ?? 0
  const streak = progress?.streak.current ?? 0
  return (
    <>
      <p className="text-body">{t.dayBody(done.length, durationText(minutes))}</p>
      {tomorrowFirst === null ? null : <p className="text-body">{t.tomorrow(formatTime(tomorrowFirst.starts_at, tz))}</p>}
      {xp > 0 || streak > 0 ? (
        <div className="flex flex-wrap gap-2">
          {xp > 0 ? (
            <Chip tone="gold" icon={XpSparkIcon}>
              {t.xpToday(formatNumber(xp))}
            </Chip>
          ) : null}
          {streak > 0 ? (
            <Chip tone="leaf" icon={StreakLeafIcon}>
              {t.streak(streak)}
            </Chip>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

function LevelPart({ level, progress, motion }: { level: number; progress: Progress | undefined; motion: boolean }) {
  const ring = useRef<HTMLDivElement>(null)
  const percent = progress === undefined ? 0 : levelPercent(progress)
  // The arc fills from 0 once, as the sheet arrives; its own attribute is the end state.
  const played = useRef(false)
  useEffect(() => {
    if (!motion || played.current) return
    const arc = ring.current?.querySelector<SVGElement>('[data-part="arc"]')
    if (arc === null || arc === undefined || typeof arc.animate !== 'function') return
    played.current = true
    const animation = arc.animate([{ strokeDasharray: '0 100' }, { strokeDasharray: `${percent.toFixed(1)} 100` }], {
      duration: CELEBRATE_MS,
      easing: EASE_STANDARD,
    })
    return () => {
      animation.cancel()
    }
  }, [motion, percent])
  return (
    <>
      <div ref={ring} className="flex justify-center">
        <LevelRing size={RING_SIZE} stroke={RING_STROKE} percent={percent} level={level} />
      </div>
      <p className="text-body">{t.levelBody(level)}</p>
    </>
  )
}

// "Before" and "after", side by side (one above the other under sm): today's garden at the level
// before the rise, with no new leaves, and at the new level.
function Gardens({
  celebration,
  level,
  progress,
  exams,
  tz,
  motion,
}: {
  celebration: Celebration
  level: number
  progress: Progress
  exams: GardenExam[]
  tz: string
  motion: boolean
}) {
  // Before this Done: the lower level, no new leaves, and none of the stones of the badges this
  // same Done earned (they are in "after" only).
  const before = useMemo(() => {
    const lower = Math.max(1, beforeLevel(celebration, level))
    const model = gardenModel({ progress: { ...progress, level: lower }, exams, timeZone: tz })
    const stones = model.stones.filter((stone) => !celebration.badges.includes(stone.key))
    return { ...model, leaves: 0, stones }
  }, [celebration, level, progress, exams, tz])
  const after = useMemo(() => gardenModel({ progress: { ...progress, level }, exams, timeZone: tz }), [level, progress, exams, tz])
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1">
        <p className="text-small text-ink-muted">{t.before}</p>
        <GardenScene model={before} label={summaryOf(before)} />
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-small text-ink-muted">{t.after}</p>
        <GardenScene model={after} label={summaryOf(after)} className={motion ? 'garden-enter' : undefined} />
      </div>
    </div>
  )
}

// The level "before": the highest level under the new one that is still in the stage before the rise
// (rules.ts worked that stage out; two rises at once, 5 to 7, still show a sprout before).
function beforeLevel(celebration: Celebration, level: number): number {
  let before = level - 1
  while (before > 1 && celebration.stageBefore !== null && stageFor(before) !== celebration.stageBefore) before -= 1
  return before
}

function BadgePart({ badge, progress, motion }: { badge: string | null; progress: Progress | undefined; motion: boolean }) {
  const tier = badge !== null && progress?.badges.some((b) => b.key === badge) ? badgeTier(progress.badges, badge) : null
  return (
    <>
      {tier === null ? null : (
        <div className="flex justify-center">
          <BadgeStone {...tier} earned size={STONE_SIZE} className={motion ? 'garden-settle' : undefined} />
        </div>
      )}
      <p className="text-body">{t.badgeBody}</p>
    </>
  )
}
