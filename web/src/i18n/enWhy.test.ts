import { describe, expect, it } from 'vitest'
import { codeText } from './codes'
import { en } from './en'

// The texts of S47 that the remaining screens still show: the two kinds of the plan's own tasks, the
// "Extra" mark after a kind, and the extra tasks that did not fit. The sentence for why a block is on its
// day moved to the new dictionary (dict/en.ts, next.why) with the daily screens.

const EVERY: [string, string][] = [
  ['board.kinds.recall', en.board.kinds.recall],
  ['board.kinds.final_review', en.board.kinds.final_review],
  ['board.withExtra', en.board.withExtra('Recall')],
  ['report.extraLeft(1)', en.board.report.extraLeft(1)],
  ['report.extraLeft(3)', en.board.report.extraLeft(3)],
  ['codes.optional_no_time', en.codes.optional_no_time],
]

describe('the kinds and the Extra mark', () => {
  it('names the two kinds of the plan’s own tasks, on the board and on the exam screen', () => {
    expect(en.board.kinds.recall).toBe('Recall')
    expect(en.board.kinds.final_review).toBe('Final review')
    expect(en.exam.tasks.kinds.recall).toBe('Recall')
    expect(en.exam.tasks.kinds.final_review).toBe('Final review')
  })

  it('Extra comes after the kind, with a comma and no middle dot', () => {
    expect(en.board.withExtra('Recall')).toBe('Recall, Extra')
  })
})

describe('the extra tasks that did not fit', () => {
  it('counts them in the singular and in the plural', () => {
    expect(en.board.report.extraLeft(1)).toMatch(/^1 extra task /)
    expect(en.board.report.extraLeft(3)).toMatch(/^3 extra tasks /)
    expect(en.board.report.extraLeft(1)).toMatch(/\.$/)
  })

  it('optional_no_time says the task is extra, and that it is fine', () => {
    expect(codeText('optional_no_time')).toBe(en.codes.optional_no_time)
    expect(en.codes.optional_no_time).toBe('It’s extra, so it’s fine that I didn’t find room for it.')
  })
})

describe('the voice', () => {
  it.each(EVERY)('%s has no Hebrew, no emoji, no "!", no middle dot and no "Archi"', (_key, text) => {
    expect(text).toMatch(/[A-Za-z]/)
    expect(text).not.toMatch(/[֐-׿]/)
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(text).not.toContain('!')
    expect(text).not.toContain('·')
    expect(text).not.toMatch(/Archi/)
    expect(text).not.toMatch(/optional|bonus/i)
  })
})
