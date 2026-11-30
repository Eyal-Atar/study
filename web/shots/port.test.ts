// @vitest-environment node
import { expect, it } from 'vitest'
import { shotsPort } from './port.ts'

it('defaults to 4258 when unset or empty', () => {
  expect(shotsPort(undefined)).toBe(4258)
  expect(shotsPort('')).toBe(4258)
})

it('takes a whole port number', () => {
  expect(shotsPort('5000')).toBe(5000)
})

it('throws a clear error for an invalid value, without exiting', () => {
  for (const bad of ['abc', '0', '70000', '12.5']) {
    expect(() => shotsPort(bad)).toThrow(/SHOTS_PORT must be a whole port number from 1 to 65535/)
  }
})
