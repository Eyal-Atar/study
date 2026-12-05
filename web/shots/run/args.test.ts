import { describe, expect, it } from 'vitest'
import { parseArgs } from './args.ts'

describe('parseArgs', () => {
  it('shoots every theme and viewport with four workers by default', () => {
    expect(parseArgs([])).toEqual({ match: '', viewport: 'both', build: true, workers: 4, grey: false, keys: false, zoom: false })
  })

  it('reads a part of a scene id', () => {
    expect(parseArgs(['--filter', 'exam'])).toMatchObject({ match: 'exam' })
  })

  it('reads the viewport, --no-build and the workers', () => {
    expect(parseArgs(['--viewport', 'phone', '--no-build', '--workers', '2'])).toMatchObject({ viewport: 'phone', build: false, workers: 2 })
  })

  it('reads --grey', () => {
    expect(parseArgs(['--grey'])).toMatchObject({ grey: true })
  })

  it('has no --theme: there is one colour set', () => {
    expect(() => parseArgs(['--theme', 'day'])).toThrow(/unknown option --theme/)
    expect(() => parseArgs(['--theme', 'night'])).toThrow(/--theme/)
    expect(() => parseArgs(['--zoom', '--theme', 'both'])).toThrow(/--theme/)
  })

  it('refuses an unknown option, a missing value and a bad worker count', () => {
    expect(() => parseArgs(['--colour'])).toThrow(/--colour/)
    expect(() => parseArgs(['--filter'])).toThrow(/--filter/)
    expect(() => parseArgs(['--workers', '0'])).toThrow(/--workers/)
  })

  it('reads --zoom', () => {
    expect(parseArgs(['--zoom'])).toMatchObject({ zoom: true, keys: false })
  })

  it('reads --keys, which walks both viewports', () => {
    expect(parseArgs(['--keys'])).toMatchObject({ keys: true, zoom: false, viewport: 'both' })
    expect(parseArgs(['--keys', '--filter', 'exam'])).toMatchObject({ keys: true, match: 'exam' })
  })

  it('refuses --keys and --zoom together', () => {
    expect(() => parseArgs(['--keys', '--zoom'])).toThrow(/--keys.*--zoom|--zoom.*--keys/)
    expect(() => parseArgs(['--zoom', '--keys'])).toThrow(/--keys.*--zoom|--zoom.*--keys/)
  })
})
