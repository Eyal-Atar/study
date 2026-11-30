// A date or time field is a row of small segments (React Aria needs them as separate spinbuttons for
// screen readers and the keyboard), inside a 44px box. A press anywhere in the box that is not a
// segment or a button is meant for the field, so it goes to the first empty segment, or to the first
// one when none is empty (S58, 30.11.2026).

const SEGMENT = '[role=spinbutton]'

export function firstSegmentToFocus(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>(`${SEGMENT}[data-placeholder]`) ?? root.querySelector<HTMLElement>(SEGMENT)
}

// For onPointerUp of the Group (or of the DateInput, where there is no Group).
export function focusFirstEmptySegment(event: { target: EventTarget; currentTarget: HTMLElement }): void {
  const target = event.target
  if (!(target instanceof Element) || target.closest(`${SEGMENT}, button`) !== null) return
  firstSegmentToFocus(event.currentTarget)?.focus()
}
