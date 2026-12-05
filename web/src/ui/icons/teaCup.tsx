import { createIcon, PAPER } from './Icon'

/** A break, a rest day: a tea cup without a handle, and two wisps of steam. */
export const TeaCupIcon = createIcon(
  'TeaCupIcon',
  <>
    <path d="M6 9.25h12v3.5a6 6 0 0 1-12 0Z" {...PAPER} />
    <path d="M8 21.5h8" />
    <path d="M9.75 6.5c-1.1-1.2 1.1-2.3 0-3.75" />
    <path d="M14.25 6.5c-1.1-1.2 1.1-2.3 0-3.75" />
  </>,
)
