import { describe, expect, it } from 'vitest'
import { codeText } from './codes'
import { en } from './en'

// The texts of S47: the two kinds of the plan's own tasks, the "Extra" mark, why a block is on its
// day (one sentence for each WhyCode of the planner), and the extra tasks that did not fit.

const why = en.board.why

// One call for each of the eight codes (api/app/domain/planner/model.py, WhyCode).
const WHY: [string, string][] = [
  ['phase_learn', why.phase_learn],
  ['phase_practice', why.phase_practice],
  ['phase_final', why.phase_final],
  ['recall_round', why.recall_round(1, 2)],
  ['simulation_spread', why.simulation_spread],
  ['after_simulation', why.after_simulation],
  ['catch_up', why.catch_up],
  ['optional_layer', why.optional_layer(2)],
]

const EVERY: [string, string][] = [
  ...WHY,
  ['why.title', why.title],
  ['recall_round(2, null)', why.recall_round(2, null)],
  ['recall_round(3, 12)', why.recall_round(3, 12)],
  ['recall_round(4, 25)', why.recall_round(4, 25)],
  ['recall_round(2, 1)', why.recall_round(2, 1)],
  ['recall_round(2, 0)', why.recall_round(2, 0)],
  ['recall_round(9, 3)', why.recall_round(9, 3)],
  ['optional_layer(3)', why.optional_layer(3)],
  ['optional_layer(4)', why.optional_layer(4)],
  ['board.kinds.recall', en.board.kinds.recall],
  ['board.kinds.final_review', en.board.kinds.final_review],
  ['board.extra', en.board.extra],
  ['board.withExtra', en.board.withExtra('Recall')],
  ['board.extraHint', en.board.extraHint],
  ['report.extraLeft(1)', en.board.report.extraLeft(1)],
  ['report.extraLeft(3)', en.board.report.extraLeft(3)],
  ['codes.optional_no_time', en.codes.optional_no_time],
]

describe('en.board.why: why a block is on its day', () => {
  it('has the eight codes of the planner, and a title', () => {
    expect(Object.keys(why).sort()).toEqual(
      [
        'after_simulation', 'catch_up', 'optional_layer', 'phase_final', 'phase_learn', 'phase_practice',
        'recall_round', 'simulation_spread', 'title',
      ],
    )
    expect(why.title).not.toMatch(/\.$/)
  })

  it.each(WHY)('%s is one sentence that ends with a full stop', (_code, text) => {
    expect(text).toMatch(/^[A-Z][^.!?]+\.$/)
  })

  it('the eight sentences are all different', () => {
    expect(new Set(WHY.map(([, text]) => text)).size).toBe(WHY.length)
  })

  it('a recall says its round, and the days since the round before it', () => {
    expect(why.recall_round(1, 2)).toMatch(/first recall/)
    expect(why.recall_round(1, 2)).toContain('2 days')
    expect(why.recall_round(2, 5)).toMatch(/second recall/)
    expect(why.recall_round(2, 5)).toContain('5 days after the first')
    expect(why.recall_round(3, 12)).toContain('12 days after the second')
    expect(why.recall_round(4, 25)).toMatch(/fourth recall/)
    expect(why.recall_round(4, 25)).toContain('25 days after the third')
    expect(why.recall_round(1, 2)).not.toBe(why.recall_round(4, 25))
  })

  it('a recall with no days says only its round, never "null"', () => {
    const text = why.recall_round(2, null)
    expect(text).toMatch(/second recall/)
    expect(text).not.toMatch(/null|undefined|NaN|\d/)
    expect(text).toMatch(/\.$/)
  })

  it('one day is singular, and no day is not "0 days"', () => {
    expect(why.recall_round(2, 1)).toContain('1 day after')
    expect(why.recall_round(2, 1)).not.toContain('1 days')
    expect(why.recall_round(2, 0)).not.toMatch(/\d/)
  })

  it('a round outside 1 to 4 still gets a sentence, with no number of its own', () => {
    expect(why.recall_round(9, 3)).toMatch(/recall/)
    expect(why.recall_round(9, 3)).not.toMatch(/9|undefined/)
  })

  // The Extra mark and its hint are right above the sentence, so it does not say "extra" again.
  it('an extra task says only that there was room for it, the same for every layer', () => {
    expect(why.optional_layer(2)).toBe('I had room for this one here.')
    expect(why.optional_layer(3)).toBe(why.optional_layer(2))
    expect(why.optional_layer(4)).toBe(why.optional_layer(2))
  })

  it('a simulation says one a day, after the material', () => {
    expect(why.simulation_spread).toBe('I keep simulations to one a day, after you’ve been through the material.')
  })
})

describe('the kinds and the Extra mark', () => {
  it('names the two kinds of the plan’s own tasks, on the calendar and on the exam screen', () => {
    expect(en.board.kinds.recall).toBe('Recall')
    expect(en.board.kinds.final_review).toBe('Final review')
    expect(en.exam.tasks.kinds.recall).toBe('Recall')
    expect(en.exam.tasks.kinds.final_review).toBe('Final review')
  })

  it('Extra comes after the kind, with a comma and no middle dot', () => {
    expect(en.board.extra).toBe('Extra')
    expect(en.board.withExtra('Recall')).toBe('Recall, Extra')
    expect(en.board.nextMeta('20 min', 'Algorithms', en.board.withExtra('Recall'))).toMatch(/, Recall, Extra$/)
  })

  it('explains Extra in one sentence, in the first person', () => {
    expect(en.board.extraHint).toMatch(/^[A-Z][^.!?]+\.$/)
    expect(en.board.extraHint).toMatch(/\bI\b/)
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
