import { Wordmark } from '../wn'

// The logo: the name of the product as the wordmark, lower case, and nothing beside it. The same at
// both widths.
export function Logo() {
  return (
    <span className="flex min-w-0 shrink-0 items-center">
      <Wordmark />
    </span>
  )
}
