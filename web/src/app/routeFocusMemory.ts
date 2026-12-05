import { createContext } from 'react'

// The pathname the focus was last decided for (useRouteFocus). claim(pathname) is true once per new
// pathname: the caller decides the focus for it; false for the one already decided.
export interface RouteFocusMemory {
  claim: (pathname: string) => boolean
}

// Starts at the first pathname, so the first render (and the second run of an effect under StrictMode)
// claims nothing.
export function createRouteFocusMemory(first: string): RouteFocusMemory {
  let handled = first
  return {
    claim: (pathname) => {
      if (pathname === handled) return false
      handled = pathname
      return true
    },
  }
}

// The memory kept above both frames (W04 Task 15 review), by RouteFocusScope. The daily frame and the old
// shell are siblings, so a move from one to the other mounts a new frame; with a memory of its own, the
// new frame would take the destination for a first render and leave the focus on <body>, the pressed
// link being gone with the old frame.
export const RouteFocusMemoryContext = createContext<RouteFocusMemory | null>(null)
