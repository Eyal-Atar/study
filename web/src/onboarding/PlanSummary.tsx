import { codeText, shortfallText } from '../i18n/codes'
import { en } from '../i18n/en'
import { Card } from '../ui/Card'
import { Chip } from '../ui/Chip'
import { Disclosure } from '../ui/Disclosure'
import { examColor } from '../ui/examColor'
import { CircleAlert, SproutIcon, XpSparkIcon } from '../ui/icons'
import { List, ListRow } from '../ui/List'
import { Note } from '../ui/Note'
import { cx, ICON_STROKE } from '../ui/styles'
import { UserText } from '../ui/UserText'
import { byExamDate } from './api'
import { givenXp } from './planResult'
import type { Exam, GenerateResult } from './types'

// What a done generate_plan job built, for the "Your plan is ready" screen of the onboarding and for the
// sheet the calendar opens when the plan was finished under the student's eyes (S59): the sentence, the
// exams with their warnings, what did not fit, and the chips.

// The gold chip is the XP the server really gave in this job; the green one is always there.
export function PlanChips({ result }: { result: GenerateResult }) {
  const xp = givenXp(result.first_plan_xp)
  return (
    <div className="flex flex-wrap gap-2">
      {xp > 0 ? (
        <Chip tone="gold" icon={XpSparkIcon} label={en.onboardingFlow.ready.xpChipLabel(xp)}>
          {en.onboardingFlow.ready.xpChip(xp)}
        </Chip>
      ) : null}
      <Chip tone="leaf" icon={SproutIcon}>
        {en.onboardingFlow.ready.seedChip}
      </Chip>
    </div>
  )
}

export function PlanSummary({ result, exams }: { result: GenerateResult; exams: Exam[] }) {
  const byId = new Map(exams.map((exam) => [exam.id, exam]))
  const examName = (id: string) => byId.get(id)?.name ?? en.building.unknownExam
  const anyFailed = result.exams.some((exam) => exam.status === 'failed')
  // By exam date, as steps 1 and 2 list them; an exam the list does not know goes last.
  const ordered = [...result.exams].sort((a, b) => {
    const left = byId.get(a.exam_id)
    const right = byId.get(b.exam_id)
    if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined)
    return byExamDate(left, right)
  })
  const { plan } = result
  return (
    <div className="flex flex-col gap-section">
      {/* A partial failure is not a silent success. */}
      {anyFailed ? (
        <Note tone="warning" role="alert">
          {en.building.someFailed}
        </Note>
      ) : null}

      <section className="border-t border-line pt-1">
        <List aria-label={en.building.examsTitle}>
          {ordered.map((exam) => (
            <ListRow
              key={exam.exam_id}
              leading={<span aria-hidden="true" className={cx('block size-2.5 rounded-[3px]', examColor(byId.get(exam.exam_id)?.color_index).solid)} />}
              title={<UserText truncate>{examName(exam.exam_id)}</UserText>}
              trailing={
                exam.status === 'analyzed' ? (
                  <span className="text-small text-ink-muted tabular-nums">{en.building.examTasks(exam.tasks)}</span>
                ) : undefined
              }
              subtitle={
                <>
                  {exam.status === 'skipped' ? <p>{en.building.examSkipped}</p> : null}
                  {exam.status === 'failed' ? (
                    // The icon and the words "Not analysed" carry the state; the colour only repeats it.
                    <p className="text-danger">
                      <CircleAlert aria-hidden="true" size={14} strokeWidth={ICON_STROKE} className="me-1 inline-block align-[-0.125em]" />
                      {en.building.examFailed} {codeText(exam.error ?? '')}
                    </p>
                  ) : null}
                  {exam.warnings.map((code) => (
                    <p key={code} className="mt-1">
                      {codeText(code)}
                    </p>
                  ))}
                  {/* Topics without material are worth knowing and not worth reading now. */}
                  {exam.gaps.length > 0 ? (
                    <Disclosure label={en.building.gapsTitle}>
                      <ul role="list" className="flex flex-col gap-1">
                        {exam.gaps.map((gap, index) => (
                          // Gaps have no id, and a topic may repeat with another note.
                          <li key={index}>
                            <UserText className="font-medium">{gap.topic}</UserText>
                            {gap.note === '' ? null : <UserText prose>{gap.note}</UserText>}
                          </li>
                        ))}
                      </ul>
                    </Disclosure>
                  ) : null}
                </>
              }
            />
          ))}
        </List>
      </section>

      {plan.unscheduled_count > 0 ? (
        <Card tone="warning" title={en.building.unscheduled(plan.unscheduled_count)}>
          {plan.shortfalls.length > 0 ? (
            <ul role="list" className="flex flex-col gap-1 text-small">
              {plan.shortfalls.map((s) => (
                <li key={s.exam_id}>{shortfallText(examName(s.exam_id), s.minutes, s.daily_minutes)}</li>
              ))}
            </ul>
          ) : null}
        </Card>
      ) : null}

      {plan.warnings.length > 0 ? (
        <ul role="list" className="flex max-w-prose flex-col gap-1 text-small text-ink-muted">
          {plan.warnings.map((code) => (
            <li key={code}>{codeText(code)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
