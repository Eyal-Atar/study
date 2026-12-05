import { DailyFrame } from '../daily/DailyFrame'
import { useT } from '../i18n/LocaleProvider'
import { ReplanOfferProvider } from '../plan/ReplanOffer'
import { ToastRegion } from '../ui/toast'

// The layout route of the daily screens (W04 Task 15), beside the old AppShell and never inside it. It
// gives the frame what daily/ may not import: the replan offer that the frame's TimezoneSync opens, and
// the one place where toasts show on these screens (the "sent" toast of DoneSender among them). AppShell
// has its own region, and the two are never on the screen together, so a toast shows once.
// The region is named in the user's language, and is in the kit's font: out of every Screen it would take
// the body's old font, and the first toast would make the browser fetch that font just then. It rests under
// the top row of the screens, where it covers no button (ui/toast.tsx).
// The replan offer is still the old English dialog; ReplanOfferProvider locks the page to English and LTR
// while it is open.
export function DailyLayout() {
  const t = useT()
  return (
    <ReplanOfferProvider>
      <DailyFrame />
      <ToastRegion label={t.toast.region} closeLabel={t.toast.close} className="font-wn-sans" placement="under-top-bar" />
    </ReplanOfferProvider>
  )
}
