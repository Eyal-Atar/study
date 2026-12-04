import { Pencil } from '../ui/icons'
import { useState } from 'react'
import { Form } from 'react-aria-components'
import { errorMessage } from '../api/client'
import { en } from '../i18n/en'
import type { Exam } from '../onboarding/types'
import { useReplanOffer } from '../plan/replanOfferContext'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { ExamInitial } from '../ui/ExamMark'
import { IconButton } from '../ui/IconButton'
import { PageHeader } from '../ui/PageHeader'
import { ICON_STROKE } from '../ui/styles'
import { useToast } from '../ui/useToast'
import { useUpdateExam, type ExamPatchVars } from './api'
import { daysBetween, longDate } from './dates'
import { ExamFields } from './ExamFields'
import { draftOf, timeOf, validateDraft, type ExamDraft, type ExamFieldErrors } from './examForm'

const t = en.exam
const f = en.onboardingExams

function EditForm({ exam, today, onDone }: { exam: Exam; today: string; onDone: () => void }) {
  const updateExam = useUpdateExam()
  const toast = useToast()
  const { offer } = useReplanOffer()
  const [draft, setDraft] = useState<ExamDraft>(() => draftOf(exam))
  const [errors, setErrors] = useState<ExamFieldErrors>({})
  const [timeIncomplete, setTimeIncomplete] = useState(false)
  const [timeFocus, setTimeFocus] = useState(0)

  function submit() {
    // An unchanged date may already be "today" (an old exam): only a changed date is checked.
    const { errors: next, value } = validateDraft(draft, today, timeIncomplete)
    const dateUnchanged = draft.date?.toString().slice(0, 10) === exam.exam_date
    if (dateUnchanged) next.date = undefined
    setErrors(next)
    const name = draft.name.trim()
    // A half-typed time reads as '' in the draft: sending it would remove the saved time and offer a replan
    // nobody asked for. The save stops, and the field says what it needs.
    if (next.name === undefined && next.date === undefined && next.time !== undefined) setTimeFocus((count) => count + 1)
    if (next.name !== undefined || next.date !== undefined || next.time !== undefined) return
    const body: ExamPatchVars['body'] = {}
    if (name !== exam.name) body.name = name
    if (value !== null && value.exam_date !== exam.exam_date) body.exam_date = value.exam_date
    if (Number(draft.difficulty) !== exam.difficulty) body.difficulty = Number(draft.difficulty)
    // S48: a new or changed time as 'HH:MM', a removed one as null. The server answers plan_affected for it
    // as it does for the date, so the same replan offer follows.
    if (draft.time !== timeOf(exam)) body.start_time = draft.time === '' ? null : draft.time
    if (Object.keys(body).length === 0) {
      onDone()
      return
    }
    updateExam.mutate(
      { examId: exam.id, body },
      {
        onSuccess: (answer) => {
          onDone()
          if (answer.plan_affected) offer(t.header.replanReason)
          else toast.show({ text: t.header.saved, tone: 'success' })
        },
      },
    )
  }

  return (
    <Card title={t.header.editLabel} className="md:max-w-xl">
      <Form
        aria-label={t.header.editLabel}
        validationBehavior="aria"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className="flex flex-col gap-4"
      >
        <ExamFields
          draft={draft}
          errors={errors}
          today={today}
          onChange={setDraft}
          onErrors={setErrors}
          onTimeIncomplete={setTimeIncomplete}
          timeFocus={timeFocus}
        />
        {updateExam.isError ? (
          <p role="alert" className="text-small text-danger">
            {errorMessage(updateExam.error)}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1 sm:flex-none" isPending={updateExam.isPending}>
            {en.common.save}
          </Button>
          <Button variant="secondary" onPress={onDone}>
            {en.common.cancel}
          </Button>
        </div>
      </Form>
    </Card>
  )
}

// The exam's name, and under it one quiet line: date (with the start time, when the exam has one), days
// left, difficulty. "Edit" opens a small
// form under the title; the title itself stays, so the screen never loses its h1. canEdit is false
// for a closed exam (done, or waiting for Moed B): the server refuses to change its date or difficulty.
// In Moed B one more line says when Moed A was, and the grade.
export function ExamHeader({ exam, today, canEdit = true }: { exam: Exam; today: string; canEdit?: boolean }) {
  const [editing, setEditing] = useState(false)
  const difficulty = f.difficultyLevels[exam.difficulty - 1] ?? String(exam.difficulty)
  const time = timeOf(exam)
  const date = time === '' ? longDate(exam.exam_date) : t.header.dateAt(longDate(exam.exam_date), time)
  return (
    <div className="flex flex-col gap-4">
      {/* The row wraps (S29): the name asks for 10rem (basis-40) before it shares a line, so with large
          text it takes a line of its own, under the initial, and the pencil drops under it at the end
          side, instead of the name breaking inside its words in what the two leave. At the usual size
          the three fit one line on any phone, and the name grows into the rest as before. */}
      <div className="flex flex-wrap items-center gap-3">
        <ExamInitial name={exam.name} colorIndex={exam.color_index} size="lg" />
        <div className="min-w-0 flex-1 basis-40">
          <PageHeader
            title={exam.name}
            userTitle
            subtitle={
              <>
                {t.header.dateThen(date)}
                <span className="font-semibold text-ink">{t.inDays(daysBetween(today, exam.exam_date))}</span>
                {t.header.thenDifficulty(f.difficultyOf(difficulty))}
              </>
            }
          />
        </div>
        {editing || !canEdit ? null : (
          <IconButton
            variant="secondary"
            className="ms-auto"
            aria-label={t.header.editLabel}
            onPress={() => {
              setEditing(true)
            }}
          >
            <Pencil aria-hidden="true" size={18} strokeWidth={ICON_STROKE} />
          </IconButton>
        )}
      </div>
      {exam.sitting === 2 && typeof exam.first_exam_date === 'string' ? (
        <p className="text-small text-ink-muted">
          {en.closure.exam.moedALine(longDate(exam.first_exam_date), exam.first_grade ?? null)}
        </p>
      ) : null}
      {editing && canEdit ? (
        <EditForm
          exam={exam}
          today={today}
          onDone={() => {
            setEditing(false)
          }}
        />
      ) : null}
    </div>
  )
}
