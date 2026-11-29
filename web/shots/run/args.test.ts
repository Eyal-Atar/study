import { describe, expect, it } from 'vitest'
import { parseArgs } from './args.ts'

describe('parseArgs', () => {
  it('shoots every theme and viewport with four workers by default', () => {
    expect(parseArgs([])).toEqual({ match: '', theme: 'both', viewport: 'both', build: true, workers: 4, grey: false })
  })

  it('reads a theme and a part of a scene id', () => {
    expect(parseArgs(['--theme', 'dusk', '--filter', 'exam'])).toMatchObject({ theme: 'dusk', match: 'exam' })
  })

  it('reads the viewport, --no-build and the workers', () => {
    expect(parseArgs(['--viewport', 'phone', '--no-build', '--workers', '2'])).toMatchObject({ viewport: 'phone', build: false, workers: 2 })
  })

  it('reads --grey', () => {
    expect(parseArgs(['--grey'])).toMatchObject({ grey: true })
  })

  it('refuses a theme it does not know', () => {
    expect(() => parseArgs(['--theme', 'night'])).toThrow(/--theme/)
  })

  it('refuses an unknown option, a missing value and a bad worker count', () => {
    expect(() => parseArgs(['--colour'])).toThrow(/--colour/)
    expect(() => parseArgs(['--filter'])).toThrow(/--filter/)
    expect(() => parseArgs(['--workers', '0'])).toThrow(/--workers/)
  })
})
