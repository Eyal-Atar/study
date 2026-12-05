import { CircleAlert, CircleCheck, X, type IconType } from './icons'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as AriaToastContent,
  UNSTABLE_ToastQueue as ToastQueue,
  UNSTABLE_ToastRegion as AriaToastRegion,
  Text,
} from 'react-aria-components'
import { en } from '../i18n/en'
import { Button } from './Button'
import { IconButton } from './IconButton'
import { useModalOpen } from './modalOpen'
import { cx, FOCUS_RING, ICON_STROKE } from './styles'
import { DEFAULT_TIMEOUT_MS, ToastContext, UNDO_TIMEOUT_MS, useToastContext, type Content, type ToastApi } from './useToast'

// The one wrapper of React Aria's toast (still UNSTABLE_ in 1.22): the rest of the app uses
// useToast() and <ToastRegion />, so an API change there touches this file only.

export function ToastProvider({ children }: { children: ReactNode }) {
  const [queue] = useState(() => new ToastQueue<Content>({ maxVisibleToasts: 3 }))
  const value = useMemo(() => {
    const api: ToastApi = {
      show: (options) => {
        const content: Content = { options, acted: { current: false } }
        const timeout = options.timeoutMs ?? (options.action === undefined ? DEFAULT_TIMEOUT_MS : UNDO_TIMEOUT_MS)
        return queue.add(content, {
          timeout,
          onClose: () => {
            if (!content.acted.current) options.onExpire?.()
          },
        })
      },
      close: (key) => {
        queue.close(key)
      },
    }
    return { api, queue }
  }, [queue])
  return <ToastContext value={value}>{children}</ToastContext>
}

// Every toast is dark, like the toast of the prototype: on-inverse text on inverse, whatever its
// tone. The state is carried by an icon in a light colour of the state (inverse-success,
// inverse-danger, both checked pairs on inverse), never by colour alone (design language 2); an
// info toast has no icon.
const TONES: Record<NonNullable<Content['options']['tone']>, { icon: IconType | null; iconColor: string }> = {
  info: { icon: null, iconColor: '' },
  success: { icon: CircleCheck, iconColor: 'text-inverse-success' },
  error: { icon: CircleAlert, iconColor: 'text-inverse-danger' },
}

// Sits once in the app shell, at the bottom of the screen. Below lg the bottom navigation bar of
// the shell (and, on a phone, the onboarding action bar) is fixed at the bottom, so there the
// toasts sit above it (6rem plus the safe area the bars also add); from lg up, where the navigation
// is in the top bar and nothing is fixed at the bottom, 1rem.
// lifted (S40): on the screens with Archi's anchor, who stands 56px tall on the bottom bar, the
// stack sits above him too: --spacing-anchor-clear (index.css), the bar, his height and half a rem of air. From
// lg he is in the corner and the stack is in the middle, so nothing changes there. The onboarding
// and the focus screen have no anchor and keep the 6rem.
// z-[60], one layer above the scrim of a Dialog (z-50): an undo toast that is on the screen when a
// dialog opens stays visible and pressable instead of ending under the scrim. The scale has no
// step for it, hence the arbitrary value.
// While a modal Dialog is open (a sheet, on a phone, covers the bottom half), the stack sits at the
// top of the screen instead, inside the safe area, so it never covers the sheet's body; nothing else
// about the toasts changes, and Undo stays pressable (S33 fix wave 4).
// At the top it also says how far down it reaches (S29, bug 17): --toast-reserve on the root, the
// bottom edge of the stack plus 8px of air, which the height limit of a sheet leaves free (Dialog.tsx).
// At the usual size that is less than the 15% a full sheet leaves anyway and nothing moves; with large
// text the toast is taller, and the sheet gives way instead of having its title covered. The value
// follows the size of the stack (a second toast, a longer text) and is removed when the stack goes
// back down or empties.
// A toast wraps (same bug): the icon and the text are one box that asks for 8rem before it shares a
// line, and Undo and the close button are a group at the end side. At the usual size all of it is one
// line on a phone of 360px and up; with large text the buttons drop to a second line, where before
// they left the text a column one word wide.
// A toast floats, so it is one of the few things with the shadow. It has no border: the dark is
// its edge on any background. React Aria's toast (1.22) has no data-entering state, so it enters by
// @starting-style (S41): 8px up and a fade in --duration-slow, only where motion is welcome. A
// browser without it shows the toast at once. It has no exit.
const TOAST_RESERVE = '--toast-reserve'
const RESERVE_AIR_PX = 8

// label and closeLabel: the region's name and the close button's, by default the old dictionary's
// English; the daily frame passes the words of the new dictionary, in the user's language, and the kit's
// font as a className (W04 Task 15). React Aria draws the region in a portal on <body>, so a wrapper
// around it would not reach it.
// placement 'under-top-bar' (the daily frame): the stack rests just under the top row of the daily
// screens (its 44px buttons and the 1.75rem above them, plus air: 5rem), over the top of the card or the
// title, where nothing is pressed; at the bottom it would cover the main button or the row under it.
// While a modal Dialog is open it moves to the top like any other stack.
export function ToastRegion({
  lifted = false,
  label = en.common.notifications,
  closeLabel = en.common.close,
  className,
  placement = 'bottom',
}: {
  lifted?: boolean
  label?: string
  closeLabel?: string
  className?: string
  placement?: 'bottom' | 'under-top-bar'
}) {
  const { queue } = useToastContext()
  const top = useModalOpen()
  // A state and not a ref: React Aria renders the region only while there is a toast.
  const [region, setRegion] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!top || region === null || typeof ResizeObserver === 'undefined') return
    const root = document.documentElement
    const write = () => {
      root.style.setProperty(TOAST_RESERVE, `${String(Math.ceil(region.getBoundingClientRect().bottom) + RESERVE_AIR_PX)}px`)
    }
    write()
    const observer = new ResizeObserver(write)
    observer.observe(region)
    return () => {
      observer.disconnect()
      root.style.removeProperty(TOAST_RESERVE)
    }
  }, [top, region])
  const underTopBar = placement === 'under-top-bar'
  const rest = underTopBar
    ? 'top-[calc(env(safe-area-inset-top)+5rem)]'
    : lifted
      ? 'bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))] lg:bottom-4'
      : 'bottom-[calc(env(safe-area-inset-bottom)+6rem)] lg:bottom-4'
  return (
    <AriaToastRegion
      ref={setRegion}
      queue={queue}
      aria-label={label}
      data-placement={top ? 'top' : underTopBar ? 'under-top-bar' : 'bottom'}
      className={cx(
        // no ring: the region is a landmark for the queue, not a control; each toast button has its ring.
        'fixed inset-x-4 z-[60] mx-auto flex max-w-md flex-col gap-2 outline-none',
        top ? 'top-[calc(env(safe-area-inset-top)+1rem)]' : rest,
        className,
      )}
    >
      {({ toast }) => {
        const { options } = toast.content
        const tone = TONES[options.tone ?? 'info']
        const Icon = tone.icon
        return (
          <AriaToast
            toast={toast}
            className={cx('flex min-h-14 flex-wrap items-center gap-x-2 rounded-button bg-inverse px-4 py-2 text-on-inverse shadow-overlay motion-safe:transition-[opacity,translate] motion-safe:duration-(--duration-slow) motion-safe:starting:opacity-0 motion-safe:starting:translate-y-2', FOCUS_RING)}
          >
            <div className="flex min-w-0 flex-1 basis-32 items-center gap-2">
              {Icon === null ? null : (
                <Icon aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className={cx('shrink-0', tone.iconColor)} />
              )}
              <AriaToastContent className="min-w-0 flex-1">
                <Text slot="title" className="text-small break-words">
                  {options.text}
                </Text>
              </AriaToastContent>
            </div>
            <div className="ms-auto flex items-center gap-2">
              {options.action === undefined ? null : (
                <Button
                  variant="inverse"
                  onPress={() => {
                    toast.content.acted.current = true
                    options.action?.onAction()
                    queue.close(toast.key)
                  }}
                >
                  {options.action.label}
                </Button>
              )}
              {/* slot="close": React Aria's toast wires the press to closing this toast. The negative
                  margin lets the 44px target sit in the padding of the toast. */}
              <IconButton slot="close" variant="inverse" aria-label={closeLabel} className="-me-2">
                <X aria-hidden="true" size={18} strokeWidth={ICON_STROKE} />
              </IconButton>
            </div>
          </AriaToast>
        )
      }}
    </AriaToastRegion>
  )
}
