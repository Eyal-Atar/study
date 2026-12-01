import { Check, CircleAlert, FileText } from '../ui/icons'
import type { ReactNode } from 'react'
import { en } from '../i18n/en'
import { ListRow, ROW_TILE } from '../ui/List'
import { Note } from '../ui/Note'
import { cx, ICON_STROKE } from '../ui/styles'
import { UserText } from '../ui/UserText'
import { splitFileName } from './fileName'
import type { MaterialKind } from './types'

export type MaterialTone = 'muted' | 'success' | 'danger'

const t = en.onboardingMaterials

export interface MaterialItemProps {
  filename: string
  kind: MaterialKind
  // What is happening to the file, already as text ("Uploading…", "Ready, 12 pages", an error).
  status: string
  tone: MaterialTone
  // Texts of the material's warnings (pages_truncated, text_truncated), shown under the status.
  warnings?: readonly string[]
  // What sits at the end of the row: the delete button of a registered file.
  actions?: ReactNode
  // The ways out of a failed upload ("Try again", "Remove"). They sit under the error and not at the
  // end of the row: two text buttons there would leave a phone no room for the name.
  recovery?: ReactNode
  // Replaces the kind's text with a control that changes it (the exam screen, S15). The row is then
  // two lines (S58): the name with `actions`, then the status with the control; the subtitle starts
  // at the type of the file.
  kindControl?: ReactNode
}

// One file of an exam: a pending upload, or a registered material. The parent decides the status and the
// actions; this row only lays them out.
// The name is shown without its extension, and the type moves to the subtitle: "Past exam, PDF. Ready,
// 24 pages" (fileName.ts says why). The accessible names of the buttons keep the full name.
export function MaterialItem({ filename, kind, status, tone, warnings = [], actions, recovery, kindControl }: MaterialItemProps) {
  const { name, type } = splitFileName(filename)
  const lead = t.fileLead(kindControl === undefined ? t.kinds[kind] : null, type)
  // The state is never colour alone: a failure has an icon and its reason in words, and "ready"
  // says so; its check only helps the eye run down a long list.
  const StatusIcon = tone === 'danger' ? CircleAlert : tone === 'success' ? Check : null
  const statusLine = (
    <p className="tabular-nums">
      {lead === '' ? null : <span>{lead} </span>}
      <span className={cx(tone === 'danger' && 'text-danger')}>
        {StatusIcon === null ? null : (
          <StatusIcon
            aria-hidden="true"
            size={14}
            strokeWidth={ICON_STROKE}
            className={cx('me-1 inline-block align-[-0.125em]', tone === 'success' && 'text-success')}
          />
        )}
        {status}
      </span>
    </p>
  )
  const notes = warnings.map((warning) => (
    <div key={warning} className="mt-2">
      <Note tone="warning">{warning}</Note>
    </div>
  ))
  const icon = <FileText aria-hidden="true" size={20} strokeWidth={ICON_STROKE} className="text-ink-muted" />

  if (kindControl !== undefined) {
    // The exam screen (S58, X2): a select and a delete button beside the name left it a few letters
    // on a phone. Below md the name gets the first line with only the delete button; the status and
    // the select are the second line, under the name (ps-8: the 20px icon and the gap of 12px). From
    // md there is room for one line again: the name row gives its parts to the line (md:contents)
    // and the delete button goes last, and the meta row gives its two parts to the line too: the status
    // has a fixed 7rem and the select 11rem (the select stretches to it), so the columns line up
    // from row to row instead of following the width of each value. A note is under the row, as wide as it.
    return (
      <li className={cx(ROW_TILE, 'flex flex-col gap-1')}>
        <div className="flex flex-col gap-1 md:flex-row md:items-center md:gap-3">
          <div data-part="name-row" className="flex min-h-touch items-center gap-3 md:contents">
            <span className="shrink-0">{icon}</span>
            <div className="min-w-0 flex-1 text-body font-semibold text-ink">
              <UserText truncate>{name}</UserText>
            </div>
            {actions === undefined ? null : <div className="flex shrink-0 items-center md:order-last">{actions}</div>}
          </div>
          <div data-part="meta-row" className="flex items-center gap-2 ps-8 md:contents">
            <div className="min-w-0 flex-1 text-small break-words text-ink-muted md:w-28 md:flex-none">{statusLine}</div>
            <div className="min-w-0 shrink-0 md:w-44 md:[&>*]:w-full md:[&_button]:w-full md:[&_button]:justify-between">{kindControl}</div>
          </div>
        </div>
        {notes}
      </li>
    )
  }

  return (
    <ListRow
      // A file name can be in any language: <UserText> isolates its direction, while the line itself stays
      // aligned with the rest of the (LTR) row. A long name without spaces breaks (the row's title).
      // The name is cut with an ellipsis at its end (the prototype's file row), so a long one never
      // pushes the delete button away. The icon marks the row as a file.
      leading={icon}
      title={<UserText truncate>{name}</UserText>}
      subtitle={
        <>
          {statusLine}
          {notes}
          {/* -ms-4: a quiet button has no border, so its text lines up with the text above it. */}
          {recovery === undefined ? null : <div className="-ms-4 mt-1 flex flex-wrap gap-1">{recovery}</div>}
        </>
      }
      trailing={actions}
    />
  )
}
