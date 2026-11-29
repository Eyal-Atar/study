import { describe, expect, it } from 'vitest'
import { parseAct } from './acts.ts'

describe('parseAct', () => {
  it('splits a name and its argument at the first colon', () => {
    expect(parseAct('pressBlock:b8')).toEqual({ name: 'pressBlock', arg: 'b8' })
    expect(parseAct('pressBusy:ev-wedding:x')).toEqual({ name: 'pressBusy', arg: 'ev-wedding:x' })
  })

  it('gives no argument to a name without a colon', () => {
    expect(parseAct('openReview')).toEqual({ name: 'openReview', arg: undefined })
  })
})
