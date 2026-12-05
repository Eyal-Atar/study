import type { ComponentProps, ReactNode } from 'react'
import { Button, Link } from 'react-aria-components'
import { Link as RouterLink } from 'react-router'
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
// React Aria marks the press itself (data-pressed), on a button and on a link alike. CSS :active is
// not used: iOS Safari does not show it on a touch.
const PRESSED = 'data-[pressed]:opacity-85'
const DISABLED = 'data-[disabled]:opacity-40 data-[disabled]:cursor-not-allowed'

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
      // React Aria gives the link its press state and focus ring; the <a> itself is drawn by the
      // router's Link, which moves inside the app with no page load.
      <Link
        href={to}
        className={cx(BASE, PRESSED, className)}
        aria-label={ariaLabel}
        onPress={onPress === undefined ? undefined : () => { onPress() }}
        render={(props) => <RouterLink {...(props as ComponentProps<'a'>)} to={to} />}
      >
        {children}
      </Link>
    )
  }
  return (
    <Button
      type={type}
      className={cx(BASE, PRESSED, DISABLED, className)}
      aria-label={ariaLabel}
      isDisabled={isDisabled}
      onPress={onPress === undefined ? undefined : () => { onPress() }}
    >
      {children}
    </Button>
  )
}
