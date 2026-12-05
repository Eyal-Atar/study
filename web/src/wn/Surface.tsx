import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'
import { BG, cx, FOCUS_VAR, SURFACES, TEXT, type SurfaceTone } from './surfaces'

// A block of colour. It paints its background and text, sets the colour of the focus ring for
// everything inside it (--wn-focus, read by .wn-focus in wn.css), and tells its children which
// surface they sit on, so a button on blue comes out white with no prop.

// With no Surface around, a component sits on the page itself.
const SurfaceContext = createContext<SurfaceTone>('bg')

type SurfaceTag = 'div' | 'section' | 'article' | 'main' | 'header' | 'footer' | 'aside' | 'nav' | 'li'

export interface SurfaceProps {
  tone: SurfaceTone
  as?: SurfaceTag
  className?: string
  children?: ReactNode
}

export function Surface({ tone, as: Tag = 'div', className, children }: SurfaceProps) {
  const colors = SURFACES[tone]
  const style = { '--wn-focus': FOCUS_VAR[colors.focus] } as CSSProperties
  return (
    <Tag className={cx(BG[colors.bg], TEXT[colors.text], 'font-wn-sans', className)} style={style}>
      <SurfaceContext value={tone}>{children}</SurfaceContext>
    </Tag>
  )
}

/**
  Tells what is inside which surface it sits on, with no element and no focus colour of its own: for
  a control that paints the block itself (a pressable ListRow). Its focus ring is drawn outside it,
  on the surface around, so the ring keeps the colour that surface gave.
*/
export function SurfaceScope({ tone, children }: { tone: SurfaceTone; children?: ReactNode }) {
  return <SurfaceContext value={tone}>{children}</SurfaceContext>
}

/** The nearest surface above, or 'bg' when there is none. */
// eslint-disable-next-line react-refresh/only-export-components
export function useSurface(): SurfaceTone {
  return useContext(SurfaceContext)
}
