import { useId, useState, type ReactNode } from 'react'
import { GALLERY_PATH } from '../app/routes'
import { ltr } from '../i18n/bidi'
import { dictionaries } from '../i18n/dict'
import { formatDate, formatDay, formatDayLong, formatTime, formatTimeRange } from '../i18n/format'
import { useAppLocale, useT } from '../i18n/LocaleProvider'
import { useChangeLocale } from '../i18n/LocaleSync'
import { INTL_LOCALE, type Locale } from '../i18n/locales'
import {
  WN_ICONS,
  WnArrowIcon,
  WnBackIcon,
  WnCheckIcon,
  WnClockIcon,
  WnPlusIcon,
  WnReturnIcon,
  WnSunIcon,
  type IconType,
} from '../ui/icons'
import { UserText } from '../ui/UserText'
import {
  Burst,
  IconButton,
  cx,
  DayButton,
  DayDots,
  DayMark,
  Label,
  ListMark,
  ListRow,
  MutedText,
  NextCard,
  NotificationCard,
  NowLine,
  PrimaryButton,
  Rule,
  SecondaryButton,
  SegmentedToggle,
  StatusChip,
  Surface,
  TextButton,
  TimerText,
  Wordmark,
  type CardTone,
  type SurfaceTone,
  type TileTone,
} from '../wn'
import { sample } from './sampleContent'

// The gallery of the WhatsNext kit (W03): every new component on every surface it may sit on, with a
// language switch. It is the gate of the scope: the screenshot machine opens it in English and in
// Hebrew (shots/scenes.ts, gallery-*), and its strict checks run on the real colours. The page has a
// background of its own, so it shows the new kit alone, in the day theme and in dusk alike.
// Every word comes from the dictionary (gallery.*); the course names are user content (sampleContent.ts).

const TONES: readonly SurfaceTone[] = ['bg', 'surface', 'white', 'lime', 'lilac', 'coral', 'blue', 'ink']

// On the page, which is bg itself, these two would have no edge to see.
const EDGE: Partial<Record<SurfaceTone, string>> = { bg: 'border border-wn-line', white: 'border border-wn-line' }

/** A block of one surface, marked with its tone for the tests. */
function Swatch({ tone, className, children }: { tone: SurfaceTone; className?: string; children: ReactNode }) {
  return (
    <div data-tone={tone} className="min-w-0">
      <Surface tone={tone} className={cx('rounded-wn-row p-4', EDGE[tone], className)}>
        {children}
      </Surface>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-wn-muted">
        <Label>{title}</Label>
      </h2>
      {children}
    </section>
  )
}

const STACK = 'flex flex-col gap-3'
// Two columns on a phone, and one when the text is enlarged to 200% and two no longer fit.
const GRID = 'grid grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))] gap-3'

// Sunday 17 January 2027, 09:00 in Jerusalem, and the end of a 45-minute block.
const ZONE = 'Asia/Jerusalem'
const AT = new Date('2027-01-17T07:00:00Z')
const UNTIL = new Date('2027-01-17T07:45:00Z')

// The looks of a day of the calendar's strip (December 2026).
const DAY_BUTTONS: readonly { day: number; selected: boolean; dot?: 'done' | 'today'; today: boolean; done: boolean }[] = [
  { day: 3, selected: false, dot: 'done', today: false, done: true },
  { day: 4, selected: true, dot: 'today', today: true, done: false },
  { day: 4, selected: false, dot: 'today', today: true, done: false },
  { day: 5, selected: false, today: false, done: false },
  { day: 1, selected: true, dot: 'done', today: false, done: true },
]

const TILES: readonly { tone: TileTone; icon: IconType }[] = [
  { tone: 'lime', icon: WnArrowIcon },
  { tone: 'coral', icon: WnReturnIcon },
  { tone: 'lilac', icon: WnSunIcon },
  { tone: 'blue', icon: WnClockIcon },
  { tone: 'ink', icon: WnCheckIcon },
]

// The sixteen sizes of the scale (thirteen of W03; 28, 36 and 88 of W04), each class written whole
// (Tailwind reads the source).
const TEXT_SIZES: readonly { px: number; size: string }[] = [
  { px: 12, size: 'text-wn-caption' },
  { px: 13, size: 'text-wn-label' },
  { px: 14, size: 'text-wn-small' },
  { px: 15, size: 'text-wn-body' },
  { px: 16, size: 'text-wn-action' },
  { px: 17, size: 'text-wn-lead-sm' },
  { px: 18, size: 'text-wn-button-sm' },
  { px: 19, size: 'text-wn-lead' },
  { px: 20, size: 'text-wn-button' },
]
const TITLE_SIZES: readonly { px: number; size: string }[] = [
  { px: 28, size: 'text-wn-heading' },
  { px: 36, size: 'text-wn-title-xs' },
  { px: 44, size: 'text-wn-title-sm' },
  { px: 52, size: 'text-wn-title' },
  { px: 64, size: 'text-wn-title-lg' },
]
// The clock of the focus screen (TimerText), on ink where it is lime: the smaller one is for an hour or
// more, which is three characters longer.
const TIMERS: readonly { px: number; clock: string }[] = [
  { px: 88, clock: '1:30:00' },
  { px: 112, clock: '45:00' },
]
// wrap-anywhere: at 200% one word of a title is wider than a phone, and breaks instead of widening the page.
const DISPLAY = 'font-wn-display font-semibold tracking-wn-title wrap-anywhere'

/** One line of the type scale, under its size in pixels. */
function TypeLine({ px, children }: { px: number; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-wn-caption text-wn-muted tabular-nums">{px}</span>
      {children}
    </div>
  )
}

export function GalleryPage() {
  const t = useT()
  const words = t.gallery.sample
  const { locale } = useAppLocale()
  const changeLocale = useChangeLocale()
  const [view, setView] = useState<'day' | 'list'>('day')
  const [first, second, third, fourth] = sample.exams
  // The three states of the canvas: the next thing, a missed one, a full practice exam.
  const cards: readonly { tone: CardTone; label: string; course: string }[] = [
    { tone: 'lime', label: words.next, course: first },
    { tone: 'coral', label: words.missed, course: second },
    { tone: 'blue', label: words.practiceExam, course: third },
  ]

  return (
    <main className="min-h-dvh bg-wn-bg font-wn-sans text-wn-ink">
      <div className="mx-auto flex max-w-107.5 flex-col gap-12 px-5 pt-6 pb-16">
        <header className="flex flex-col items-start gap-5">
          <Wordmark />
          <h1 className={cx('max-w-full text-wn-title-sm', DISPLAY)}>{t.gallery.title}</h1>
          {/* Each language is named in itself, so the switch reads the same in both. */}
          <SegmentedToggle<Locale>
            aria-label={t.gallery.language}
            options={[
              { value: 'he', label: dictionaries.he.languageName },
              { value: 'en', label: dictionaries.en.languageName },
            ]}
            value={locale}
            onChange={changeLocale}
          />
        </header>

        <Section title={t.gallery.sections.surfaces}>
          <div className={GRID}>
            {TONES.map((tone) => (
              <Swatch key={tone} tone={tone} className="flex h-full flex-col gap-1">
                <p className="text-wn-lead-sm font-semibold">{words.primaryText}</p>
                <p className="text-wn-body">
                  <MutedText>{words.mutedText}</MutedText>
                </p>
                {/* The dots of a day on every surface: the current one is seen on ink and on blue too. */}
                <div className="mt-auto pt-2">
                  <DayDots current={1} total={3} label={t.next.count(2, 3)} />
                </div>
              </Swatch>
            ))}
          </div>
        </Section>

        <Section title={t.gallery.sections.primary}>
          <div className={STACK}>
            <Swatch tone="bg">
              <PrimaryButton iconEnd={WnArrowIcon}>{words.start}</PrimaryButton>
            </Swatch>
            <Swatch tone="surface">
              <PrimaryButton iconStart={WnCheckIcon}>{words.done}</PrimaryButton>
            </Swatch>
            <Swatch tone="white">
              <PrimaryButton to={GALLERY_PATH}>{words.google}</PrimaryButton>
            </Swatch>
            <Swatch tone="lime">
              <PrimaryButton iconEnd={WnArrowIcon}>{words.start}</PrimaryButton>
            </Swatch>
            <Swatch tone="lilac">
              <PrimaryButton isDisabled>{words.next}</PrimaryButton>
            </Swatch>
            {(['coral', 'blue', 'ink'] as const).map((tone) => (
              <Swatch key={tone} tone={tone}>
                <PrimaryButton iconEnd={WnArrowIcon}>{words.start}</PrimaryButton>
              </Swatch>
            ))}
          </div>
        </Section>

        <Section title={t.gallery.sections.secondary}>
          <div className={STACK}>
            {TONES.map((tone) => (
              <Swatch key={tone} tone={tone}>
                {tone === 'bg' ? (
                  <SecondaryButton iconStart={WnPlusIcon}>{words.addPastExams}</SecondaryButton>
                ) : (
                  <SecondaryButton>{words.calendar}</SecondaryButton>
                )}
              </Swatch>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <SecondaryButton size="sm">{words.addShort}</SecondaryButton>
              <SecondaryButton size="sm" attention>
                {words.missed}
              </SecondaryButton>
            </div>
          </div>
        </Section>

        <Section title={t.gallery.sections.text}>
          <div className={STACK}>
            {TONES.map((tone) => (
              <Swatch key={tone} tone={tone} className="flex flex-wrap items-center justify-between gap-x-4">
                <TextButton>{words.notNow}</TextButton>
                <TextButton>{words.typeInstead}</TextButton>
              </Swatch>
            ))}
            {/* The heights: 44px, the medium one of 48px and the tall one of 52px that sit under a primary button. */}
            <Swatch tone="ink" className="flex flex-wrap items-center justify-between gap-x-4">
              <TextButton>{words.notNow}</TextButton>
              <TextButton size="medium">{words.notNow}</TextButton>
              <TextButton size="tall">{words.notNow}</TextButton>
            </Swatch>
          </div>
        </Section>

        <Section title={t.gallery.sections.iconButton}>
          <div className={GRID}>
            {(['bg', 'blue', 'ink', 'lime'] as const).map((tone) => (
              <Swatch key={tone} tone={tone} className="flex flex-wrap items-center gap-3">
                <IconButton icon={WnBackIcon} aria-label={t.common.back} />
                <IconButton icon={WnPlusIcon} aria-label={t.common.add} />
              </Swatch>
            ))}
          </div>
        </Section>

        <Section title={t.gallery.sections.nextCard}>
          <div className="flex flex-col gap-5">
            {cards.map(({ tone, label, course }) => (
              <NextCard
                key={tone}
                tone={tone}
                className="min-h-136"
                header={<Label>{label}</Label>}
                chip={<StatusChip>{words.duration}</StatusChip>}
                footer={<PrimaryButton iconEnd={WnArrowIcon}>{words.start}</PrimaryButton>}
              >
                <div className="flex flex-col gap-3 py-6">
                  <h3 className={cx('text-wn-title', DISPLAY)}>{words.cardTitle}</h3>
                  <p className="text-wn-lead font-semibold">
                    <UserText>{course}</UserText>
                    {' · '}
                    <span>{words.cardWhat}</span>
                  </p>
                  <p className="text-wn-lead-sm">{words.cardWhy}</p>
                </div>
              </NextCard>
            ))}
          </div>
        </Section>

        <Section title={t.gallery.sections.listRow}>
          <div className={STACK}>
            <Label className="text-wn-muted">{words.screenshot}</Label>
            <ListRow title={first} subtitle={words.pastExams} trailing={{ kind: 'check', label: words.done }} />
            <ListRow title={second} subtitle={words.pastExams} trailing={{ kind: 'check', label: words.done }} />
            <ListRow
              title={third}
              subtitle={words.noneYet}
              trailing={{
                kind: 'action',
                node: (
                  <SecondaryButton size="sm" attention>
                    {words.addShort}
                  </SecondaryButton>
                ),
              }}
            />
            <ListRow title={fourth} subtitle={words.pastExams} onPress={() => undefined} />
          </div>
        </Section>

        <Section title={t.gallery.sections.segmented}>
          <div>
            <SegmentedToggle
              aria-label={words.view}
              options={[
                { value: 'day', label: words.day },
                { value: 'list', label: words.list },
              ]}
              value={view}
              onChange={setView}
            />
          </div>
        </Section>

        <Section title={t.gallery.sections.notification}>
          <Swatch tone="ink" className="flex flex-col gap-2.5 rounded-wn-card">
            {TILES.map((tile) => (
              <NotificationCard
                key={tile.tone}
                tone={tile.tone}
                icon={tile.icon}
                time={words.notificationTime}
                title={words.notificationTitle}
                body={words.notificationBody}
              />
            ))}
          </Swatch>
        </Section>

        <Section title={t.gallery.sections.chip}>
          <div className={GRID}>
            {(['lime', 'blue', 'ink'] as const).map((tone) => (
              <Swatch key={tone} tone={tone}>
                <StatusChip>{words.duration}</StatusChip>
              </Swatch>
            ))}
            <Swatch tone="bg">
              <StatusChip quiet>{words.pastExams}</StatusChip>
            </Swatch>
          </div>
        </Section>

        {/* The four circles of a day of the week, on the two surfaces that carry a row of them:
            a day that was done, a day that went by, today, and a day still ahead. */}
        <Section title={t.gallery.sections.dayMark}>
          <div className={GRID}>
            {(['surface', 'lilac'] as const).map((tone) => (
              <Swatch key={tone} tone={tone} className="flex items-center justify-between">
                <DayMark when="past" done />
                <DayMark when="past" done={false} />
                <DayMark when="today" done />
                <DayMark when="ahead" done={false} />
              </Swatch>
            ))}
          </div>
        </Section>

        {/* The days of the calendar's strip, on the page where the calendar draws them: a day all done,
            the chosen day (today, not done yet), today when another day is chosen, a plain day, and a
            chosen day that is all done. Under them, the line of an hour and the mark of "now". */}
        <Section title={t.gallery.sections.dayButton}>
          <Swatch tone="bg" className="flex flex-col gap-4">
            <div className="grid grid-cols-5 gap-1">
              {DAY_BUTTONS.map(({ day, selected, dot, today, done }) => (
                <DayButton
                  key={`${String(day)}-${String(selected)}`}
                  letter={new Intl.DateTimeFormat(INTL_LOCALE[locale], { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, day, 12)))}
                  day={day}
                  selected={selected}
                  {...(dot === undefined ? {} : { dot })}
                  name={[today ? t.calendar.today : null, String(day), done ? t.calendar.allDone : null].filter((part) => part !== null).join(', ')}
                  onPress={() => undefined}
                />
              ))}
            </div>
            <Rule />
            <NowLine label={t.calendar.now(ltr('15:20'))} />
          </Swatch>
        </Section>

        {/* The two marks in front of a line of the week list, on the page where the list draws them:
            the next block, and every other one. */}
        <Section title={t.gallery.sections.listMark}>
          <Swatch tone="bg" className="flex items-center gap-6">
            <ListMark current />
            <ListMark />
          </Swatch>
        </Section>

        {/* The mark of "done", on the lilac of the screen that draws it. It plays once, when the page opens. */}
        <Section title={t.gallery.sections.burst}>
          <Swatch tone="lilac" className="flex justify-center py-24">
            <Burst />
          </Swatch>
        </Section>

        <Section title={t.gallery.sections.icons}>
          <ul className={GRID}>
            {Object.entries(WN_ICONS).map(([name, Icon]) => (
              <Surface key={name} as="li" tone="surface" className="flex min-w-0 items-center gap-3 rounded-wn-row px-4 py-3.5">
                <Icon size={24} />
                {/* The name of the component in the code: not product text, so not translated. */}
                <span dir="ltr" translate="no" className="min-w-0 text-wn-caption break-all text-wn-muted">
                  {name}
                </span>
              </Surface>
            ))}
          </ul>
        </Section>

        <Section title={t.gallery.sections.dates}>
          <ul className="flex flex-col gap-2 text-wn-lead-sm">
            <li>{formatDay(AT, locale, ZONE)}</li>
            <li>{formatDayLong(AT, locale, ZONE)}</li>
            <li>{formatDate(AT, locale, ZONE)}</li>
            <li>
              <span dir="ltr" className="tabular-nums">
                {formatTime(AT, locale, ZONE)}
              </span>
            </li>
            <li>
              <span dir="ltr" className="tabular-nums">
                {formatTimeRange(AT, UNTIL, locale, ZONE)}
              </span>
            </li>
          </ul>
        </Section>

        <Section title={t.gallery.sections.type}>
          <div className="flex flex-col gap-4">
            {TEXT_SIZES.map(({ px, size }) => (
              <TypeLine key={size} px={px}>
                <p className={cx(size, 'wrap-anywhere')}>{words.primaryText}</p>
              </TypeLine>
            ))}
            {TITLE_SIZES.map(({ px, size }) => (
              <TypeLine key={size} px={px}>
                <p className={cx(size, DISPLAY)}>{words.next}</p>
              </TypeLine>
            ))}
            {TIMERS.map(({ px, clock }) => (
              <TypeLine key={px} px={px}>
                <Surface tone="ink" className="rounded-wn-row p-4">
                  <TimerText>{clock}</TimerText>
                </Surface>
              </TypeLine>
            ))}
            {/* The user's content cut to its place: a name that fits, a long one on one line and on
                two. Each sits on the start edge of the screen, whatever the language of the name. */}
            <div className="flex min-w-0 flex-col gap-2 text-wn-lead font-semibold">
              <UserText truncate>{first}</UserText>
              <UserText truncate>{sample.longExamName}</UserText>
              <UserText clamp>{sample.longExamName}</UserText>
            </div>
          </div>
        </Section>
      </div>
    </main>
  )
}
