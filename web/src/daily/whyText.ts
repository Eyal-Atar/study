import type { Dictionary } from '../i18n/dict'
import type { NextBlock } from './types'

type WhyCode = keyof Dictionary['next']['why']

// Why this block now, in the student's language, with no call to the AI: the days to the exam, then
// the sentence of the planner's reason (why.code). A code this build does not know, or a block with
// no reason, says the days alone, so a newer server cannot break an older screen. Once the exam date
// has passed (a retake still open) "Exam in -1 days" would be nonsense, so the days are left out; the
// result is then '' when there is no known code either.
export function whyText(t: Dictionary, block: NextBlock): string {
  const parts: string[] = []
  if (block.days_to_exam >= 0) parts.push(t.next.examIn(block.days_to_exam))
  const code = block.why?.code
  if (code !== undefined && Object.hasOwn(t.next.why, code)) parts.push(t.next.why[code as WhyCode])
  return parts.join(' ')
}
