import type { ReactNode } from 'react'
import { useSurface } from './Surface'
import { cx, SURFACES, TEXT } from './surfaces'

// Secondary text, in the colour its surface allows: grey on bg, surface and white, the text colour
// itself on a colour, the grey of ink on ink. It sets a colour alone; the size and the element around
// it (a paragraph, a status line) belong to whoever writes the words.
export function MutedText({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx(TEXT[SURFACES[useSurface()].muted], className)}>{children}</span>
}
