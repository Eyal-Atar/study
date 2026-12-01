import {
  FieldError,
  Label,
  Text,
  TextArea as AriaTextArea,
  TextField as AriaTextField,
} from 'react-aria-components'
import {
  FIELD_BOX_CLASS,
  FIELD_CLASS,
  FIELD_DESCRIPTION_CLASS,
  FIELD_ERROR_CLASS,
  FIELD_LABEL_CLASS,
  type TextFieldProps,
} from './TextField'

export type TextAreaProps = TextFieldProps

// The focus of a text control, the same as an input: the border turns brand and the ring thickens it.
const TEXTAREA_CLASS = `${FIELD_BOX_CLASS} resize-y px-3 py-2 placeholder:text-ink-muted data-[focused]:border-brand data-[focused]:ring-2 data-[focused]:ring-brand`

// A labelled text field of several lines (notes), with the look and the props of TextField.
export function TextArea({ label, description, placeholder, errorMessage, ...props }: TextAreaProps) {
  return (
    <AriaTextField {...props} isInvalid={errorMessage !== undefined} className={FIELD_CLASS}>
      <Label className={FIELD_LABEL_CLASS}>{label}</Label>
      <AriaTextArea rows={3} placeholder={placeholder} className={TEXTAREA_CLASS} />
      {description === undefined ? null : (
        <Text slot="description" className={FIELD_DESCRIPTION_CLASS}>
          {description}
        </Text>
      )}
      <FieldError className={FIELD_ERROR_CLASS}>{errorMessage}</FieldError>
    </AriaTextField>
  )
}
