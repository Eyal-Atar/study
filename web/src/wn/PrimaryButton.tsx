import type { ReactNode } from 'react'
import type { IconType } from '../ui/icons'
import { Pressable, type PressableProps } from './Pressable'
import { useSurface } from './Surface'
import { BG, cx, SURFACES, TEXT } from './surfaces'

// The one action a screen exists for: a full-width pill, 68px tall, 20px semibold. min-h and not h,
// so a label enlarged to 200% wraps inside the pill and is not cut.

export interface PrimaryButtonProps extends Omit<PressableProps, 'aria-label'> {
  children: ReactNode
  iconStart?: IconType
  iconEnd?: IconType
}

const SHAPE = 'inline-flex w-full min-h-17 items-center justify-center gap-2.5 rounded-full px-6 py-3 text-wn-button font-semibold'

export function PrimaryButton({ children, iconStart: IconStart, iconEnd: IconEnd, ...press }: PrimaryButtonProps) {
  const { primary } = SURFACES[useSurface()]
  return (
    <Pressable {...press} className={cx(SHAPE, BG[primary.bg], TEXT[primary.text])}>
      {IconStart && <IconStart size={22} strokeWidth={2.2} aria-hidden className="shrink-0" />}
      {children}
      {IconEnd && <IconEnd size={22} strokeWidth={2.2} aria-hidden className="shrink-0" />}
    </Pressable>
  )
}
