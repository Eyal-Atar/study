import { en } from '../i18n/en'

// The kind of a task as text, with "Extra" after it when the task is extra ("Recall, Extra"): the one place of
// the rule, for the block card and for the task row. Text in the details line, not a Badge (design language 5.5).
export function kindWithExtra(kind: string, optional: boolean | undefined): string {
  return optional === true ? en.board.withExtra(kind) : kind
}
