import type { ReactNode } from 'react'
import { MutedText } from '../wn'

// One quiet line above the bottom row of a screen: no network, or an action that did not go through.
// A status, so a screen reader hears it when it appears. Its colour is the secondary text of the
// surface it sits on (MutedText). px-2: it starts where the words of the text button under it start,
// 4px of the row and 4px of the button into the column.
export function StatusLine({ children, offline = false }: { children: ReactNode; offline?: boolean }) {
  return (
    // data-offline-notice: the mark the screenshot machine waits for after it cuts the network.
    <p role="status" className="px-2 text-wn-small" {...(offline ? { 'data-offline-notice': '' } : {})}>
      <MutedText>{children}</MutedText>
    </p>
  )
}
