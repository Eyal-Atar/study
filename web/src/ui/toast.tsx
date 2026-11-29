import { CircleAlert, CircleCheck, X, type IconType } from './icons'
import { useMemo, useState, type ReactNode } from 'react'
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
// stack sits above him too: 7.5rem, the 3.5rem of the bar, his 3.5rem and half a rem of air. From
// lg he is in the corner and the stack is in the middle, so nothing changes there. The onboarding
// and the focus screen have no anchor and keep the 6rem.
// z-[60], one layer above the scrim of a Dialog (z-50): an undo toast that is on the screen when a
// dialog opens stays visible and pressable instead of ending under the scrim. The scale has no
// step for it, hence the arbitrary value.
// While a modal Dialog is open (a sheet, on a phone, covers the bottom half), the stack sits at the
// top of the screen instead, inside the safe area, so it never covers the sheet's body; nothing else
// about the toasts changes, and Undo stays pressable (S33 fix wave 4).
// A toast floats, so it is one of the few things with the shadow. It has no border: the dark is
// its edge on any background. React Aria's toast (1.22) has no data-entering state, so it enters by
// @starting-style (S41): 8px up and a fade in --duration-slow, only where motion is welcome. A
// browser without it shows the toast at once. It has no exit.
export function ToastRegion({ lifted = false }: { lifted?: boolean }) {
  const { queue } = useToastContext()
  const top = useModalOpen()
  const bottom = lifted ? 'bottom-[calc(env(safe-area-inset-bottom)+7.5rem)] lg:bottom-4' : 'bottom-[calc(env(safe-area-inset-bottom)+6rem)] lg:bottom-4'
  return (
    <AriaToastRegion
      queue={queue}
      aria-label={en.common.notifications}
      data-placement={top ? 'top' : 'bottom'}
      className={cx(
        'fixed inset-x-4 z-[60] mx-auto flex max-w-md flex-col gap-2 outline-none',
        top ? 'top-[calc(env(safe-area-inset-top)+1rem)]' : bottom,
      )}
    >
      {({ toast }) => {
        const { options } = toast.content
        const tone = TONES[options.tone ?? 'info']
        const Icon = tone.icon
        return (
          <AriaToast
            toast={toast}
            className={cx('flex min-h-14 items-center gap-2 rounded-button bg-inverse px-4 py-2 text-on-inverse shadow-overlay motion-safe:transition-[opacity,translate] motion-safe:duration-(--duration-slow) motion-safe:starting:opacity-0 motion-safe:starting:translate-y-2', FOCUS_RING)}
          >
            {Icon === null ? null : (
              <Icon aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className={cx('shrink-0', tone.iconColor)} />
            )}
            <AriaToastContent className="min-w-0 flex-1">
              <Text slot="title" className="text-small break-words">
                {options.text}
              </Text>
            </AriaToastContent>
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
            <IconButton slot="close" variant="inverse" aria-label={en.common.close} className="-me-2">
              <X aria-hidden="true" size={18} strokeWidth={ICON_STROKE} />
            </IconButton>
          </AriaToast>
        )
      }}
    </AriaToastRegion>
  )
}
