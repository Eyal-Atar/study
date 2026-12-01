import { en } from '../i18n/en'
import { CircleAlert, XpSparkIcon, type IconType } from '../ui/icons'
import { Note } from '../ui/Note'
import { ICON_STROKE } from '../ui/styles'
import type { FeasibilityEstimate } from './feasibility'

export type { FeasibilityEstimate } from './feasibility'

// roomy is good news in a neutral note. tight and none need attention and are not a failure, so
// they are a warning, never a danger. The icon's colour is one of the checked pairs of its fill.
const LOOKS: Record<FeasibilityEstimate['level'], { tone: 'neutral' | 'warning'; icon: IconType; color: string }> = {
  roomy: { tone: 'neutral', icon: XpSparkIcon, color: 'text-brand-strong' },
  tight: { tone: 'warning', icon: CircleAlert, color: 'text-warning' },
  none: { tone: 'warning', icon: CircleAlert, color: 'text-warning' },
}

function sentence(estimate: FeasibilityEstimate): string {
  const t = en.onboardingFlow.feasibility
  const examName = estimate.tightExamName ?? estimate.firstExamName
  switch (estimate.level) {
    case 'roomy':
      return t.roomy(estimate.firstExamMinutes, estimate.firstExamName)
    case 'tight':
      return t.tight(estimate.tightExamMinutes ?? estimate.firstExamMinutes, examName, estimate.tightExamCount ?? 1)
    case 'none':
      return t.none(examName)
  }
}

// Archi's live answer while the student fills in exams and hours (audit, guideline 9). The live
// region is on the page from the start and stays the same element, empty without an estimate: a
// screen reader announces a sentence that changes inside it, and would miss a region that
// arrives together with its text.
// busyFailed: GET /commitments failed, so the estimate counts no busy time; one more line says so.
export function FeasibilityNote({ estimate, busyFailed = false }: { estimate: FeasibilityEstimate | null; busyFailed?: boolean }) {
  return (
    <div role="status" aria-live="polite">
      {estimate === null ? null : <Feedback estimate={estimate} busyFailed={busyFailed} />}
    </div>
  )
}

function Feedback({ estimate, busyFailed }: { estimate: FeasibilityEstimate; busyFailed: boolean }) {
  const { tone, icon: Icon, color } = LOOKS[estimate.level]
  return (
    <Note tone={tone}>
      <span className="flex items-start gap-2">
        <Icon aria-hidden="true" size={16} strokeWidth={ICON_STROKE} className={`mt-0.5 shrink-0 ${color}`} />
        <span className="min-w-0">
          {sentence(estimate)}
          {busyFailed ? <span className="mt-1 block">{en.onboardingFlow.feasibility.noBusy}</span> : null}
        </span>
      </span>
    </Note>
  )
}
