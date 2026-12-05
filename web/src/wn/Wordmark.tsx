import { PRODUCT_NAME } from '../product'
import { cx } from './surfaces'

// The logo: the product name in lower case, Inter Tight bold at 20px. It is a name, so it reads left
// to right and is not translated, in Hebrew too. It takes the text colour of the surface it sits on.
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      dir="ltr"
      lang="en"
      translate="no"
      className={cx('font-wn-display text-wn-button font-bold tracking-wn-title', className)}
    >
      {PRODUCT_NAME.toLowerCase()}
    </span>
  )
}
