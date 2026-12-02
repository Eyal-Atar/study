import { type FocusEvent, type KeyboardEvent, useRef } from 'react'
import { ToggleButton, ToggleButtonGroup, useLocale, type Key } from 'react-aria-components'
import { cx, FOCUS_RING } from './styles'

export interface SegmentedControlProps<T extends string> {
  // The name of the group says what is being switched: "Day view".
  'aria-label': string
  options: readonly { id: T; label: string }[]
  value: T
  // Called with the id of the option that was asked for. The control is controlled: it shows
  // `value`, so a press on the chosen option calls nothing.
  onChange: (value: T) => void
}

// The colours of one option. They are chosen here from React Aria's render state and not with
// data-[…] variants: Tailwind orders those by the name of the attribute and not by the order of
// the classes, so "selected" could not reliably win over "hovered" (design language 5.8).
// The border is always there, transparent while not chosen, so choosing does not move the label.
function optionColors(isSelected: boolean, isHovered: boolean): string {
  // The .seg of the prototype: the chosen option is a raised piece of surface on the track, in ink.
  // The shadow alone is too faint to carry the choice (WCAG 1.4.11), so it also has the line-strong
  // border, which is 3:1 on the track.
  if (isSelected) return 'border-line-strong bg-surface text-ink shadow-raised'
  return cx('border-transparent', isHovered ? 'text-ink' : 'text-ink-muted')
}

// A switch between two or three views of the same content ("List" / "Timeline"). Each option acts at
// once and changes what is shown below it; a choice that is a value of a form is RadioCards.
// React Aria's ToggleButtonGroup with a single selection renders a radiogroup of radios, and it never
// becomes empty, since one of the views is always the one on screen.
// The keyboard is the ARIA radio pattern (S29 decision 10), not React Aria's toolbar: one Tab stop, on
// the chosen option; an arrow chooses the next or previous option at once and takes the focus with it,
// wrapping from one end to the other (right or down is next, left or up is previous). Space or Enter
// still chooses the focused option.
export function SegmentedControl<T extends string>({
  'aria-label': label,
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  function choose(keys: Set<Key>) {
    // The ids of the options are the keys, so the key that comes back is one of them.
    const next = options.find((option) => keys.has(option.id))
    if (next !== undefined && next.id !== value) onChange(next.id)
  }

  const { direction } = useLocale()
  const groupRef = useRef<HTMLDivElement>(null)

  // Runs in the capture phase on a wrapper, before the toolbar handler of the group, which would
  // only move the focus, without wrapping and without up and down.
  function onArrow(event: KeyboardEvent<HTMLDivElement>) {
    const forward = direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
    const backward = direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft'
    let step = 0
    if (event.key === forward || event.key === 'ArrowDown') step = 1
    else if (event.key === backward || event.key === 'ArrowUp') step = -1
    if (step === 0 || event.altKey || event.ctrlKey || event.metaKey) return
    const radios = Array.from(groupRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])
    const from = radios.findIndex((radio) => radio === document.activeElement)
    if (from === -1) return
    event.preventDefault()
    event.stopPropagation()
    const to = (from + step + options.length) % options.length
    radios[to]?.focus()
    const next = options[to]
    if (next !== undefined && next.id !== value) onChange(next.id)
  }

  // React Aria's toolbar gives the focus back to the option it last left when the focus comes into
  // the group, and that may no longer be the chosen one (the value changed from outside meanwhile).
  // Runs after it, in the bubble phase: on a focus that came from outside, the option the focus
  // landed on keeps it. From the keyboard that is the chosen option, the only Tab stop; from the
  // pointer, the option pressed.
  function onEnter(event: FocusEvent<HTMLDivElement>) {
    const group = groupRef.current
    if (group === null) return
    const from = event.relatedTarget
    if (from instanceof Node && group.contains(from)) return
    const landed = event.target
    if (!(landed instanceof HTMLElement) || landed.getAttribute('role') !== 'radio' || !group.contains(landed)) return
    if (document.activeElement !== landed) landed.focus()
  }

  return (
    // display: contents, so the wrapper adds no box and the group lays out as before.
    <div className="contents" onKeyDownCapture={onArrow} onFocus={onEnter}>
      <ToggleButtonGroup
        ref={groupRef}
        aria-label={label}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[value]}
        onSelectionChange={choose}
        // A grid of equal columns as wide as the longest label: with flex-1 the options split the sum of
        // their widths evenly, and the longer label was cut.
        // The track: surface-muted with the corners of a control and 3px of padding, as in the prototype.
        className="inline-grid max-w-full auto-cols-fr grid-flow-col gap-0.5 rounded-control bg-surface-muted p-0.75"
      >
        {options.map((option) => (
          <ToggleButton
            key={option.id}
            id={option.id}
            // One Tab stop, on the chosen option: the others are reached with the arrows.
            excludeFromTabOrder={option.id !== value}
            className={({ isSelected, isHovered }) =>
              cx(
                // 8px corners inside the 10px of the track (the prototype's own, written as they are),
                // and a medium label, like the tabs.
                'inline-flex min-h-touch min-w-0 cursor-pointer items-center justify-center rounded-[8px] border px-3 text-small font-medium transition-colors duration-(--duration-fast)',
                FOCUS_RING,
                optionColors(isSelected, isHovered),
              )
            }
          >
            <span className="truncate">{option.label}</span>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  )
}
