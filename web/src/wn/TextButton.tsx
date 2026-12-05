import type { ReactNode } from 'react'
import { Pressable, type PressableProps } from './Pressable'
import { useSurface } from './Surface'
import { cx, SURFACES, TEXT } from './surfaces'

// The quiet way out of a screen ("Not now"): bare 16px text with no fill and no underline, as on the
// canvas. The 44px box around it is the press target. tall is the same text in a box of 52px: the
// quiet control that sits under a primary button on the canvas ("Pause" in Focus.dc.html).

export interface TextButtonProps extends Omit<PressableProps, 'aria-label'> {
  children: ReactNode
  size?: 'tall'
}

const SHAPE = 'inline-flex min-w-11 items-center justify-center px-1 text-wn-action font-medium'

export function TextButton({ children, size, ...press }: TextButtonProps) {
  return (
    <Pressable {...press} className={cx(SHAPE, size === 'tall' ? 'min-h-13' : 'min-h-11', TEXT[SURFACES[useSurface()].textButton])}>
      {children}
    </Pressable>
  )
}
