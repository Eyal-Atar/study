import { CircleAlert, type IconType } from './icons'
import type { ReactNode } from 'react'
import { Archie } from '../archie/Archie'
import { useArchiInContent } from '../companion/contentArchi'
import { en } from '../i18n/en'
import { useOnline } from '../offline/online'
import { Button } from './Button'
import { cx, ICON_STROKE } from './styles'

// The three states every screen has besides its content: loading, empty and failed.

export interface SkeletonProps {
  // The size and the shape: "h-4 w-24", "size-6 rounded-full".
  className?: string
}

// One grey block in the place of content that has not arrived. The pulse is the "loading
// indicator" that section 7 of the design language allows to loop; the global
// prefers-reduced-motion rule stops it.
export function Skeleton({ className }: SkeletonProps) {
  return <span aria-hidden="true" className={cx('block animate-pulse rounded-control bg-surface-muted', className)} />
}

export interface LoadingStateProps {
  // The shape of what will come: rows of a List, one Card, lines of text, or one Card over rows of a List (a
  // screen of both, such as one exam: one status, so "Loading…" is heard once).
  shape?: 'list' | 'card' | 'text' | 'card-list'
  // How many rows (list, card-list) or lines (text). A card is always one.
  rows?: number
  // What a screen reader hears. Not shown.
  label?: string
}

// Lines of text end at different places; a block of equal lines reads as a table.
const LINE_WIDTHS = ['w-full', 'w-5/6', 'w-2/3', 'w-3/4'] as const

// Loading, in the shape of the content, so the screen does not jump when it arrives. Never a
// spinner over the whole screen. The label is for screen readers only (role="status" announces it
// politely); the drawing is hidden from them.
// Without a network (S38) nothing is loading: a query with no saved data is paused, not failed, and
// does not end until the connection is back, so a skeleton that pulses forever would be a lie. In
// its place, in the same status, one sentence says the data is not on this device. The network alone
// is asked (not useReadOnly), so this file needs no session around it.
export function LoadingState({ shape = 'list', rows = 3, label = en.common.loading }: LoadingStateProps) {
  const online = useOnline()
  if (!online) {
    return (
      <div role="status">
        <p className="text-small text-ink-muted">{en.offline.notSaved}</p>
      </div>
    )
  }
  const indexes = Array.from({ length: Math.max(0, Math.floor(rows)) }, (_, index) => index)
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        {shape === 'card' || shape === 'card-list' ? <SkeletonCard /> : null}
        {shape === 'list' || shape === 'card-list' ? (
          <div className={shape === 'card-list' ? 'mt-6' : undefined}>
            {indexes.map((index) => (
              <SkeletonRow key={index} />
            ))}
          </div>
        ) : null}
        {shape === 'text' ? (
          <div className="flex max-w-prose flex-col gap-3">
            {indexes.map((index) => (
              <div key={index} data-skeleton-row="">
                <Skeleton className={cx('h-4', LINE_WIDTHS[index % LINE_WIDTHS.length])} />
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

// The same tile as a ListRow: 64px, canvas, 12px corners, 6px apart.
function SkeletonRow() {
  return (
    <div data-skeleton-row="" className="mt-1.5 flex min-h-16 items-center gap-3 rounded-[12px] bg-canvas px-2.5 py-2 first:mt-0">
      <Skeleton className="h-4 w-10 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-3 w-1/3" />
      </div>
      {/* The check box of the row (CheckButton). */}
      <Skeleton className="size-5.5 shrink-0 rounded-[7px]" />
    </div>
  )
}

function SkeletonCard() {
  return (
    <div data-skeleton-card="" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-card">
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  )
}

export interface EmptyStateProps {
  // Optional: a small empty place (a list inside a card) reads better with the words alone.
  icon?: IconType | undefined
  // One sentence that says what is missing: "No exams yet".
  title: string
  // What to do about it, when the title is not enough.
  description?: string
  // A Button, usually the primary one: an empty screen is where the first action starts.
  action?: ReactNode
}

// A list or a screen with nothing in it yet. It is ordinary content and not a message, so it has
// no role and is not announced. The icon sits in a soft brand circle, like the avatar of the
// prototype (brand-strong on brand-soft, the green of text, well above the 3:1 of a graphic).
export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      {Icon === undefined ? null : (
        <span data-empty-icon="" className="mb-1 flex size-14 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
          <Icon aria-hidden="true" size={28} strokeWidth={ICON_STROKE} />
        </span>
      )}
      <p className="text-body font-semibold break-words text-ink">{title}</p>
      {description === undefined ? null : <p className="max-w-prose text-small text-ink-muted">{description}</p>}
      {action === undefined ? null : <div className="mt-2">{action}</div>}
    </div>
  )
}

export interface ErrorStateProps {
  message?: string
  // Given when trying again can help (a failed load). Without it there is no button.
  onRetry?: () => void
  retryLabel?: string
  // An error that takes the place of a whole screen (S58): Archi in flow above it, all centred.
  figure?: boolean
}

// Content that failed to load, in the place of the content. role="alert" announces it at once.
// The state is carried by the icon and the words, not by red text. Inside a card it is aligned to
// the start like the paragraph it replaces; with `figure`, when nothing else of the screen could be
// shown, it is a centred column under Archi, like an empty state (design language 5.8). For a failed
// action (a save) use a toast or the error of the field instead.
export function ErrorState({ message = en.errors.generic, onRetry, retryLabel = en.common.retry, figure = false }: ErrorStateProps) {
  return (
    <div role="alert" className={cx('flex flex-col gap-3', figure ? 'items-center text-center' : 'items-start')}>
      {figure ? <ErrorFigure /> : null}
      {figure ? (
        // Centred, the icon is part of the first line, so it stays beside the words however they
        // wrap, and a message of two lines breaks evenly, with no lone last word.
        <p className="max-w-prose text-body text-balance break-words text-ink">
          <CircleAlert aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className="me-2 inline-block -translate-y-px align-middle text-danger" />
          {message}
        </p>
      ) : (
        <div className="flex items-start gap-2">
          {/* The margin centres the 18px icon on the first line of the message (a 23px line). */}
          <CircleAlert aria-hidden="true" size={18} strokeWidth={ICON_STROKE} className="mt-0.5 shrink-0 text-danger" />
          <p className="min-w-0 text-body break-words text-ink">{message}</p>
        </div>
      )}
      {onRetry === undefined ? null : (
        <Button variant="secondary" onPress={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  )
}

// Archi above a whole-screen error. He is in the content, so the anchor stays away while he is
// (one Archi on the screen, S58: companion/contentArchi.ts).
function ErrorFigure() {
  useArchiInContent()
  return (
    // The width of a card illustration.
    <div className="w-[160px]">
      <Archie mood="flow" size="card" decorative />
    </div>
  )
}
