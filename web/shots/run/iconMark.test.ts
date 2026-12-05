// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { manifest } from '../../src/pwa/manifest.ts'
import { ARROW_PATH, DISC_RADIUS, ICONS, MARK_COLORS, iconSvg } from './iconMark.ts'

describe('iconMark', () => {
  it('uses the lime, black and white of design-language section 2', () => {
    expect(MARK_COLORS).toEqual({ ground: '#C8F250', disc: '#0B0B0C', arrow: '#FFFFFF' })
  })

  it('draws a black disc and a white arrow on a lime square that fills the viewBox', () => {
    const svg = iconSvg('full')
    expect(svg.startsWith('<svg')).toBe(true)
    expect(svg).toContain('viewBox="0 0 100 100"')
    expect(svg).toContain('<rect width="100" height="100" fill="#C8F250"/>')
    expect(svg).toContain('<circle cx="50" cy="50" r="34" fill="#0B0B0C"/>')
    expect(svg).toContain(ARROW_PATH)
    expect(svg).toContain('stroke="#FFFFFF"')
  })

  it('keeps the disc inside the safe zone of every maskable mask', () => {
    expect(DISC_RADIUS).toBe(34)
    expect(DISC_RADIUS).toBeLessThanOrEqual(40)
  })

  it('draws the badge as a white shape with the arrow cut out, on nothing', () => {
    const svg = iconSvg('badge')
    expect(svg).not.toContain('#C8F250')
    expect(svg).not.toContain('#0B0B0C')
    expect(svg).not.toContain('<rect width="100" height="100" fill="#C8F250"')
    expect(svg).toContain('<mask')
    expect(svg).toContain('fill="#FFFFFF"')
  })

  it('lists the seven files with their sides, and the badge only as a badge', () => {
    expect(ICONS.map((i) => [i.file, i.side])).toEqual([
      ['icon-192.png', 192],
      ['icon-512.png', 512],
      ['apple-touch-icon-180.png', 180],
      ['maskable-512.png', 512],
      ['badge-96.png', 96],
      ['favicon-32.png', 32],
      ['favicon-48.png', 48],
    ])
    expect(ICONS.filter((i) => i.kind === 'badge').map((i) => i.file)).toEqual(['badge-96.png'])
    for (const icon of manifest.icons ?? []) {
      expect(ICONS.map((i) => `/icons/${i.file}`)).toContain(icon.src)
    }
  })
})
