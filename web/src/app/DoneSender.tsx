import { Outlet } from 'react-router'
import { PendingDoneSync } from '../daily/PendingDoneSync'
import { useT } from '../i18n/LocaleProvider'
import { useToast } from '../ui/useToast'

// Mounts the sender of the Done presses kept offline (W04 Task 9b) once, above both frames (AppShell
// and DailyFrame), so a press made without a network reaches the server whichever frame is showing.
// daily/ may not import the toast or the old dictionary, so the sentence is made here: the sender
// only says how many went.
export function DoneSender() {
  const t = useT()
  const toast = useToast()
  return (
    <>
      <PendingDoneSync
        onSent={(count) => {
          toast.show({ text: t.offline.doneSent(count), tone: 'success' })
        }}
      />
      <Outlet />
    </>
  )
}
