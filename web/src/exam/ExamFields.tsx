import { useEffect, useRef } from 'react'
import { en } from '../i18n/en'
import { DatePicker } from '../ui/DatePicker'
import { RadioCards } from '../ui/RadioCards'
import { TextField } from '../ui/TextField'
import { TimeField } from '../ui/TimeField'
import { DIFFICULTY_OPTIONS, NAME_MAX, dateError, isoOf, type ExamDraft, type ExamFieldErrors } from './examForm'

const f = en.onboardingExams

// The four fields of an exam, shared by "new exam" and the header's in-place edit.
// The time is optional, and a half-typed one (09:--) reads as '' in the draft: onTimeIncomplete tells the form,
// which hands it to validateDraft. timeFocus: the form raises it when it stopped a save on the time, and the
// segment that is still missing takes the focus (after the commit, so the error is already linked to it).
export function ExamFields({
  draft,
  errors,
  today,
  onChange,
  onErrors,
  onTimeIncomplete,
  timeFocus,
}: {
  draft: ExamDraft
  errors: ExamFieldErrors
  today: string
  onChange: (draft: ExamDraft) => void
  onErrors: (errors: ExamFieldErrors) => void
  onTimeIncomplete: (incomplete: boolean) => void
  timeFocus: number
}) {
  const timeRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (timeFocus === 0) return
    const segment =
      timeRef.current?.querySelector('[role="spinbutton"][data-placeholder]') ?? timeRef.current?.querySelector('[role="spinbutton"]')
    if (segment instanceof HTMLElement) segment.focus()
  }, [timeFocus])
  return (
    <>
      <TextField
        label={f.name}
        placeholder={f.namePlaceholder}
        value={draft.name}
        onChange={(name) => {
          onChange({ ...draft, name })
          if (errors.name !== undefined) onErrors({ ...errors, name: undefined })
        }}
        maxLength={NAME_MAX}
        isRequired
        autoComplete="off"
        {...(errors.name === undefined ? {} : { errorMessage: errors.name })}
      />
      <DatePicker
        label={f.date}
        value={draft.date}
        onChange={(date) => {
          onChange({ ...draft, date })
          const iso = isoOf(date)
          onErrors({ ...errors, date: iso === null ? undefined : dateError(iso, today) })
        }}
        isDateUnavailable={(value) => dateError(value.toString().slice(0, 10), today) !== undefined}
        isRequired
        {...(errors.date === undefined ? {} : { errorMessage: errors.date })}
      />
      {/* S48: optional; its one error is a half-typed time. The X in the box takes a typed time back. */}
      <div ref={timeRef}>
        <TimeField
          label={f.time}
          description={f.timeHint}
          clearLabel={f.clearTime}
          value={draft.time}
          onChange={(time) => {
            onChange({ ...draft, time })
          }}
          onIncompleteChange={(incomplete) => {
            onTimeIncomplete(incomplete)
            // Finished or emptied: the error has nothing left to say.
            if (!incomplete && errors.time !== undefined) onErrors({ ...errors, time: undefined })
          }}
          errorMessage={errors.time}
        />
      </div>
      <RadioCards
        label={f.difficulty}
        options={DIFFICULTY_OPTIONS}
        value={draft.difficulty}
        onChange={(difficulty) => {
          onChange({ ...draft, difficulty })
        }}
        columns="grid-cols-5"
      />
    </>
  )
}
