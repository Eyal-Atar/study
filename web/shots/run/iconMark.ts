// The WhatsNext mark: a black disc with a white arrow on lime (design-language.md section 2). Pure
// functions, so the tests need no Chrome; shots/run/icons.ts only photographs the SVG.

export const MARK_COLORS = { ground: '#C8F250', disc: '#0B0B0C', arrow: '#FFFFFF' } as const

// Of 100: inside the circle of radius 40 that every maskable mask keeps, so one drawing serves all.
export const DISC_RADIUS = 34

// A horizontal stroke and an arrowhead pointing right, centred on 50.
export const ARROW_PATH = 'M38 50H62M52 40L62 50L52 60'

const STROKE = 'fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"'
const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">'

export type IconKind = 'full' | 'badge'

export function iconSvg(kind: IconKind): string {
  if (kind === 'full') {
    return (
      `${OPEN}<rect width="100" height="100" fill="${MARK_COLORS.ground}"/>` +
      `<circle cx="50" cy="50" r="${String(DISC_RADIUS)}" fill="${MARK_COLORS.disc}"/>` +
      `<path d="${ARROW_PATH}" ${STROKE} stroke="${MARK_COLORS.arrow}"/></svg>`
    )
  }
  // Android paints the badge in one colour and reads only its shape: a white disc, the arrow cut out.
  return (
    `${OPEN}<mask id="cut"><rect width="100" height="100" fill="#FFFFFF"/>` +
    `<path d="${ARROW_PATH}" ${STROKE} stroke="#000000"/></mask>` +
    `<circle cx="50" cy="50" r="${String(DISC_RADIUS)}" fill="#FFFFFF" mask="url(#cut)"/></svg>`
  )
}

export interface IconFile {
  file: string
  side: number
  kind: IconKind
}

export const ICONS: IconFile[] = [
  { file: 'icon-192.png', side: 192, kind: 'full' },
  { file: 'icon-512.png', side: 512, kind: 'full' },
  { file: 'apple-touch-icon-180.png', side: 180, kind: 'full' },
  { file: 'maskable-512.png', side: 512, kind: 'full' },
  { file: 'badge-96.png', side: 96, kind: 'badge' },
  { file: 'favicon-32.png', side: 32, kind: 'full' },
  { file: 'favicon-48.png', side: 48, kind: 'full' },
]
