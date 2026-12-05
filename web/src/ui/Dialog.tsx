import { X } from './icons'
import { useEffect, useId, type ReactNode } from 'react'
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from 'react-aria-components'
import { en } from '../i18n/en'
import { IconButton } from './IconButton'
import { holdModal } from './modalOpen'
import { cx, ICON_STROKE } from './styles'

export interface DialogProps {
  title: ReactNode
  description?: string | undefined
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  // alertdialog: something the user must answer; it does not close on an outside press.
  role?: 'dialog' | 'alertdialog'
  // Whether an outside press closes it, and whether it has a close button.
  // Default: true for 'dialog', false for 'alertdialog'. Escape closes it either way.
  isDismissable?: boolean | undefined
  // Blocks Escape too: while a save or a delete is on its way, so the dialog cannot close under it.
  isKeyboardDismissDisabled?: boolean | undefined
  // Makes the dialog a form: the children and the footer sit in a <form>, so Enter in a field
  // submits, and the primary button of the footer is <Button type="submit">. The page is never
  // reloaded. Without it there is no form, and the buttons act through onPress.
  onSubmit?: (() => void) | undefined
  children?: ReactNode
  // The actions row: the primary Button first (it sits at the start side and grows, with
  // className="flex-1"), then the others.
  footer?: ReactNode
  // A picture (Archi) standing on the top edge of the sheet at the start side, outside the box
  // that scrolls, so it is never cut by it. Decorative: hidden from assistive technology.
  figure?: ReactNode
  // Where the title sits. center: the celebration sheets only (S56). The close button keeps its
  // place at the end, and a spacer as wide as it balances the start side, so the title is centred
  // on the sheet.
  titleAlign?: 'start' | 'center' | undefined
  // Fixes the language and direction of the sheet itself, for an old English dialog that must not
  // flip while it fades out after the page went back to another language.
  fixedEnglish?: boolean | undefined
}

// The gap between the parts of the dialog. The form (when there is one) repeats it, so the layout
// is the same with and without onSubmit.
const COLUMN = 'flex flex-col gap-4'

// The scrim: the scrim token at --scrim-opacity (35% by day, 60% in the evening), the one sanctioned
// opacity modifier. Not ink: in the evening ink is light, and the backdrop must stay dark. It only
// fades (design language 7).
// Its height is the visual viewport, which React Aria writes on this element as
// --visual-viewport-height, and not the whole screen (inset-0): when the on-screen keyboard of a
// phone is open, the bottom of the scrim is the top of the keyboard, so the sheet sits above it.
const OVERLAY =
  'fixed inset-x-0 top-0 z-50 flex h-(--visual-viewport-height) items-end justify-center bg-scrim/(--scrim-opacity) md:items-center md:p-4 transition-opacity duration-(--duration-slow) data-[entering]:opacity-0 data-[exiting]:opacity-0'

// One component, two shapes. Below md it is a sheet attached to the bottom, like the sheet of the
// prototype: the larger corners of a sheet on top only, no border, the upward shadow of a sheet, a
// small grab handle, and the safe area of the phone under it. From md it is a centred window that
// floats like a menu: the corners of a card, a line and the shadow of what floats.
// Below md the sheet enters from its whole height under its place, on the spring (S41:
// --duration-spring on --ease-spring, which overshoots by 2%); from md it enters with a fade and 8px
// of movement, 240ms. The exit is the short one in both: 8px and a fade. Tailwind 4 writes
// translate-y-* to the `translate` property, which is why that is the property in transition.
// The skirt (max-md:-mb-6 and a 1.5rem bottom border in the surface colour) hangs under the edge of
// the scrim: at the peak of the overshoot the sheet is up to 2% of its height above its place (about
// 19px for a sheet at the cap on a tall narrow screen, 744x1133), and the skirt fills the gap, so no
// strip of the scrim opens under it. At rest it is off the screen; a border is not scrollable
// space, and the safe area stays inside the box, under the last control.
// The height limit is 85% of the same visual viewport (the variable is inherited from the overlay):
// 85dvh ignores the keyboard, and would push the top of a long sheet off the screen.
// The shape (what the eye sees) and the box that scrolls are one element, unless the dialog has a
// figure: then the shape is the frame the figure stands on, and the box that scrolls is inside it.
// With no figure the skirt is a border of the box that scrolls, so below md its cap grows by the
// skirt (SKIRT_CAP): the part on the screen is still 85% of the visible viewport.
// The element that rises carries data-sheet, so what stands in it can wait for the spring (the hop
// of Archi, archie.css).
const SHAPE =
  'w-full rounded-t-sheet bg-surface shadow-sheet max-md:-mb-6 max-md:border-b-[1.5rem] max-md:border-surface md:max-w-md md:rounded-card md:border md:border-line md:shadow-overlay transition-[translate,opacity] duration-(--duration-spring) ease-(--ease-spring) md:duration-(--duration-slow) md:ease-standard data-[entering]:translate-y-full data-[entering]:opacity-0 md:data-[entering]:translate-y-2 data-[exiting]:translate-y-2 data-[exiting]:opacity-0 data-[exiting]:duration-(--duration-slow) data-[exiting]:ease-standard'
// The limit also leaves free what a toast at the top of the screen takes (S29, bug 17): --toast-reserve
// is where the toast region ends, written on the root by ToastRegion only while it stands at the top
// (toast.tsx), and 0 otherwise. A toast of the usual size ends well inside the 15% a full sheet leaves,
// so the limit is the 85% as before; with large text the toast is taller than that, and the sheet gives
// way for as long as it is there (the box scrolls) instead of having its title covered.
const SCROLLER =
  'max-h-[min(calc(var(--visual-viewport-height)*0.85),calc(var(--visual-viewport-height)_-_var(--toast-reserve,0px)))] overflow-y-auto pb-[env(safe-area-inset-bottom)]'
const SKIRT_CAP =
  'max-md:max-h-[min(calc(var(--visual-viewport-height)*0.85_+_1.5rem),calc(var(--visual-viewport-height)_-_var(--toast-reserve,0px)_+_1.5rem))]'
const MODAL = cx(SCROLLER, SHAPE, SKIRT_CAP)
const FIGURE = 'pointer-events-none absolute bottom-full start-4'

// The handle at the top of the sheet (38x5, the .grab of the prototype). It only draws: the sheet
// is not dragged, it closes with its close button, Escape or a press on the scrim, so the handle is
// hidden from assistive technology, and it is not there on the window of md.
const GRAB = 'mx-auto mt-2.5 h-[5px] w-[38px] rounded-full bg-line md:hidden'

// React Aria's ModalOverlay gives the modal behaviour: the focus moves in, is held inside, and
// returns to what opened the dialog; the page behind is hidden from assistive technology; Escape
// closes. The name is the title (Heading slot="title").
export function Dialog({
  title,
  description,
  isOpen,
  onOpenChange,
  role = 'dialog',
  isDismissable,
  isKeyboardDismissDisabled = false,
  onSubmit,
  children,
  footer,
  figure,
  titleAlign = 'start',
  fixedEnglish = false,
}: DialogProps) {
  const dismissable = isDismissable ?? role === 'dialog'
  // While it is open the toasts move to the top of the screen (toast.tsx), off the sheet's body.
  useEffect(() => (isOpen ? holdModal() : undefined), [isOpen])
  // React Aria links a description by itself only for an alertdialog, so it is linked here for both.
  const descriptionId = useId()
  const body = (
    <>
      {children}
      {footer === undefined || footer === null ? null : <div className="flex flex-wrap gap-2">{footer}</div>}
    </>
  )
  const sheet = (
    <>
      <div aria-hidden="true" data-grab="" className={GRAB} />
      <AriaDialog
        role={role}
        lang={fixedEnglish ? 'en' : undefined}
        dir={fixedEnglish ? 'ltr' : undefined}
        aria-describedby={description === undefined ? undefined : descriptionId}
        // no ring: the dialog itself takes the focus when it opens. It is not a control and Tab
        // cannot reach it; every control inside has its own.
        className={cx(COLUMN, 'p-card outline-none')}
      >
        <div className="flex items-start justify-between gap-2">
          {titleAlign === 'center' && dismissable ? (
            // Same width and negative margins as the close button, so the centre is the sheet's centre.
            <span aria-hidden="true" data-title-spacer="" className="size-11 shrink-0 -ms-2 -mt-2" />
          ) : null}
          {/* Level 2, said here and not left to React Aria's slot: the dialog's title sits under the page's h1, and
              headings inside its content are h3. */}
          <Heading
            slot="title"
            level={2}
            className={cx('min-w-0 break-words text-title font-semibold text-ink', titleAlign === 'center' && 'flex-1 text-center')}
          >
            {title}
          </Heading>
          {dismissable ? (
            // slot="close": React Aria's Dialog wires the press to onOpenChange(false).
            // The negative margins keep the 44px target from pushing the title down and in.
            <IconButton slot="close" aria-label={en.common.close} className="-me-2 -mt-2">
              <X aria-hidden="true" size={18} strokeWidth={ICON_STROKE} />
            </IconButton>
          ) : null}
        </div>
        {description === undefined ? null : (
          <p id={descriptionId} className="text-small text-ink-muted">
            {description}
          </p>
        )}
        {onSubmit === undefined ? (
          body
        ) : (
          <form
            className={COLUMN}
            onSubmit={(event) => {
              // The submit is handled here: the browser must not load a page.
              event.preventDefault()
              onSubmit()
            }}
          >
            {body}
          </form>
        )}
      </AriaDialog>
    </>
  )
  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isDismissable={dismissable}
      isKeyboardDismissDisabled={isKeyboardDismissDisabled}
      className={OVERLAY}
    >
      {figure === undefined ? (
        <Modal data-sheet="" className={MODAL}>
          {sheet}
        </Modal>
      ) : (
        <Modal data-sheet="" className={cx(SHAPE, 'relative')}>
          <div aria-hidden="true" className={FIGURE}>
            {figure}
          </div>
          <div className={cx(SCROLLER, 'rounded-[inherit]')}>{sheet}</div>
        </Modal>
      )}
    </ModalOverlay>
  )
}
