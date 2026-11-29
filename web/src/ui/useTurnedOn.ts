import { useState } from 'react'

// True from the render in which `on` turned true by a change, until it turns false. False at the
// first render, whatever `on` is: something that was already done when it was drawn did not just happen.
export function useTurnedOn(on: boolean): boolean {
  const [state, setState] = useState({ on, turned: false })
  if (state.on !== on) setState({ on, turned: on })
  return state.on !== on ? on : state.turned
}
