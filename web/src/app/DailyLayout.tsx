import { DailyFrame } from '../daily/DailyFrame'
import { ReplanOfferProvider } from '../plan/ReplanOffer'
import { ToastRegion } from '../ui/toast'

// The layout route of the daily screens (W04 Task 15), beside the old AppShell and never inside it. It
// gives the frame what daily/ may not import: the replan offer that the frame's TimezoneSync opens, and
// the one place where toasts show on these screens (the "sent" toast of DoneSender among them). AppShell
// has its own region, and the two are never on the screen together, so a toast shows once.
export function DailyLayout() {
  return (
    <ReplanOfferProvider>
      <DailyFrame />
      <ToastRegion />
    </ReplanOfferProvider>
  )
}
