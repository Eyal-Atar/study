import type { ReactNode } from 'react'
import { useSurface } from './Surface'
import { BG, CHIP, CHIP_QUIET, cx, TEXT } from './surfaces'

// A small pill that states a fact (a length, a state). It is not a control. quiet is the grey one,
// for something that needs no attention; grey passes on bg and white alone, so on any other surface
// a quiet chip is the plain chip.

export interface StatusChipProps {
  children: ReactNode
  quiet?: boolean
}

const SHAPE = 'inline-flex items-center rounded-full px-3.5 py-2 text-wn-small'

export function StatusChip({ children, quiet = false }: StatusChipProps) {
  const tone = useSurface()
  const quietColors = quiet ? CHIP_QUIET[tone] : undefined
  const colors = quietColors ?? CHIP[tone]
  return (
    <span className={cx(SHAPE, quietColors === undefined ? 'font-semibold' : 'font-medium', BG[colors.bg], TEXT[colors.text])}>
      {children}
    </span>
  )
}
