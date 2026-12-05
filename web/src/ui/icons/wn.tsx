import type { JSX, ReactNode } from 'react'
import type { IconComponent, IconProps } from './Icon'

/* eslint-disable react-refresh/only-export-components -- WN_ICONS is a registry of the icons in this file, read by the tests and the components page */

/*
  The line icons of the WhatsNext canvas. A clean line with no paper layer, a 2.2 stroke, and the
  same 24 grid and round caps and joins as the rest of the set. An icon takes the text colour of
  where it sits, so the component that holds it decides the colour.
*/

export interface LineIconOptions {
  /** A directional icon (an arrow, a back chevron) flips in RTL. */
  directional?: boolean
}

/** The stroke of the canvas line. */
const CANVAS_STROKE = 2.2

function createLineIcon(
  displayName: string,
  children: ReactNode,
  options: LineIconOptions = {},
): IconComponent {
  function Icon({ size = 20, label, className, strokeWidth = CANVAS_STROKE }: IconProps): JSX.Element {
    const a11y =
      label === undefined
        ? ({ 'aria-hidden': true } as const)
        : ({ role: 'img', 'aria-label': label } as const)
    const classes = [options.directional ? 'rtl:-scale-x-100' : undefined, className]
      .filter((part): part is string => part !== undefined && part !== '')
      .join(' ')
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        className={classes === '' ? undefined : classes}
        {...a11y}
      >
        {children}
      </svg>
    )
  }
  Icon.displayName = displayName
  return Icon
}

export const WnArrowIcon = createLineIcon(
  'WnArrowIcon',
  <path d="M5 12h14M13 6l6 6-6 6" />,
  { directional: true },
)

export const WnBackIcon = createLineIcon(
  'WnBackIcon',
  <path d="M19 12H5M11 6l-6 6 6 6" />,
  { directional: true },
)

export const WnCheckIcon = createLineIcon('WnCheckIcon', <path d="M5 12.5l4.5 4.5L19 7.5" />)

export const WnPlusIcon = createLineIcon('WnPlusIcon', <path d="M12 5v14M5 12h14" />)

export const WnMicIcon = createLineIcon(
  'WnMicIcon',
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </>,
)

export const WnCameraIcon = createLineIcon(
  'WnCameraIcon',
  <>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </>,
)

export const WnPhotoIcon = createLineIcon(
  'WnPhotoIcon',
  <>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <circle cx="9" cy="10.5" r="1.6" />
    <path d="M21 15l-4.5-4.5L8 19" />
  </>,
)

export const WnPencilIcon = createLineIcon(
  'WnPencilIcon',
  <path d="M4 20h4l10.5-10.5a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4" />,
)

export const WnRefreshIcon = createLineIcon(
  'WnRefreshIcon',
  <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />,
)

export const WnSunIcon = createLineIcon(
  'WnSunIcon',
  <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19" />,
)

export const WnClockIcon = createLineIcon(
  'WnClockIcon',
  <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2" />,
)

export const WnLinkIcon = createLineIcon(
  'WnLinkIcon',
  <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
)

/** The return icon of the missed-notice on the canvas (an arrow that turns back). */
export const WnReturnIcon = createLineIcon(
  'WnReturnIcon',
  <path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5" />,
)

/** Every canvas line icon, by name: for the components page and for the tests. */
export const WN_ICONS: Record<string, IconComponent> = {
  WnArrowIcon,
  WnBackIcon,
  WnCheckIcon,
  WnPlusIcon,
  WnMicIcon,
  WnCameraIcon,
  WnPhotoIcon,
  WnPencilIcon,
  WnRefreshIcon,
  WnSunIcon,
  WnClockIcon,
  WnLinkIcon,
  WnReturnIcon,
}
