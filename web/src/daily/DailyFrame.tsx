import { useRef } from 'react'
import { Outlet } from 'react-router'
import { TimezoneSync } from '../app/TimezoneSync'
import { useRouteFocus } from '../app/useRouteFocus'
import { useT } from '../i18n/LocaleProvider'
import { PushSync } from '../notifications/PushSync'
import { OfflineAnnouncer } from '../offline/OfflineAnnouncer'

// The frame of the daily screens (W04): no bar and no navigation, only the services every signed-in
// screen needs, each mounted once. TimezoneSync keeps the profile's timezone in step with the browser,
// PushSync sends this browser's push subscription again, OfflineAnnouncer tells a screen reader once
// that the network is gone, and useRouteFocus moves the focus to the h1 of a screen the user navigated
// to. The two that speak say it in the user's language, from the new dictionary. Each screen draws its
// own <main> (Screen).
// These are services, not screens: the only imports from app/ and notifications/ that daily/ is
// allowed (sourceGuards.test.ts), and only in this file.
export function DailyFrame() {
  const t = useT()
  const content = useRef<HTMLDivElement>(null)
  useRouteFocus(content)
  return (
    <>
      <TimezoneSync text={t.timezone} />
      <PushSync />
      {/* no ring: tabIndex -1 is where the focus goes after a navigation to a screen with no h1; it is not a control. */}
      <div ref={content} tabIndex={-1} className="outline-none">
        <Outlet />
      </div>
      {/* In the kit's font: out of every Screen, it would take the body's old font, and its words, which come
          only when the network goes, would make the browser fetch that font just then. */}
      <div className="font-wn-sans">
        <OfflineAnnouncer text={t.offline.announce} />
      </div>
    </>
  )
}
