import { useEffect, useState } from 'react'
import { ApiError, errorMessage } from '../api/client'
import { useMe, useUserId } from '../api/me'
import { en } from '../i18n/en'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { ErrorState, LoadingState } from '../ui/states'
import { RadioCards } from '../ui/RadioCards'
import { useToast } from '../ui/useToast'
import { useDeleteSubscription, useRegisterSubscription, useSetLeadMinutes, type LeadMinutes } from './api'
import { currentSubscription, pushSupport, subscribe, toSubscriptionBody } from './push'
import { usePushState } from './pushContext'

type Device = 'checking' | 'off' | 'on' | 'blocked'

// What reminders are on this device, for a summary (the settings' folded section, S58):
// `unavailable` where this device cannot get them (no VAPID key, no Push, iOS not installed).
export type DeviceReminderStatus = Device | 'unavailable'

// The reminder settings (S16): whether this device gets reminders, and how long before a block.
// Self-contained, so S15's settings screen can render it as is (decision 18).
// `cards` (the default) draws its two cards. `bare` draws the same content with no card of its own,
// for a screen that already has the card (the settings screen: a card never sits inside a card).
// `onStatus` tells the caller what reminders are on this device, for a summary.
export function NotificationSettings({
  variant = 'cards',
  onStatus,
}: {
  variant?: 'cards' | 'bare'
  onStatus?: (status: DeviceReminderStatus) => void
}) {
  const { vapidPublicKey } = usePushState()
  // Read once: support does not change while the page is open.
  const [support] = useState(pushSupport)
  const available = vapidPublicKey !== null && support === 'supported'
  useEffect(() => {
    if (!available) onStatus?.('unavailable')
  }, [available, onStatus])
  return (
    <div className={variant === 'bare' ? 'flex flex-col gap-4' : 'space-y-4'}>
      <DeviceReminders variant={variant} vapidPublicKey={vapidPublicKey} support={support} onStatus={onStatus} />
      <LeadTime variant={variant} available={available} />
    </div>
  )
}

// Reminders on this device: a subscription per browser (decision 8), so "Turn off" here leaves the
// other devices on.
function DeviceReminders({
  variant,
  vapidPublicKey,
  support,
  onStatus,
}: {
  variant: 'cards' | 'bare'
  vapidPublicKey: string | null
  support: ReturnType<typeof pushSupport>
  onStatus: ((status: DeviceReminderStatus) => void) | undefined
}) {
  let body
  if (vapidPublicKey === null) {
    body = <p className="text-ink-muted">{en.notifications.notConfigured}</p>
  } else if (support === 'ios_not_installed') {
    body = <IosSteps />
  } else if (support === 'unsupported') {
    body = <p className="text-ink-muted">{en.notifications.unsupported}</p>
  } else {
    body = <Toggle vapidPublicKey={vapidPublicKey} onStatus={onStatus} />
  }

  if (variant === 'bare') {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="text-small font-semibold text-ink">{en.notifications.deviceTitle}</h3>
        {body}
      </div>
    )
  }
  return (
    <Card role="region" title={en.notifications.deviceTitle}>
      {body}
    </Card>
  )
}

// Decision 17: on iOS, Push exists only in the app added from Safari to the home screen.
function IosSteps() {
  return (
    <div className="space-y-2">
      <p className="font-semibold">{en.notifications.iosTitle}</p>
      <ol className="list-decimal space-y-1 ps-5 text-ink-muted">
        {en.notifications.iosSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  )
}

function Blocked() {
  return (
    <div className="space-y-2">
      <p className="font-semibold">{en.notifications.blockedTitle}</p>
      <p className="text-small text-ink-muted">{en.notifications.blockedBrowser}</p>
      <p className="text-small text-ink-muted">{en.notifications.blockedApp}</p>
    </div>
  )
}

function failureText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? errorMessage(error) : fallback
}

// Exported as DeviceReminderToggle for RemindersOffer (S58), so the build screen turns reminders on
// exactly as the settings do. `onEnabled` and `onBlocked` (the student denied the browser's prompt) only
// tell the caller; the toggle behaves the same without them. `onStatus` hears every change of state.
export { Toggle as DeviceReminderToggle }

function Toggle({
  vapidPublicKey,
  onEnabled,
  onBlocked,
  onStatus,
  quiet = false,
}: {
  vapidPublicKey: string
  onEnabled?: () => void
  onBlocked?: () => void
  onStatus?: ((status: DeviceReminderStatus) => void) | undefined
  // No toast on success, for a caller that shows its own line (a failure still toasts).
  quiet?: boolean
}) {
  const userId = useUserId()
  const { known } = usePushState()
  const toast = useToast()
  const { mutateAsync: register } = useRegisterSubscription()
  const { mutateAsync: remove } = useDeleteSubscription()
  const [device, setDevice] = useState<Device>(() => (Notification.permission === 'denied' ? 'blocked' : 'checking'))
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    onStatus?.(device)
  }, [device, onStatus])

  // "On" means the browser holds a subscription and may show notifications. The server side is kept
  // in step by PushSync, so it is not asked here.
  useEffect(() => {
    if (device !== 'checking') return
    let live = true
    currentSubscription().then(
      (sub) => {
        if (live) setDevice(sub !== null && Notification.permission === 'granted' ? 'on' : 'off')
      },
      () => {
        if (live) setDevice('off')
      },
    )
    return () => {
      live = false
    }
  }, [device])

  function enable() {
    setBusy(true)
    // Called before any await: iOS shows the permission prompt only inside the user's gesture.
    const asked = Notification.requestPermission()
    void (async () => {
      try {
        const permission = await asked
        if (permission === 'denied') {
          setDevice('blocked')
          onBlocked?.()
          return
        }
        if (permission !== 'granted') {
          toast.show({ text: en.notifications.notAllowed, tone: 'error' })
          return
        }
        let sub: PushSubscription
        try {
          sub = await subscribe(vapidPublicKey)
        } catch {
          toast.show({ text: en.notifications.enableFailed, tone: 'error' })
          return
        }
        try {
          await register(toSubscriptionBody(sub))
        } catch (error) {
          // The server does not know this subscription, so the browser drops it too: "off" stays true
          // on the next load as well, instead of PushSync silently turning it on.
          await sub.unsubscribe().catch(() => false)
          toast.show({ text: failureText(error, en.notifications.enableFailed), tone: 'error' })
          return
        }
        setDevice('on')
        if (!quiet) toast.show({ text: en.notifications.enabled, tone: 'success' })
        onEnabled?.()
      } finally {
        setBusy(false)
      }
    })()
  }

  function disable() {
    setBusy(true)
    void (async () => {
      try {
        const sub = await currentSubscription()
        if (sub === null) {
          setDevice('off')
          return
        }
        // The id from PushSync or the enable above; without one (the sync failed), the POST is an
        // upsert that answers with the existing row's id.
        const knownSub = userId === null ? undefined : known.get(userId)
        const id =
          knownSub !== undefined && knownSub.endpoint === sub.endpoint
            ? knownSub.id
            : (await register(toSubscriptionBody(sub))).id
        try {
          await remove(id)
        } catch (error) {
          // Already gone on the server (another device's sign-in took the endpoint): nothing to delete.
          if (!(error instanceof ApiError && error.status === 404)) throw error
        }
        await sub.unsubscribe()
        setDevice('off')
        toast.show({ text: en.notifications.disabled, tone: 'success' })
      } catch (error) {
        toast.show({ text: failureText(error, en.notifications.disableFailed), tone: 'error' })
      } finally {
        setBusy(false)
      }
    })()
  }

  if (device === 'blocked') return <Blocked />

  const on = device === 'on'
  const statusText = device === 'checking' ? en.notifications.checking : on ? en.notifications.on : en.notifications.off
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="flex items-center gap-2">
        <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${on ? 'bg-success' : 'bg-line-strong'}`} />
        <span className={on ? 'font-semibold text-success' : 'text-ink-muted'}>{statusText}</span>
      </p>
      {device === 'checking' ? null : on ? (
        <Button variant="secondary" isPending={busy} onPress={disable}>
          {en.notifications.disable}
        </Button>
      ) : (
        <Button isPending={busy} onPress={enable}>
          {en.notifications.enable}
        </Button>
      )}
    </div>
  )
}

const LEAD_OPTIONS = [
  { value: '0', label: en.notifications.lead0 },
  { value: '5', label: en.notifications.lead5 },
  { value: '10', label: en.notifications.lead10 },
  { value: '15', label: en.notifications.lead15 },
] as const

function isLead(value: number): value is LeadMinutes {
  return value === 0 || value === 5 || value === 10 || value === 15
}

// A profile setting (decision 10), so it is shown even where this device cannot get reminders.
// Saved on change; while the PATCH runs the chosen option already shows as chosen.
// Where this device gets no reminders (`available` false) it stays a live choice, since the server
// keeps it for every device, and the sentence under it says it applies on the other ones (S58 S3).
function LeadTime({ variant, available }: { variant: 'cards' | 'bare'; available: boolean }) {
  const hint = available ? en.notifications.leadHint : en.notifications.leadHintOtherDevices
  const me = useMe()
  const toast = useToast()
  const save = useSetLeadMinutes()

  let body
  if (me.data !== undefined) {
    const value = save.isPending ? save.variables : me.data.notify_lead_minutes
    body = (
      <RadioCards
        label={en.notifications.leadLabel}
        options={LEAD_OPTIONS}
        value={String(value)}
        columns="grid-cols-2 sm:grid-cols-4"
        onChange={(next) => {
          const minutes = Number(next)
          if (!isLead(minutes)) return
          save.mutate(minutes, {
            onSuccess: () => toast.show({ text: en.notifications.leadSaved, tone: 'success' }),
            onError: (error) => toast.show({ text: errorMessage(error), tone: 'error' }),
          })
        }}
      />
    )
  } else if (me.isError) {
    body = <ErrorState message={errorMessage(me.error)} onRetry={() => void me.refetch()} />
  } else {
    body = <LoadingState shape="card" rows={1} />
  }

  if (variant === 'bare') {
    return (
      <div className="flex flex-col gap-3 border-t border-line pt-4">
        {body}
        <p className="text-small text-ink-muted">{hint}</p>
      </div>
    )
  }
  return (
    <Card className="space-y-3">
      {body}
      <p className="text-small text-ink-muted">{hint}</p>
    </Card>
  )
}
