import { describe, expect, it } from 'vitest'
import { en } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { makeBlock } from '../test/boardFixtures'
import type { NextBlock } from './types'
import { whyText } from './whyText'

function block(overrides: Partial<NextBlock> = {}): NextBlock {
  return { ...makeBlock(), minutes: 45, days_to_exam: 51, ...overrides }
}

describe('whyText', () => {
  it.each(Object.keys(en.next.why) as (keyof typeof en.next.why)[])('says the days to the exam and the sentence of %s', (code) => {
    expect(whyText(en, block({ why: { code } }))).toBe(`Exam in 51 days. ${en.next.why[code]}`)
    expect(whyText(he, block({ why: { code } }))).toBe(`המבחן בעוד 51 ימים. ${he.next.why[code]}`)
  })

  it('says only the days for a code it does not know', () => {
    expect(whyText(en, block({ why: { code: 'from_a_newer_server' } }))).toBe('Exam in 51 days.')
  })

  it('does not read a code off the prototype of the table', () => {
    expect(whyText(en, block({ why: { code: 'toString' } }))).toBe('Exam in 51 days.')
  })

  it('says only the days when there is no why', () => {
    expect(whyText(en, block({ why: null }))).toBe('Exam in 51 days.')
    expect(whyText(en, block())).toBe('Exam in 51 days.')
  })

  it('says today and tomorrow in words', () => {
    expect(whyText(en, block({ days_to_exam: 0, why: null }))).toBe('Exam today.')
    expect(whyText(he, block({ days_to_exam: 1, why: null }))).toBe('המבחן מחר.')
  })

  it('leaves the days out once the exam date has passed', () => {
    expect(whyText(en, block({ days_to_exam: -1, why: { code: 'catch_up' } }))).toBe(en.next.why.catch_up)
    expect(whyText(he, block({ days_to_exam: -3, why: { code: 'catch_up' } }))).toBe(he.next.why.catch_up)
  })

  it('says nothing when the exam has passed and the code is unknown', () => {
    expect(whyText(en, block({ days_to_exam: -1, why: null }))).toBe('')
    expect(whyText(en, block({ days_to_exam: -1, why: { code: 'nope' } }))).toBe('')
  })
})
