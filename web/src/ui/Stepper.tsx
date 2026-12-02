import { useId, useRef, type KeyboardEvent, type RefObject } from 'react'
import { Button as AriaButton } from 'react-aria-components'
import { en } from '../i18n/en'
import { Minus, Plus, type IconType } from './icons'
import { cx, FOCUS_RING, ICON_STROKE } from './styles'
import { FIELD_DESCRIPTION_CLASS, FIELD_LABEL_CLASS } from './TextField'

export interface StepperOption {
  value: number
  label: string
}

export interface StepperProps {
  // The question above it, and the name of the group.
  label: string
  // The question is on the screen already (the onboarding's h1): the label still names the group,
  // for a screen reader, but is not shown a second time.
  labelHidden?: boolean | undefined
  value: number
  // The values it steps through, from the smallest up, each with its words ("4 hours").
  options: readonly StepperOption[]
  onChange: (value: number) => void
  // Under the label, linked to the group.
  description?: string | undefined
  // Under the value, in small muted text: "on a study day".
  caption?: string | undefined
  // The names of the two buttons; "More" and "Less" by default.
  moreLabel?: string | undefined
  lessLabel?: string | undefined
}

// The round buttons of the mockup's hours question: 46px, a line-strong border on the field white,
// the icon in ink. Turned off at its end: surface-muted with ink-muted and the line border
// (design-language 5.3), and the cursor says it.
const STEP_BUTTON = cx(
  'inline-flex size-[46px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-field text-ink transition-colors duration-(--duration-fast)',
  FOCUS_RING,
  'data-[hovered]:bg-brand-soft data-[hovered]:text-brand-strong data-[pressed]:bg-brand-soft data-[pressed]:text-brand-strong',
  'data-[disabled]:cursor-not-allowed data-[disabled]:border-line data-[disabled]:bg-surface-muted data-[disabled]:text-ink-muted',
)

function StepButton({
  icon: Icon,
  name,
  isDisabled,
  onPress,
  buttonRef,
}: {
  icon: IconType
  name: string
  isDisabled: boolean
  onPress: () => void
  buttonRef: RefObject<HTMLButtonElement | null>
}) {
  return (
    <AriaButton ref={buttonRef} aria-label={name} isDisabled={isDisabled} onPress={onPress} className={STEP_BUTTON}>
      <Icon aria-hidden="true" size={20} strokeWidth={ICON_STROKE} />
    </AriaButton>
  )
}

// A number from a short list, one step at a time (the hours a day of the onboarding): "Less" and
// "More" around the value in large type. The product is left to right, so Less is on the left, the
// value in the middle and More on the right, as in the mockup. When that row does not fit (the text at
// 200%: the value doubles, the buttons do not) the value takes its own line above the two buttons;
// the switch is a container query in rem, so it follows the text size and not the viewport (S62).
// The order in the DOM, and so for Tab and the screen reader, stays Less, value, More. The up and down arrows on the group
// step too. The value is an <output> that is announced politely after each step.
export function Stepper({ label, labelHidden = false, value, options, onChange, description, caption, moreLabel, lessLabel }: StepperProps) {
  const labelId = useId()
  const descriptionId = useId()
  const moreRef = useRef<HTMLButtonElement>(null)
  const lessRef = useRef<HTMLButtonElement>(null)

  // The next value up and down. Not by index: a value that is not in the list (an old profile)
  // still steps to its neighbours.
  const next = options.find((option) => option.value > value)
  const previous = options.findLast((option) => option.value < value)
  const current = options.find((option) => option.value === value)

  // A button that turns off under the keyboard focus would drop it to the page, so the focus moves
  // to the other button first when this step reaches the end.
  function step(to: StepperOption | undefined, isLast: boolean, other: RefObject<HTMLButtonElement | null>) {
    if (to === undefined) return
    if (isLast) other.current?.focus()
    onChange(to.value)
  }
  function more() {
    step(next, next !== undefined && !options.some((option) => option.value > next.value), lessRef)
  }
  function less() {
    step(previous, previous !== undefined && !options.some((option) => option.value < previous.value), moreRef)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      more()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      less()
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className={labelHidden ? 'sr-only' : FIELD_LABEL_CLASS}>
        {label}
      </span>
      {description === undefined ? null : (
        <span id={descriptionId} className={FIELD_DESCRIPTION_CLASS}>
          {description}
        </span>
      )}
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={description === undefined ? undefined : descriptionId}
        onKeyDown={onKeyDown}
        className="@container py-2"
      >
        <div className="grid grid-cols-[auto_auto_auto] items-center justify-center gap-x-[22px] gap-y-3 @max-[17rem]:grid-cols-[auto_auto] @max-[17rem]:[&>button:first-child]:justify-self-end @max-[17rem]:[&>button:last-child]:justify-self-start">
        <StepButton
          icon={Minus}
          name={lessLabel ?? en.controls.stepper.less}
          isDisabled={previous === undefined}
          onPress={less}
          buttonRef={lessRef}
        />
        <div className="flex min-w-0 flex-col items-center text-center @max-[17rem]:order-first @max-[17rem]:col-span-2">
          <output aria-live="polite" className="block">
            <span data-scale-exception="stepper" className="block min-w-32 text-center @max-[17rem]:min-w-0 text-stepper font-bold text-ink tabular-nums">{current?.label ?? String(value)}</span>
          </output>
          {caption === undefined ? null : <span className="text-caption text-ink-muted">{caption}</span>}
        </div>
        <StepButton
          icon={Plus}
          name={moreLabel ?? en.controls.stepper.more}
          isDisabled={next === undefined}
          onPress={more}
          buttonRef={moreRef}
        />
        </div>
      </div>
    </div>
  )
}
