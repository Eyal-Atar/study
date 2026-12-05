import type { ReactNode } from 'react'
import { useSurface } from '../wn'
import { cx, SURFACES, TEXT } from '../wn/surfaces'

// One quiet line above the bottom row of a screen: no network, or an action that did not go through.
// A status, so a screen reader hears it when it appears. Its colour is the secondary text of the
// surface it sits on, read from the kit's table like every other colour.
export function StatusLine({ children, offline = false }: { children: ReactNode; offline?: boolean }) {
  const { muted } = SURFACES[useSurface()]
  return (
    // data-offline-notice: the mark the screenshot machine waits for after it cuts the network.
    <p role="status" className={cx('px-1 text-wn-small', TEXT[muted])} {...(offline ? { 'data-offline-notice': '' } : {})}>
      {children}
    </p>
  )
}
