import { useEffect, useRef } from 'react'
import { useMe, useUserId } from '../api/me'
import { en } from '../i18n/en'
import { useReadOnly } from '../offline/useReadOnly'
import { useUpdateMe } from '../onboarding/api'
import { useReplanOffer } from '../plan/replanOfferContext'
import { useToast } from '../ui/useToast'

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return undefined
  }
}

// The words of the toast. The old shell keeps them English (LEGACY_TEXT); the daily frame passes its own,
// in the user's language (W04 Task 15). The offer itself is the old dialog (plan/ReplanOffer), so the
// reason it shows stays English with it.
export interface TimezoneText {
  changed: string
  showChange: string
}

const LEGACY_TEXT: TimezoneText = { changed: en.replan.timezoneChanged, showChange: en.replan.showChange }

// Spec 7.3: the browser reports its timezone, and the profile follows it. Renders nothing.
// One PATCH /me per user and zone while the app is open (a failed one is not retried, so a server that
// rejects the zone never loops). A changed zone moves the study windows, so a user with a plan gets
// the offer to replan; during the onboarding there is no plan yet, so no offer.
// Read only (S38) it waits: nothing is sent and nothing is noted as sent, so the PATCH goes out once
// the network is back.
export function TimezoneSync({ text = LEGACY_TEXT }: { text?: TimezoneText }) {
  const me = useMe()
  const userId = useUserId()
  const { mutate: updateMe } = useUpdateMe()
  const toast = useToast()
  const { offer } = useReplanOffer()
  const sent = useRef<string | null>(null)
  const readOnly = useReadOnly()
  // Read when the answer comes, so a new object on each render of the frame does not run the effect again.
  const words = useRef(text)
  useEffect(() => {
    words.current = text
  }, [text])

  const profileZone = me.data?.timezone
  const completed = me.data?.onboarding_completed_at
  useEffect(() => {
    if (readOnly || userId === null || profileZone === undefined) return
    const zone = browserTimeZone()
    if (zone === undefined || zone === '' || zone === profileZone) return
    const key = `${userId}:${zone}`
    if (sent.current === key) return
    sent.current = key
    updateMe(
      { timezone: zone },
      {
        onSuccess: (answer) => {
          if (!answer.plan_affected || completed === null || completed === undefined) return
          toast.show({
            text: words.current.changed,
            action: {
              label: words.current.showChange,
              onAction: () => {
                offer(en.replan.timezoneReason)
              },
            },
          })
        },
      },
    )
  }, [readOnly, userId, profileZone, completed, updateMe, toast, offer])

  return null
}
