import type { IconType } from '../ui/icons'
import { Pressable, type PressableProps } from './Pressable'
import { useSurface } from './Surface'
import { BG, cx, SURFACES, TEXT } from './surfaces'

// A round 44px button that holds one icon (back, close, add). The icon says nothing to a screen
// reader, so the name is required.

export interface IconButtonProps extends Omit<PressableProps, 'aria-label' | 'type'> {
  icon: IconType
  'aria-label': string
}

const SHAPE = 'inline-flex size-11 shrink-0 items-center justify-center rounded-full'

export function IconButton({ icon: Icon, ...press }: IconButtonProps) {
  const { iconButton } = SURFACES[useSurface()]
  return (
    <Pressable {...press} className={cx(SHAPE, BG[iconButton.bg], TEXT[iconButton.icon])}>
      <Icon size={20} strokeWidth={2.2} aria-hidden />
    </Pressable>
  )
}
