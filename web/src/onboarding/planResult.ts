import { daysBetween, todayIn } from '../exam/dates'
import { en } from '../i18n/en'
import type { Exam, GenerateResult } from './types'

// What is read out of the result of a done generate_plan job, beside the components of PlanSummary.tsx.

// One sentence: how many blocks were placed and how far the nearest exam is. The days count from today in
// the profile's zone, like the rest of the product; until me has loaded, the device's zone stands in.
export function planSentence(result: GenerateResult, exams: Exam[], timezone: string | undefined): string {
  const today = todayIn(timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
  const ahead = exams.map((exam) => daysBetween(today, exam.exam_date)).filter((days) => days >= 0)
  const nearest = ahead.length === 0 ? null : Math.min(...ahead)
  return en.onboardingFlow.ready.summary(result.plan.blocks, nearest)
}
