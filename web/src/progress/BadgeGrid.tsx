import { useId, useState, type CSSProperties } from 'react'
import { useProfileTimezone } from '../board/time'
import { BadgeStone } from '../garden/BadgeStone'
import { badgeTier } from '../garden/model'
import { en } from '../i18n/en'
import { CollapsibleSection } from '../ui/CollapsibleSection'
import { ProgressBar } from '../ui/ProgressBar'
import { SectionHeading } from '../ui/SectionHeading'
import { cx } from '../ui/styles'
import { formatEarnedShort, formatNumber } from './format'
import type { Badge, Progress } from './types'
import { badgeName } from './badgeNames'
import { currentFor, GROUPS, nextBadges } from './nextBadges'

const t = en.progress.badges

const STONE_SIZE = 44
// From the eighth earned stone on, the turn stays the seventh, so the last one ends within ENTRANCE_MS.
const LAST_SETTLE_TURN = 6

// One badge as a tile: its stone, its name and one line under it. Earned: the stone in gold and
// "earned on" with the day. Not earned: a dashed border, an open stone, how far along it is, and
// the words for a screen reader. The two differ in shape and in words, so colour carries nothing
// alone. The description is not shown: the name already says it.
// `settle` (the Earned list only, S60): the turn of the stone in the entrance of the board; the
// stone is wrapped so that it settles into place then (progress.css). The full grid passes none.
function BadgeTile({
  badge,
  current,
  timeZone,
  progress,
  settle,
}: {
  badge: Badge
  current: number
  timeZone: string
  progress: Progress
  settle?: number
}) {
  // The badge comes from progress.badges, so badgeTier always finds it, a newer server's key too.
  const { tier, tiers } = badgeTier(progress.badges, badge.key)
  const line = badge.earned
    ? badge.earned_at === null
      ? t.earned
      : t.earnedOn(formatEarnedShort(badge.earned_at, timeZone))
    : t.towards(formatNumber(Math.min(current, badge.threshold)), formatNumber(badge.threshold))
  const stone = <BadgeStone group={badge.group} tier={tier} tiers={tiers} earned={badge.earned} size={STONE_SIZE} />
  return (
    <li
      className={cx(
        'flex flex-col items-center gap-1 rounded-card border bg-surface p-2',
        badge.earned ? 'border-line' : 'border-dashed border-line',
      )}
    >
      {settle === undefined ? (
        stone
      ) : (
        <span className="progress-stone-settle flex" style={{ '--i': settle } as CSSProperties}>
          {stone}
        </span>
      )}
      <span className="text-center text-small font-medium">{badgeName(badge.key)}</span>
      {badge.earned ? null : <span className="sr-only">{t.notEarned}</span>}
      <span className="text-center text-caption text-ink-muted tabular-nums">{line}</span>
    </li>
  )
}

// What the user has earned, the next badge of each group with a bar, and the full grid behind a
// closed section (every badge, in stones per group, in the order the server gives).
export function BadgeGrid({ progress }: { progress: Progress }) {
  const titleId = useId()
  const timeZone = useProfileTimezone()
  const [open, setOpen] = useState(false)
  const earnedBadges = progress.badges.filter((b) => b.earned)
  const next = nextBadges(progress)

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <SectionHeading id={titleId}>{t.title}</SectionHeading>
        <p className="text-small text-ink-muted tabular-nums">{t.summary(earnedBadges.length, progress.badges.length)}</p>
      </div>
      {earnedBadges.length === 0 ? (
        <p className="text-body">{t.none}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <SectionHeading level={3}>{t.earnedTitle}</SectionHeading>
          <ul aria-label={t.earnedTitle} className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-4">
            {earnedBadges.map((badge, index) => (
              <BadgeTile
                key={badge.key}
                badge={badge}
                current={currentFor(badge.group, progress)}
                timeZone={timeZone}
                progress={progress}
                settle={Math.min(index, LAST_SETTLE_TURN)}
              />
            ))}
          </ul>
        </div>
      )}
      {next.length === 0 ? null : (
        <div className="flex flex-col gap-2">
          <SectionHeading level={3}>{t.nextTitle}</SectionHeading>
          <ul aria-label={t.nextTitle} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {next.map(({ badge, current }) => {
              const name = badgeName(badge.key)
              const { tier, tiers } = badgeTier(progress.badges, badge.key)
              return (
                <li key={badge.key} data-next={badge.key} className="flex items-center gap-3 rounded-card border border-dashed border-line bg-surface p-2">
                  <BadgeStone group={badge.group} tier={tier} tiers={tiers} earned={false} size={STONE_SIZE} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-small font-medium">{name}</span>
                    <ProgressBar
                      quantity
                      aria-label={t.progressTo(name)}
                      value={current}
                      max={badge.threshold}
                      valueText={t.towards(formatNumber(current), formatNumber(badge.threshold))}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <CollapsibleSection level={3} title={t.seeAll(progress.badges.length)} isExpanded={open} onExpandedChange={setOpen}>
        <div className="flex flex-col gap-4">
          {GROUPS.map((group) => {
            const badges = progress.badges.filter((b) => b.group === group)
            if (badges.length === 0) return null
            const current = currentFor(group, progress)
            return (
              <div key={group} className="flex flex-col gap-2">
                <h4 className="text-small font-medium text-ink-muted">{t.groups[group]}</h4>
                <ul aria-label={t.groups[group]} className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-4">
                  {badges.map((badge) => (
                    <BadgeTile key={badge.key} badge={badge} current={current} timeZone={timeZone} progress={progress} />
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </CollapsibleSection>
    </section>
  )
}
