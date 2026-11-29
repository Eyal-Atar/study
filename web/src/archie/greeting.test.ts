import { afterEach, describe, expect, it } from 'vitest'
import { hasGreeted, markGreeted, resetGreeting } from './greeting'

afterEach(() => {
  resetGreeting()
})

describe('the greeting, once for each load of the app', () => {
  it('nobody was greeted yet', () => {
    expect(hasGreeted()).toBe(false)
  })

  it('marked once, it stays marked', () => {
    markGreeted()

    expect(hasGreeted()).toBe(true)
    expect(hasGreeted()).toBe(true)
  })

  it('a test can start over', () => {
    markGreeted()
    resetGreeting()

    expect(hasGreeted()).toBe(false)
  })
})
