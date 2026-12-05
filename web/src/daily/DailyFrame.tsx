import { useRef } from 'react'
import { Outlet } from 'react-router'
import { TimezoneSync } from '../app/TimezoneSync'
import { useRouteFocus } from '../app/useRouteFocus'
import { PushSync } from '../notifications/PushSync'
import { OfflineAnnouncer } from '../offline/OfflineAnnouncer'

// The frame of the daily screens (W04): no bar and no navigation, only the services every signed-in
// screen needs. TimezoneSync keeps the profile's timezone in step with the browser, PushSync sends
// this browser's push subscription again, OfflineAnnouncer tells a screen reader once that the
// network is gone, and useRouteFocus moves the focus to the h1 of a screen the user navigated to.
// These are services, not screens: the only imports from app/ and notifications/ that daily/ is
// allowed (sourceGuards.test.ts), and only in this file.
export function DailyFrame() {
  const content = useRef<HTMLDivElement>(null)
  useRouteFocus(content)
  return (
    <>
      <TimezoneSync />
      <PushSync />
      {/* no ring: tabIndex -1 is where the focus goes after a navigation to a screen with no h1; it is not a control. */}
      <div ref={content} tabIndex={-1} className="outline-none">
        <Outlet />
      </div>
      <OfflineAnnouncer />
    </>
  )
}
