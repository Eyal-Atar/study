import { PRODUCT_NAME } from '../product'
import { cx } from './surfaces'

// The logo: the product name in lower case, Inter Tight bold at 20px. It is a name, so it reads left
// to right and is not translated, in Hebrew too. It takes the text colour of the surface it sits on.
// plain is the name as one more word of the line around it (the top line of a notification): the
// same lower case and direction, in the size, face and weight of that line.
export function Wordmark({ plain = false, className }: { plain?: boolean; className?: string }) {
  const classes = cx(!plain && 'font-wn-display text-wn-button font-bold tracking-wn-title', className)
  return (
    <span dir="ltr" lang="en" translate="no" className={classes === '' ? undefined : classes}>
      {PRODUCT_NAME.toLowerCase()}
    </span>
  )
}
