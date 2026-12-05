import type { ReactNode } from 'react'
import { Button } from 'react-aria-components'
import { Link } from 'react-router'
import { cx } from './surfaces'

// What the four buttons share (internal to the kit): a real control, the focus ring and the two
// states. Pressed is 0.85 and disabled is 0.4 of the same colours, switched at once; the pointer
// resting on a button changes nothing (the owner's decision of 5.12.2026).

export interface PressableProps {
  /** With it the control is a link to a route; without it, a button. */
  to?: string
  onPress?: () => void
  isDisabled?: boolean
  type?: 'button' | 'submit'
  'aria-label'?: string
}

const BASE = 'wn-focus font-wn-sans cursor-pointer'
const BUTTON_STATES = 'data-[pressed]:opacity-85 data-[disabled]:opacity-40 data-[disabled]:cursor-not-allowed'
const LINK_STATES = 'active:opacity-85'

export function Pressable({
  to,
  onPress,
  isDisabled = false,
  type = 'button',
  className,
  children,
  'aria-label': ariaLabel,
}: PressableProps & { className: string; children: ReactNode }) {
  // A link cannot be disabled, so a disabled control is always a button.
  if (to !== undefined && !isDisabled) {
    return (
      <Link
        to={to}
        className={cx(BASE, LINK_STATES, className)}
        aria-label={ariaLabel}
        onClick={onPress === undefined ? undefined : () => { onPress() }}
      >
        {children}
      </Link>
    )
  }
  return (
    <Button
      type={type}
      className={cx(BASE, BUTTON_STATES, className)}
      aria-label={ariaLabel}
      isDisabled={isDisabled}
      onPress={onPress === undefined ? undefined : () => { onPress() }}
    >
      {children}
    </Button>
  )
}
