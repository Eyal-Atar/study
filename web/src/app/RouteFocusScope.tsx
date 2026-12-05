import { useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { createRouteFocusMemory, RouteFocusMemoryContext } from './routeFocusMemory'

// The layout route between the onboarding gate and the two frames that holds the memory of the route
// focus (routeFocusMemory.ts), shared by the useRouteFocus of both. It mounts with the first pathname the
// frames will show, so a first load still moves nothing.
export function RouteFocusScope() {
  const { pathname } = useLocation()
  const [memory] = useState(() => createRouteFocusMemory(pathname))
  return (
    <RouteFocusMemoryContext value={memory}>
      <Outlet />
    </RouteFocusMemoryContext>
  )
}
