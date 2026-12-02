import { ChevronDown } from './icons'
import { useId, type ReactNode } from 'react'
import { Button, Disclosure, DisclosurePanel, Heading } from 'react-aria-components'
import { cx, FOCUS_RING, ICON_STROKE } from './styles'

export interface CollapsibleSectionProps {
  // The heading of the section (an h2), which is also the button that opens it.
  title: string
  // What is inside, in a few words, shown at the end of the heading row while the section is
  // closed and open: "3 files".
  summary?: string | undefined
  // Controlled: the screen decides when the section opens by itself (something in it needs the
  // user), and remembers what the user chose.
  isExpanded: boolean
  onExpandedChange: (isExpanded: boolean) => void
  // 2 (the default): a section of the screen. 3: a part of a section that has its own h2.
  level?: 2 | 3
  // The anchor of the section, for a link from another screen.
  id?: string | undefined
  // line (the default): a section of the page, with a line above it. card (S58, the settings): the
  // section is a card of its own, a region named by its title, as the prototype draws the settings.
  // row (S62): a preference inside a form card, the .set .r of the prototype: 44px, the label in normal weight.
  variant?: 'line' | 'card' | 'row'
  // A button of the section that stays in reach while it is closed ("Add"). It sits beside the
  // heading, not inside it: a button inside a button is not allowed.
  action?: ReactNode
  children: ReactNode
}

// A secondary section of a busy screen, closed until it is asked for, so a phone does not show
// everything at once (the materials and the analysis of an exam). Unlike Disclosure, which is a
// small note inside a row, this is a section of the page: its trigger is inside an h2, so the
// outline of the screen lists it, and it is as wide as the screen with a line above it.
// React Aria gives the button aria-expanded and aria-controls, and hides the panel with
// hidden="until-found": the content stays in the DOM, and find-in-page opens it.
// A section that holds something the user has to act on must not stay closed: the caller opens it.
// The heading row wraps (S29): with large text on a phone the summary, which never shrank, and the
// action beside the heading left the title a column one letter wide. The title asks for 6rem
// (basis-24) before it shares a line, so the summary and the chevron drop under it; the summary may
// shrink and wrap; and the heading asks for 10rem (basis-40) before the action shares its line, so
// the action drops under it, at the end side. At the usual size it is all one line, as before.
export function CollapsibleSection({
  title,
  summary,
  isExpanded,
  onExpandedChange,
  level = 2,
  id,
  variant = 'line',
  action,
  children,
}: CollapsibleSectionProps) {
  const titleId = useId()
  const card = variant === 'card'
  const row = variant === 'row'
  const heading = (
    <Heading level={level} className={action === undefined ? undefined : 'min-w-0 flex-1 basis-40'}>
      <Button
        slot="trigger"
        className={cx(
          'group flex w-full cursor-pointer flex-wrap items-center gap-x-2 rounded-control text-start',
          'motion-safe:transition-colors motion-safe:duration-(--duration-fast) data-[hovered]:bg-surface-muted',
          row ? 'min-h-touch' : 'min-h-14',
          FOCUS_RING,
        )}
      >
        <span id={titleId} className={cx('min-w-0 flex-1 basis-24 text-body break-words text-ink', row ? 'font-normal' : 'font-semibold')}>
          {title}
        </span>
        {/* The space is for the accessible name, which joins the two texts: "Materials 3 files". */}
        {summary === undefined ? null : <span className="min-w-0 text-small font-normal break-words text-ink-muted"> {summary}</span>}
        <ChevronDown
          aria-hidden="true"
          size={18}
          strokeWidth={ICON_STROKE}
          className="ms-auto shrink-0 text-ink-muted group-aria-expanded:rotate-180 motion-safe:transition-transform motion-safe:duration-(--duration-fast)"
        />
      </Button>
    </Heading>
  )
  const disclosure = (
    <Disclosure
      id={card ? undefined : id}
      isExpanded={isExpanded}
      onExpandedChange={onExpandedChange}
      className={card ? undefined : 'scroll-mt-4 border-t border-line'}
    >
      {action === undefined ? (
        heading
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-x-2">
          {heading}
          {action}
        </div>
      )}
      {/* The padding sits on an inner element: a panel hidden with until-found keeps its own box. */}
      <DisclosurePanel>
        <div className={card ? 'pb-card' : 'pt-2 pb-4'}>{children}</div>
      </DisclosurePanel>
    </Disclosure>
  )
  if (!card) return disclosure
  // The 56px heading row stands in for the card's top padding; the region is named by the title
  // alone, not by its summary.
  return (
    <div role="region" id={id} aria-labelledby={titleId} className="scroll-mt-4 rounded-card border border-line bg-surface px-card text-ink">
      {disclosure}
    </div>
  )
}
