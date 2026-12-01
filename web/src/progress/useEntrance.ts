import { useEffect, useState } from 'react'

// How long the board counts as entering: every motion of progress.css (delay and duration) ends
// before it. The same length as the sway of the garden (SWAY_MS), so the screen settles as one.
export const ENTRANCE_MS = 1200

// True from the mount until ENTRANCE_MS later, then false for good: a re-render after that (a
// refresh of GET /progress) never plays the entrance again. The same pattern as `opening` in GardenCard.
export function useEntrance(): boolean {
  const [entering, setEntering] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => {
      setEntering(false)
    }, ENTRANCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  return entering
}
