import { useEffect, useState } from 'react'
import { en } from '../i18n/en'
import { Card } from '../ui/Card'
import { DeviceReminderToggle } from './NotificationSettings'
import { currentSubscription, pushSupport } from './push'
import { usePushState } from './pushContext'

type Offer = 'checking' | 'none' | 'offer' | 'enabled'

// Before the browser is asked, whether there is anything to offer: reminders set up on this site,
// Push in this browser, notifications not blocked, and no subscription already on this device.
function initialOffer(vapidPublicKey: string | null): Offer {
  if (vapidPublicKey === null || pushSupport() !== 'supported') return 'none'
  // Blocked: turning on would only explain how to unblock it, which belongs to the settings.
  return Notification.permission === 'denied' ? 'none' : 'checking'
}

// One thing to do while the plan is building (S58, O1): turn on reminders on this device. The build
// screen only asks whether there is anything to offer; everything that knows about Push stays here.
// Nothing to offer, or still checking: nothing is drawn, so the screen keeps no empty space.
export function RemindersOffer() {
  const { vapidPublicKey } = usePushState()
  const [offer, setOffer] = useState<Offer>(() => initialOffer(vapidPublicKey))

  useEffect(() => {
    if (offer !== 'checking') return
    let live = true
    currentSubscription().then(
      (sub) => {
        if (live) setOffer(sub !== null && Notification.permission === 'granted' ? 'none' : 'offer')
      },
      () => {
        if (live) setOffer('offer')
      },
    )
    return () => {
      live = false
    }
  }, [offer])

  if (offer === 'none' || offer === 'checking' || vapidPublicKey === null) return null
  return (
    <Card data-part="reminders-offer" className="mt-2">
      {offer === 'enabled' ? (
        <p role="status" className="text-body text-ink">
          {en.building.remindersOn}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-body text-ink">{en.building.remindWhileWaiting}</p>
          <DeviceReminderToggle
            vapidPublicKey={vapidPublicKey}
            // The card's own status line says it, so no toast says it twice.
            quiet
            onEnabled={() => {
              setOffer('enabled')
            }}
            // Denied at the prompt: the unblocking steps belong to the settings, so the offer simply goes.
            onBlocked={() => {
              setOffer('none')
            }}
          />
        </div>
      )}
    </Card>
  )
}
