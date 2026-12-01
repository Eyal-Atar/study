import { cx } from '../ui/styles'

// The ring of the level, drawn as the one in the header chip (ProgressChip): a surface centre, a
// gold-track band and a gold arc whose length is the percentage (pathLength 100), turned a quarter
// back so it starts at the top, with the level in the middle. No link, and decoration only: the
// card around it says the same in words.
//
// `entrance` (S60, the progress board only): the arc fills from nothing when it first shows. It is a
// transition from @starting-style, not keyframes (those may touch opacity and transform only), so
// the dash stays an attribute: an inline style would win over @starting-style and cancel it. A
// browser without @starting-style shows the ring full at once. The caller passes it only while the
// board is entering: after that the arc has no transition, so a change of the percentage (a
// refresh, a level-up from 95% to 2%) is shown at once and never sweeps across the ring.
const FILL =
  'motion-safe:transition-[stroke-dasharray] motion-safe:duration-(--duration-celebrate) motion-safe:starting:[stroke-dasharray:0_100]'

export function LevelRing({
  size,
  stroke,
  percent,
  level,
  entrance = false,
}: {
  size: number
  stroke: number
  percent: number
  level: number
  entrance?: boolean
}) {
  const centre = size / 2
  const radius = (size - stroke) / 2
  return (
    <span aria-hidden="true" className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${String(size)} ${String(size)}`} className="absolute inset-0 -rotate-90">
        <circle data-part="centre" cx={centre} cy={centre} r={radius} className="fill-surface" />
        <circle data-part="track" cx={centre} cy={centre} r={radius} fill="none" strokeWidth={stroke} className="stroke-gold-track" />
        {/* No arc at 0%: the band would still show its end. */}
        {percent > 0 ? (
          <circle
            data-part="arc"
            cx={centre}
            cy={centre}
            r={radius}
            fill="none"
            strokeWidth={stroke}
            pathLength={100}
            strokeDasharray={`${percent.toFixed(1)} 100`}
            className={cx('stroke-gold', entrance && FILL)}
          />
        ) : null}
      </svg>
      <span data-part="value" className="relative text-small leading-none font-bold tabular-nums">
        {level}
      </span>
    </span>
  )
}
