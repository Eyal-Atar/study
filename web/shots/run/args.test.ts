import { describe, expect, it } from 'vitest'
import { parseArgs } from './args.ts'

describe('parseArgs', () => {
  it('shoots every theme and viewport with four workers by default', () => {
    expect(parseArgs([])).toEqual({ match: '', theme: 'both', viewport: 'both', build: true, workers: 4, grey: false, keys: false, zoom: false })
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

  it('reads --zoom, which shoots the day theme unless a theme is given', () => {
    expect(parseArgs(['--zoom'])).toMatchObject({ zoom: true, keys: false, theme: 'day' })
    expect(parseArgs(['--zoom', '--theme', 'dusk'])).toMatchObject({ zoom: true, theme: 'dusk' })
    expect(parseArgs(['--theme', 'both', '--zoom'])).toMatchObject({ zoom: true, theme: 'both' })
  })

  it('reads --keys, which walks the day theme in both viewports', () => {
    expect(parseArgs(['--keys'])).toMatchObject({ keys: true, zoom: false, theme: 'day', viewport: 'both' })
    expect(parseArgs(['--keys', '--filter', 'exam'])).toMatchObject({ keys: true, match: 'exam' })
  })

  it('refuses another theme with --keys', () => {
    expect(() => parseArgs(['--keys', '--theme', 'dusk'])).toThrow(/--keys/)
  })

  it('refuses --keys and --zoom together', () => {
    expect(() => parseArgs(['--keys', '--zoom'])).toThrow(/--keys.*--zoom|--zoom.*--keys/)
    expect(() => parseArgs(['--zoom', '--keys'])).toThrow(/--keys.*--zoom|--zoom.*--keys/)
  })
})
