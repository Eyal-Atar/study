import type { ReactNode } from 'react'
import { Pressable, type PressableProps } from './Pressable'
import { useSurface } from './Surface'
import { cx, SURFACES, TEXT } from './surfaces'

// The quiet way out of a screen ("Not now"): bare 16px text with no fill and no underline, as on the
// canvas. The 44px box around it is the press target. tall is the same text in a box of 52px: the
// quiet control that sits under a primary button on the canvas ("Pause" in Focus.dc.html). medium is
// 48px: "Enough for today" under Keep going in Done.dc.html.

export interface TextButtonProps extends Omit<PressableProps, 'aria-label'> {
  children: ReactNode
  size?: 'medium' | 'tall'
}

const HEIGHT = { medium: 'min-h-12', tall: 'min-h-13' } as const

const SHAPE = 'inline-flex min-w-11 items-center justify-center px-1 text-wn-action font-medium'

export function TextButton({ children, size, ...press }: TextButtonProps) {
  return (
    <Pressable {...press} className={cx(SHAPE, size === undefined ? 'min-h-11' : HEIGHT[size], TEXT[SURFACES[useSurface()].textButton])}>
      {children}
    </Pressable>
  )
}
