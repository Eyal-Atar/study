import { en } from '../i18n/en'
import { Row } from './BannerRow'
import type { CalendarBuild } from './buildingState'
import { shortDate } from './days'

// My row above the calendar while the first plan is being built (S59), the first of the banner's rows.
// While I write it only says what is happening; once the final calendar is on screen it says the plan is
// ready, how many blocks of the draft changed (only when some did), and its button opens the summary in
// a sheet (CalendarPage owns the sheet).
//
// The sentence is the one live region of the build: the row stays mounted from the draft to the final
// plan, so a screen reader hears the sentence when it changes, and never hears each block.
export function BuildingRow({ build, onOpenSummary }: { build: CalendarBuild; onOpenSummary: () => void }) {
  const said = <span aria-live="polite">{text(build)}</span>
  if (build.phase === 'writing') {
    // The poll has been failing for a while: the sentence says so, and the button asks again.
    if (build.stalled) {
      return (
        <Row name="building" mood="wisdom" expanded={false} panel={null} label={en.calendar.building.retry} onToggle={build.retry}>
          {said}
        </Row>
      )
    }
    return (
      <Row name="building" mood="wisdom" expanded={false} panel={null}>
        {said}
      </Row>
    )
  }
  return (
    <Row name="building" mood="eureka" opensDialog label={en.calendar.building.seeSummary} onToggle={onOpenSummary}>
      {said}
    </Row>
  )
}

function text(build: CalendarBuild): string {
  if (build.phase === 'writing' && build.stalled) return en.calendar.building.stalled
  if (build.phase === 'writing') return en.calendar.building.writing((build.days ?? []).slice(0, 2).map(shortDate))
  const preview = build.result.plan.preview
  const changed = preview === undefined ? 0 : preview.blocks - preview.kept
  return changed > 0 ? `${en.calendar.building.ready} ${en.calendar.building.changed(changed)}` : en.calendar.building.ready
}
