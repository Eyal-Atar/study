import { useId } from 'react'
import { Button } from 'react-aria-components'
import { en } from '../i18n/en'
import { ChevronRight, type IconType } from './icons'
import { cx, FOCUS_RING, ICON_STROKE } from './styles'

export interface ActionCardProps {
  icon: IconType
  title: string
  description?: string | undefined
  onPress: () => void
  isDisabled?: boolean | undefined
  // The action is running: the card stays, does not react, and says so to a screen reader.
  isPending?: boolean | undefined
  // Takes the focus as it mounts: for the card a sheet returns to after one of its views.
  autoFocus?: boolean | undefined
}

// One choice of a sheet, a row that starts an action (the .opt of the prototype): an icon tile, a
// semibold title, an optional line under it, and a chevron at the end. aria-labelledby (the title) overrides
// the content as the name, so while pending it also lists the sr-only loading span: that is what makes a
// screen reader say it is loading.
// The button is laid over the whole card and holds no visible text (S29 Task 3): what the card shows is drawn
// beside it, hidden from assistive technology, and reaches it as the button's name (the title) and description.
// Inside the button the description would be visible text that the name leaves out (axe
// label-content-name-mismatch). The card takes the hover and disabled fills from the button (has-[...]), since
// the button lies on top and a fill of its own would cover the text.
export function ActionCard({ icon: Icon, title, description, onPress, isDisabled, isPending, autoFocus }: ActionCardProps) {
  const titleId = useId()
  const descriptionId = useId()
  const loadingId = useId()
  return (
    <div
      data-action-card=""
      className={cx(
        'relative flex min-h-touch w-full items-center gap-3 rounded-control border border-line bg-field p-3 text-start',
        'has-[[data-hovered]]:bg-surface-muted has-[[data-disabled]]:bg-surface-muted has-[[data-disabled]]:text-ink-muted',
      )}
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface-muted">
        <Icon size={20} strokeWidth={ICON_STROKE} />
      </span>
      <span aria-hidden="true" className="flex min-w-0 flex-col">
        <span id={titleId} className="font-semibold">{title}</span>
        {description === undefined ? null : (
          <span id={descriptionId} className="text-small text-ink-muted">
            {description}
          </span>
        )}
      </span>
      <ChevronRight aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className="ms-auto shrink-0 text-ink-muted" />
      <Button
        onPress={onPress}
        isDisabled={isDisabled ?? false}
        isPending={isPending ?? false}
        autoFocus={autoFocus ?? false}
        aria-labelledby={isPending ? `${titleId} ${loadingId}` : titleId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        className={cx(
          'absolute inset-0 cursor-pointer rounded-control data-[disabled]:cursor-not-allowed data-[pending]:cursor-progress',
          FOCUS_RING,
        )}
      >
        {isPending ? <span id={loadingId} className="sr-only">
            {en.common.loading}
          </span> : null}
      </Button>
    </div>
  )
}
