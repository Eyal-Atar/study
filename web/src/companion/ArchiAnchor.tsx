import { Button } from 'react-aria-components'
import { Archie } from '../archie/Archie'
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
  - On a phone he stands on the top edge of the bottom navigation, 56px, in the row of the
    calendar's tasks bar, which ends before him (TasksSheet). The safe area of a phone held sideways
    pushes him in from the edge, never under the notch.
  - From lg there is no bottom bar: he stands on the bottom edge of the window, 72px, 24px in from
    the side.
  z-30: under the navigation (z-40), under the scrim of a sheet (z-50) and under a toast (z-[60]),
  so a sheet covers him and a toast is never behind him.

  Where S41 joins: his waiting animation will live in Archie.tsx, for the avatar size. This file
  does not change for it.
*/
export function ArchiAnchor({ onPress }: { onPress: () => void }) {
  return (
    <Button
      aria-label={en.companion.anchor}
      aria-haspopup="dialog"
      data-archi-anchor=""
      onPress={onPress}
      className={cx(
        'fixed z-30 end-[max(0.5rem,env(safe-area-inset-right))] bottom-[calc(var(--spacing-bottombar)+env(safe-area-inset-bottom))] size-14 cursor-pointer rounded-full lg:end-6 lg:bottom-0 lg:size-[72px]',
        FOCUS_RING,
      )}
    >
      <Archie mood="joy" size="avatar" decorative eager className="size-14 lg:size-[72px]" />
    </Button>
  )
}
