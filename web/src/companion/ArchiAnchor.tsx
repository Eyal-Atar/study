import { useEffect, useState } from 'react'
import { Button } from 'react-aria-components'
import { Archie } from '../archie/Archie'
import { hasGreeted, markGreeted } from '../archie/greeting'
import { en } from '../i18n/en'
import { cx, FOCUS_RING } from '../ui/styles'

/*
  Archi's anchor (S40, decisions 1 to 5): he stands in the same corner of every signed-in screen,
  and one press opens his sheet. Only the button; ArchiCompanion decides what it opens.

  He is the picture itself, with nothing drawn around him: the avatar's own mask fades his shoulders
  into whatever is behind, so he reads as standing on the screen in both themes, and a circle or a
  card behind him would turn him into one more control of the bar. The only thing the button draws
  is the shared focus ring, for the keyboard.

  The place: at the end side, where the thumb is and where nothing else of the shell sits.
  - On a phone he stands on the top edge of the bottom navigation, 57px up (its 56px and its 1px top
    border), in the row of the calendar's tasks bar, which ends before him (TasksSheet). The safe
    area of a phone held sideways pushes him in from the edge, never under the notch.
  - From lg there is no bottom bar: he stands on the bottom edge of the window, 72px, 24px in from
    the side, lifted 4px so the focus ring (a 2px gap and a 2px line) is inside the window.
  z-30: under the navigation (z-40), under the scrim of a sheet (z-50) and under a toast (z-[60]),
  so a sheet covers him and a toast is never behind him. Keyboard-focused he rises to z-50, above the
  navigation, so the lower arc of the ring is not hidden under it; no sheet is open then (a sheet
  holds the focus), and a toast stays above him.

  S41: he breathes while he waits, and tilts his head once for each load of the app. Both are Archie's own (archie/), asked for by a prop: this file holds no motion.
*/
export function ArchiAnchor({ onPress }: { onPress: () => void }) {
  // Read once, pure; marked in an effect, so StrictMode's second render reads the same answer.
  const [greets] = useState(() => !hasGreeted())
  useEffect(() => {
    markGreeted()
  }, [])
  return (
    <Button
      aria-label={en.companion.anchor}
      aria-haspopup="dialog"
      data-archi-anchor=""
      onPress={onPress}
      className={cx(
        'fixed z-30 data-[focus-visible]:z-50 end-[max(0.5rem,env(safe-area-inset-right))] bottom-[calc(var(--spacing-bottombar)+1px+env(safe-area-inset-bottom))] size-14 cursor-pointer rounded-full lg:end-6 lg:bottom-1 lg:size-[72px]',
        FOCUS_RING,
      )}
    >
      <Archie mood="joy" size="avatar" decorative eager breathes entrance={greets ? 'wave' : undefined} className="size-14 lg:size-[72px]" />
    </Button>
  )
}
