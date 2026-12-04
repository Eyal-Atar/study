import { useEffect, useRef, useState } from 'react'
import { Form } from 'react-aria-components'
import { useNavigate } from 'react-router'
import { errorMessage } from '../api/client'
import { useMe } from '../api/me'
import { useCommitments } from '../availability/api'
import { longDate, todayIn } from '../exam/dates'
import { en } from '../i18n/en'
import { Button } from '../ui/Button'
import { DatePicker, type DateValue } from '../ui/DatePicker'
import { ExamInitial } from '../ui/ExamMark'
import { IconButton } from '../ui/IconButton'
import { Plus, Trash2 } from '../ui/icons'
import { List, ListRow } from '../ui/List'
import { RadioCards } from '../ui/RadioCards'
import { ErrorState, LoadingState } from '../ui/states'
import { ICON_STROKE } from '../ui/styles'
import { TextField } from '../ui/TextField'
import { TimeField } from '../ui/TimeField'
import { useToast } from '../ui/useToast'
import { UserText } from '../ui/UserText'
import { byExamDate, useCreateExam, useDeleteExam, useExams, useUndo, type Exam } from './api'
import type { ExamCreate } from './types'
import { feasibility } from './feasibility'
import { FeasibilityNote } from './FeasibilityNote'
import { markedRanges, useBusyMarkedCells } from './markedHours'
import { OnboardingLayout } from './OnboardingLayout'
import { STEP_PATHS } from './steps'

const t = en.onboardingExams

// The API's limits (ExamCreate in api/app/schemas): a name of up to 200 characters, a date from
// tomorrow up to two years ahead, difficulty 1–5.
const NAME_MAX = 200
const MAX_DAYS_AHEAD = 730
const DEFAULT_DIFFICULTY = '3'

const DIFFICULTY_OPTIONS = t.difficultyLevels.map((label, index) => ({ value: String(index + 1), label }))

// A local date `days` from today as 'YYYY-MM-DD'. Strings in this form compare in date order.
function localIso(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function dateRangeError(iso: string): string | undefined {
  if (iso < localIso(1)) return t.dateTooEarly
  if (iso > localIso(MAX_DAYS_AHEAD)) return t.dateTooLate
  return undefined
}

function difficultyLabel(difficulty: number): string {
  return t.difficultyLevels[difficulty - 1] ?? String(difficulty)
}

// The date of an exam's row, with its start time when it has one (S48): "20 January 2027, 09:00". The form
// empties after "Add exam", so the row is where the student sees the time was kept.
function rowDate(exam: Exam): string {
  const date = longDate(exam.exam_date)
  return typeof exam.start_time === 'string' ? en.exam.header.dateAt(date, exam.start_time.slice(0, 5)) : date
}

interface FieldErrors {
  name?: string
  date?: string
  time?: string
}

// Onboarding step 1: Archi greets and asks for the exams, and everything that answers him is on
// the one card he stands behind: the exams added so far, what he makes of them, and the form for
// the next one. Each exam is saved on the server as it is added, so the step keeps no local state
// that a refresh would lose.
export function ExamsStep() {
  const navigate = useNavigate()
  const toast = useToast()
  const exams = useExams()
  const createExam = useCreateExam()
  const deleteExam = useDeleteExam()
  const undo = useUndo()
  const me = useMe()
  const commitments = useCommitments()
  const marked = useBusyMarkedCells()

  const formRef = useRef<HTMLFormElement>(null)
  const [name, setName] = useState('')
  const [date, setDate] = useState<DateValue | null>(null)
  // S48: 'HH:MM', or '' for no time. Optional: it does not make a form "full". A half-typed time (09:--) is ''
  // here too, so the field reports it apart, and adding the exam with it is an error rather than a silent drop.
  const [time, setTime] = useState('')
  const [timeIncomplete, setTimeIncomplete] = useState(false)
  const [difficulty, setDifficulty] = useState(DEFAULT_DIFFICULTY)
  const [errors, setErrors] = useState<FieldErrors>({})
  // The field to move focus to once its error is on the page: the error is linked to the field
  // (aria-invalid, aria-describedby) only after the commit, so focusing in the handler would be
  // read without it. A new object each time, so the same field is focused again on a second press.
  const [focusRequest, setFocusRequest] = useState<{ field: 'name' | 'date' | 'time' } | null>(null)
  // Exams whose DELETE is on its way: hidden at once, and back if it fails.
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(() => new Set())

  const visible = (exams.data ?? [])
    .filter((exam) => !deleting.has(exam.id))
    .sort(byExamDate)

  // What Archi makes of the exams so far (audit, guideline 9), from the profile and the busy time
  // as step 4 counts it (decision 7): the saved busy times and the hours marked there and not saved
  // yet, so a student who comes back here reads the same estimate. Null until they load. It follows
  // the list, so it changes the moment an exam is added or deleted.
  // The busy time failed to load and nothing of it is cached: the estimate counts none, and one more
  // line in the note says so. A refetch that fails keeps the data it had, and with it no such line.
  const busyFailed = commitments.isError && commitments.data === undefined
  const saved = busyFailed ? [] : commitments.data
  const estimate =
    me.data === undefined || saved === undefined
      ? null
      : feasibility({
          today: todayIn(me.data.timezone),
          exams: visible.map((exam) => ({ name: exam.name, exam_date: exam.exam_date })),
          profile: me.data,
          busy: [...saved, ...markedRanges(marked, me.data)],
        })

  // The form as Continue reads it: nothing typed (the difficulty has a default, so it does not
  // count), a name and a full date, or only one of the two.
  function formState(): 'empty' | 'full' | 'partial' {
    const hasName = name.trim() !== ''
    const hasDate = date !== null
    if (hasName && hasDate) return 'full'
    if (!hasName && !hasDate) return 'empty'
    return 'partial'
  }

  // The checks of the API's limits, with the errors put on the fields. The data to send, or null.
  function validate(): ExamCreate | null {
    const trimmed = name.trim()
    const iso = date === null ? null : date.toString().slice(0, 10)
    const next: FieldErrors = {}
    if (trimmed === '') next.name = t.nameRequired
    else if (trimmed.length > NAME_MAX) next.name = t.nameTooLong
    if (iso === null) next.date = t.dateRequired
    else {
      const rangeError = dateRangeError(iso)
      if (rangeError !== undefined) next.date = rangeError
    }
    if (timeIncomplete) next.time = t.timeIncomplete
    setErrors(next)
    if (next.name !== undefined) setFocusRequest({ field: 'name' })
    else if (next.date !== undefined) setFocusRequest({ field: 'date' })
    else if (next.time !== undefined) setFocusRequest({ field: 'time' })
    if (next.name !== undefined || next.date !== undefined || next.time !== undefined || iso === null) return null
    // With no time the key is left out: an API from before the start time refuses a key it does not know.
    return { name: trimmed, exam_date: iso, difficulty: Number(difficulty), ...(time === '' ? {} : { start_time: time }) }
  }

  // Sends the exam and clears the form when the server has it. A refusal rejects (the message is
  // createExam.error, shown above the button), so Continue does not move on.
  function create(data: ExamCreate): Promise<unknown> {
    return createExam.mutateAsync(data).then((answer) => {
      setName('')
      setDate(null)
      setTime('')
      setDifficulty(DEFAULT_DIFFICULTY)
      return answer
    })
  }

  function submit() {
    const data = validate()
    if (data === null) return
    create(data).catch(() => undefined)
  }

  useEffect(() => {
    if (focusRequest === null) return
    // The time: its segment that is still missing (the field is the one box that is always left to right).
    const timeBox = formRef.current?.querySelector('[data-field="time"]')
    const field =
      focusRequest.field === 'name'
        ? formRef.current?.querySelector('input[type="text"], input:not([type])')
        : focusRequest.field === 'date'
          ? formRef.current?.querySelector('[role="spinbutton"]')
          : (timeBox?.querySelector('[role="spinbutton"][data-placeholder]') ?? timeBox?.querySelector('[role="spinbutton"]'))
    if (field instanceof HTMLElement) field.focus()
  }, [focusRequest])

  // Someone who typed an exam and pressed the green button meant to keep it: a full form is added
  // on the way forward (S58, O2), and a half-filled one says what is missing rather than being lost.
  function continueStep() {
    if (formState() === 'empty') {
      void navigate(STEP_PATHS.materials)
      return
    }
    const data = validate()
    if (data === null) return
    create(data).then(
      () => {
        void navigate(STEP_PATHS.materials)
      },
      () => undefined,
    )
  }

  function setDeletingFlag(id: string, on: boolean) {
    setDeleting((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  // mutateAsync, not mutate with callbacks: a second delete before the first answers would drop the
  // first one's callbacks, and with them its toast.
  function remove(exam: Exam) {
    setDeletingFlag(exam.id, true)
    deleteExam
      .mutateAsync(exam.id)
      .then((answer) => {
        const versionId = answer.version_id
        toast.show({
          text: t.deleted(exam.name),
          ...(versionId === null
            ? {}
            : {
                action: {
                  label: en.common.undo,
                  onAction: () => {
                    undo.mutateAsync(versionId).then(
                      () => toast.show({ text: t.restored(exam.name), tone: 'success' }),
                      (error: unknown) => toast.show({ text: errorMessage(error), tone: 'error' }),
                    )
                  },
                },
              }),
        })
      })
      .catch((error: unknown) => {
        toast.show({ text: errorMessage(error), tone: 'error' })
      })
      .finally(() => {
        setDeletingFlag(exam.id, false)
      })
  }

  const hasExams = visible.length > 0

  // The one green button of the screen is the way forward; it waits for the first exam, or for a
  // form that holds one.
  const primary = (
    <Button className="flex-1 md:flex-none" isDisabled={!hasExams && formState() !== 'full'} isPending={createExam.isPending} onPress={continueStep}>
      {en.onboarding.continue}
    </Button>
  )

  return (
    <OnboardingLayout step={1} mood="joy" entrance="wave" question={t.title} primary={primary}>
      {/* As in the prototype, his sentence of context opens the card: beside him there is room
          for the greeting and the question only. */}
      <p className="text-small text-ink-muted">{t.intro}</p>

      {/* The place of the exams. With none it is empty: the form under it is the answer. */}
      <div data-part="exams" aria-busy={exams.isPending}>
        {exams.isError ? (
          <div className="mt-3">
            <ErrorState
              message={errorMessage(exams.error)}
              onRetry={() => {
                void exams.refetch()
              }}
            />
          </div>
        ) : exams.isPending ? (
          <div className="mt-3">
            <LoadingState shape="list" rows={2} />
          </div>
        ) : hasExams ? (
          <List aria-label={t.listTitle} className="mt-3 border-y border-line">
            {visible.map((exam) => (
              <ListRow
                key={exam.id}
                leading={<ExamInitial name={exam.name} colorIndex={exam.color_index} />}
                // An exam name can be in any language: <UserText> isolates its direction.
                title={<UserText truncate>{exam.name}</UserText>}
                subtitle={
                  <span className="tabular-nums">{t.details(rowDate(exam), difficultyLabel(exam.difficulty))}</span>
                }
                trailing={
                  <IconButton
                    aria-label={t.deleteExam(exam.name)}
                    onPress={() => {
                      remove(exam)
                    }}
                  >
                    <Trash2 aria-hidden="true" size={18} strokeWidth={ICON_STROKE} />
                  </IconButton>
                }
              />
            ))}
          </List>
        ) : null}
      </div>

      {/* The live region is always here, and takes its space only when Archi has something to say. */}
      <div className={estimate === null ? undefined : 'mt-2'}>
        <FeasibilityNote estimate={estimate} busyFailed={busyFailed} />
      </div>

      <Form
        ref={formRef}
        validationBehavior="aria"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
        className="mt-4 flex flex-col gap-2.5"
      >
        <TextField
          label={t.name}
          placeholder={t.namePlaceholder}
          value={name}
          onChange={(value) => {
            setName(value)
            if (errors.name !== undefined) setErrors((e) => ({ ...e, name: undefined }))
          }}
          maxLength={NAME_MAX}
          isRequired
          autoComplete="off"
          {...(errors.name === undefined ? {} : { errorMessage: errors.name })}
        />
        <DatePicker
          label={t.date}
          value={date}
          onChange={(value) => {
            setDate(value)
            // A full date out of range is flagged at once; a missing one only when adding.
            setErrors((e) => ({ ...e, date: value === null ? undefined : dateRangeError(value.toString().slice(0, 10)) }))
          }}
          isDateUnavailable={(value) => dateRangeError(value.toString().slice(0, 10)) !== undefined}
          isRequired
          {...(errors.date === undefined ? {} : { errorMessage: errors.date })}
        />
        <div data-field="time">
          <TimeField
            label={t.time}
            description={t.timeHint}
            clearLabel={t.clearTime}
            value={time}
            onChange={setTime}
            onIncompleteChange={(incomplete) => {
              setTimeIncomplete(incomplete)
              // Finished or emptied: the error has nothing left to say.
              if (!incomplete) setErrors((e) => ({ ...e, time: undefined }))
            }}
            {...(errors.time === undefined ? {} : { errorMessage: errors.time })}
          />
        </div>
        <RadioCards
          label={t.difficulty}
          options={DIFFICULTY_OPTIONS}
          value={difficulty}
          onChange={setDifficulty}
          columns="grid-cols-5"
        />
        {createExam.isError ? (
          <p role="alert" className="text-small text-danger">
            {errorMessage(createExam.error)}
          </p>
        ) : null}
        {/* isPending keeps the text and ignores presses, so a double press sends one exam. The
            spinner takes the place of the plus while the exam is sent. */}
        <Button type="submit" variant="secondary" isPending={createExam.isPending}>
          {createExam.isPending ? null : <Plus aria-hidden="true" size={18} strokeWidth={ICON_STROKE} />}
          {t.add}
        </Button>
      </Form>
    </OnboardingLayout>
  )
}
