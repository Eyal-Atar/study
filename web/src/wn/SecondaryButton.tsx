import type { ReactNode } from 'react'
import type { IconType } from '../ui/icons'
import { Pressable, type PressableProps } from './Pressable'
import { useSurface } from './Surface'
import { ATTENTION, BG, cx, SURFACES, TEXT } from './surfaces'

// Any other action. md is a full-width pill, 60px tall, 18px; sm is 44px tall, 15px, and as wide as
// its label. attention paints it coral ("missed"); on a coral surface that would be coral on coral,
// so there it keeps the colours of the table.

export interface SecondaryButtonProps extends Omit<PressableProps, 'aria-label'> {
  children: ReactNode
  size?: 'md' | 'sm'
  attention?: boolean
  iconStart?: IconType
}

const SHAPE = 'inline-flex items-center justify-center gap-2 rounded-full font-semibold'
const SIZES = {
  md: 'w-full min-h-15 px-6 py-3 text-wn-button-sm',
  sm: 'min-h-11 px-4.5 py-2 text-wn-body',
} as const

export function SecondaryButton({ children, size = 'md', attention = false, iconStart: IconStart, ...press }: SecondaryButtonProps) {
  const tone = useSurface()
  const colors = attention && tone !== ATTENTION.bg ? ATTENTION : SURFACES[tone].secondary
  return (
    <Pressable {...press} className={cx(SHAPE, SIZES[size], BG[colors.bg], TEXT[colors.text])}>
      {IconStart && <IconStart size={18} strokeWidth={2.4} aria-hidden className="shrink-0" />}
      {children}
    </Pressable>
  )
}
