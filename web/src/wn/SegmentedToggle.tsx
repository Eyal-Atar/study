import { RadioButton, RadioField, RadioGroup } from 'react-aria-components'
import { BG, cx, TEXT, TOGGLE } from './surfaces'

// A choice between a few views of the same thing (today, week). It is a radio group: one tab stop,
// and the arrow keys move the choice, right being "next" left to right and "previous" in Hebrew
// (React Aria reads the direction from the locale). Each option is a 44px target around a 36px
// pill. Made for the bg and white surfaces: its track is the surface grey.

export interface SegmentedToggleOption<T extends string> {
  value: T
  label: string
}

export interface SegmentedToggleProps<T extends string> {
  'aria-label': string
  options: readonly SegmentedToggleOption<T>[]
  value: T
  onChange: (value: T) => void
}

const TRACK = 'inline-flex rounded-full px-1'
const TARGET = 'wn-focus inline-flex min-h-11 cursor-pointer items-center rounded-full'
const PILL = 'inline-flex h-9 items-center rounded-full px-4 text-wn-small font-semibold'

export function SegmentedToggle<T extends string>({ 'aria-label': ariaLabel, options, value, onChange }: SegmentedToggleProps<T>) {
  return (
    <RadioGroup
      aria-label={ariaLabel}
      orientation="horizontal"
      value={value}
      // The group only holds the values of `options`, so the string it reports is one of them.
      onChange={(next) => { onChange(next as T) }}
      className={cx(TRACK, BG[TOGGLE.track])}
    >
      {options.map((option) => (
        <RadioField key={option.value} value={option.value} className="inline-flex">
          <RadioButton className={TARGET}>
            {({ isSelected }) => (
              <span className={cx(PILL, isSelected ? cx(BG[TOGGLE.selected.bg], TEXT[TOGGLE.selected.text]) : TEXT[TOGGLE.rest])}>
                {option.label}
              </span>
            )}
          </RadioButton>
        </RadioField>
      ))}
    </RadioGroup>
  )
}
