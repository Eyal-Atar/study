import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ltr } from '../i18n/bidi'
import type { Dictionary } from '../i18n/dict'
import { en } from '../i18n/dict/en'
import { he } from '../i18n/dict/he'
import { LOCALE_STORAGE_KEY } from '../i18n/locales'
import { PRODUCT_NAME } from '../product'
import { expectNoAxeViolations } from '../test/axe'
import { createFakeAuth } from '../test/fakeAuth'
import { mountRoute, renderRoute } from '../test/renderRoute'
import { WN_ICONS } from '../ui/icons'
import { sample } from './sampleContent'

// The gallery of the new kit (W03 Task 10): every component on every surface it may sit on, in both
// languages. The page is the gate of the scope, so these tests hold what the gate relies on: every
// section is there, the language switch turns the whole page, and user content stays as written.

const PATH = '/dev/gallery'
// Read from disk: Vitest does not load CSS content into tests.
const WN_CSS = readFileSync(join(process.cwd(), 'src/wn/wn.css'), 'utf8')
const SURFACES = ['bg', 'surface', 'white', 'lime', 'lilac', 'coral', 'blue', 'ink'] as const
const SECTION_KEYS = Object.keys(en.gallery.sections) as (keyof typeof en.gallery.sections)[]
const COURSES = sample.exams.slice(0, 4)

// Every string of a dictionary branch, a function leaf left out (the gallery has none).
function leaves(tree: object): string[] {
  return Object.values(tree).flatMap((value: unknown) =>
    typeof value === 'string' ? [value] : typeof value === 'object' && value !== null ? leaves(value) : [],
  )
}

const EN_LEAVES = leaves(en.gallery)
const HE_LEAVES = leaves(he.gallery)
// Words that are the same in both languages (a time) say nothing about the language of the page.
const ONLY_EN = EN_LEAVES.filter((text) => !HE_LEAVES.includes(text))
const ONLY_HE = HE_LEAVES.filter((text) => !EN_LEAVES.includes(text))

function resetLanguage() {
  window.localStorage.removeItem(LOCALE_STORAGE_KEY)
  document.documentElement.lang = ''
  document.documentElement.dir = ''
}

const region = (name: string) => screen.getByRole('region', { name })

// The text of every section but the icons (code names, English in both languages). The header, with
// the language switch itself, is outside every section.
function sectionsText(sections: Dictionary['gallery']['sections']): string {
  return SECTION_KEYS.filter((key) => key !== 'icons')
    .map((key) => region(sections[key]).textContent)
    .join('\n')
}

function wordmarks(): HTMLElement[] {
  return screen.getAllByText(PRODUCT_NAME.toLowerCase())
}

describe('the gallery in English', { timeout: 20_000 }, () => {
  let unmount: (() => Promise<void>) | undefined

  beforeAll(async () => {
    resetLanguage()
    unmount = (await mountRoute(PATH, { auth: createFakeAuth(null) })).unmount
    await screen.findByRole('heading', { level: 1, name: en.gallery.title }, { timeout: 4000 })
  })

  afterAll(async () => {
    await unmount?.()
    resetLanguage()
  })

  it('shows the four circles of a day of the week, on grey and on lilac', () => {
    const section = region(en.gallery.sections.dayMark)
    for (const tone of ['surface', 'lilac']) {
      const marks = section.querySelectorAll(`[data-tone="${tone}"] [aria-hidden="true"].size-9`)
      expect(marks, tone).toHaveLength(4)
      expect(marks[0]).toHaveClass('bg-wn-ink', 'text-wn-white')
      expect(marks[1]).toHaveClass('border-2', 'border-current')
      expect(marks[2]).toHaveClass('bg-wn-lime', 'text-wn-ink')
      expect(marks[3]).toHaveClass('border-2', 'border-dashed')
    }
  })

  it('shows the days of the calendar on the page: a day all done, the chosen day, today not chosen, a plain day, over an hour line and the line of now', () => {
    const section = region(en.gallery.sections.dayButton)
    const days = within(section).getAllByRole('button')
    expect(days.map((day) => day.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false', 'true'])
    expect(days[0]?.querySelector('.size-1\\.5')).toHaveClass('bg-wn-ink')
    expect(days[1]).toHaveClass('bg-wn-ink', 'text-wn-white')
    expect(days[1]?.querySelector('.size-1\\.5')).toHaveClass('bg-wn-lime')
    // Today when another day is chosen: a ring in ink, not the lime that the page cannot show.
    expect(days[2]?.querySelector('.size-1\\.5')).toHaveClass('border-[1.5px]', 'border-current', 'text-wn-ink')
    expect(days[2]?.querySelector('.size-1\\.5')?.className).not.toMatch(/bg-wn-/)
    expect(days[3]?.querySelector('.size-1\\.5')?.className).not.toMatch(/bg-wn-|border/)
    expect(days[4]?.querySelector('.size-1\\.5')).toHaveClass('bg-wn-white')
    expect(section.querySelector('[data-tone="bg"] [aria-hidden="true"].h-px')).toHaveClass('bg-wn-line')
    const now = within(section).getByRole('img', { name: en.calendar.now(ltr('15:20')) })
    expect(now.children[0]).toHaveClass('size-3', 'rounded-full', 'bg-wn-ink')
    expect(now.children[1]).toHaveClass('h-0.5', 'bg-wn-ink')
  })

  it('shows the two marks of the week list on the page: the next one lime in ink, the others a faint ring', () => {
    const section = region(en.gallery.sections.listMark)
    const marks = section.querySelectorAll('[data-tone="bg"] [aria-hidden="true"].size-3')
    expect(marks).toHaveLength(2)
    expect(marks[0]).toHaveClass('bg-wn-lime', 'text-wn-ink', 'border-2')
    expect(marks[1]).toHaveClass('text-wn-faint', 'border-2')
  })

  it('shows the mark of "done" on lilac, where the done screen draws it: six shapes and the check', () => {
    const section = region(en.gallery.sections.burst)
    const burst = section.querySelector('[data-tone="lilac"] [aria-hidden="true"].size-22')
    expect(burst).not.toBeNull()
    expect(burst?.querySelectorAll('.wn-fly')).toHaveLength(6)
    expect(burst?.querySelector('.wn-pop svg.wn-draw')).not.toBeNull()
  })

  it('opens without signing in, with one h1', () => {
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('has seventeen sections, each a named region with an h2', () => {
    expect(SECTION_KEYS).toHaveLength(17)
    for (const key of SECTION_KEYS) {
      const title = en.gallery.sections[key]
      expect(within(region(title)).getByRole('heading', { level: 2, name: title }), key).toBeInTheDocument()
    }
  })

  it('surfaces: all eight, each with a main line and a secondary line', () => {
    const section = region(en.gallery.sections.surfaces)
    for (const tone of SURFACES) {
      const block = section.querySelector<HTMLElement>(`[data-tone="${tone}"]`)
      expect(block, tone).not.toBeNull()
      if (block === null) continue
      expect(within(block).getByText(en.gallery.sample.primaryText)).toBeInTheDocument()
      expect(within(block).getByText(en.gallery.sample.mutedText)).toBeInTheDocument()
    }
  })

  it('primary button: on all eight surfaces, with an arrow, a check, a disabled one and a link', () => {
    const section = region(en.gallery.sections.primary)
    for (const tone of SURFACES) {
      const block = section.querySelector<HTMLElement>(`[data-tone="${tone}"]`)
      expect(block?.querySelector('button, a'), tone).not.toBeNull()
    }
    // The arrow is one of the two icons of the kit that flip in Hebrew (the other is the back arrow).
    expect(within(section).getAllByRole('button', { name: en.gallery.sample.start })[0]?.querySelector('svg.rtl\\:-scale-x-100')).not.toBeNull()
    expect(within(section).getByRole('button', { name: en.gallery.sample.done }).querySelector('svg')).not.toBeNull()
    expect(within(section).getByRole('button', { name: en.gallery.sample.next })).toBeDisabled()
    expect(within(section).getByRole('link', { name: en.gallery.sample.google })).toHaveAttribute('href', PATH)
  })

  it('secondary button: on all eight surfaces, a small one, an attention one and one with a plus', () => {
    const section = region(en.gallery.sections.secondary)
    for (const tone of SURFACES) {
      const block = section.querySelector<HTMLElement>(`[data-tone="${tone}"]`)
      expect(block?.querySelector('button.min-h-15'), tone).not.toBeNull()
    }
    expect(within(section).getByRole('button', { name: en.gallery.sample.addShort })).toHaveClass('min-h-11')
    expect(within(section).getByRole('button', { name: en.gallery.sample.missed })).toHaveClass('bg-wn-coral', 'text-wn-ink')
    expect(within(section).getByRole('button', { name: en.gallery.sample.addPastExams }).querySelector('svg')).not.toBeNull()
  })

  it('text button: on all eight surfaces', () => {
    const section = region(en.gallery.sections.text)
    for (const tone of SURFACES) {
      expect(section.querySelector(`[data-tone="${tone}"] button`), tone).not.toBeNull()
    }
    expect(within(section).getAllByRole('button', { name: en.gallery.sample.notNow }).length).toBeGreaterThan(0)
    expect(within(section).getAllByRole('button', { name: en.gallery.sample.typeInstead }).length).toBeGreaterThan(0)
  })

  it('text button: the tall one (52px) and the medium one (48px) beside the plain one (44px), on ink', () => {
    const section = region(en.gallery.sections.text)
    const tall = section.querySelectorAll('button.min-h-13')
    expect(tall).toHaveLength(1)
    expect(tall[0]?.closest('[data-tone]')).toHaveAttribute('data-tone', 'ink')
    expect(tall[0]?.parentElement?.querySelector('button.min-h-11')).not.toBeNull()
    // The 48px one between them, for "Enough for today".
    expect(tall[0]?.parentElement?.querySelectorAll('button.min-h-12')).toHaveLength(1)
  })

  it('round button: back and add on bg, blue, ink and lime', () => {
    const section = region(en.gallery.sections.iconButton)
    for (const tone of ['bg', 'blue', 'ink', 'lime']) {
      const block = section.querySelector<HTMLElement>(`[data-tone="${tone}"]`)
      expect(block, tone).not.toBeNull()
      if (block === null) continue
      expect(within(block).getByRole('button', { name: en.common.back })).toBeInTheDocument()
      expect(within(block).getByRole('button', { name: en.common.add })).toBeInTheDocument()
    }
    expect(within(section).getAllByRole('button')).toHaveLength(8)
  })

  it('the next card: lime, coral and blue, each with a label, a chip, a title, a course and a button', () => {
    const section = region(en.gallery.sections.nextCard)
    const cards = ['bg-wn-lime', 'bg-wn-coral', 'bg-wn-blue'].map((bg) => section.querySelector<HTMLElement>(`.rounded-wn-card.${bg}`))
    const labels = [en.gallery.sample.next, en.gallery.sample.missed, en.gallery.sample.practiceExam]
    cards.forEach((card, index) => {
      expect(card, String(index)).not.toBeNull()
      if (card === null) return
      expect(card).toHaveClass('min-h-136')
      expect(within(card).getByText(labels[index] ?? '')).toHaveClass('uppercase')
      expect(within(card).getByText(en.gallery.sample.duration)).toHaveClass('rounded-full')
      expect(within(card).getByRole('heading', { level: 3, name: en.gallery.sample.cardTitle })).toHaveClass(
        'font-wn-display',
        'text-wn-title',
        'font-semibold',
        'tracking-wn-title',
      )
      expect(within(card).getByText(COURSES[index] ?? '')).toHaveAttribute('data-user-text')
      expect(within(card).getByText(en.gallery.sample.cardWhat)).toBeInTheDocument()
      expect(within(card).getByText(en.gallery.sample.cardWhy)).toBeInTheDocument()
      expect(within(card).getByRole('button', { name: en.gallery.sample.start }).querySelector('svg')).not.toBeNull()
    })
    // The chip of the blue card is in its own slot, so the label alone is held to 148px (kit polish 739db01).
    const blueLabel = cards[2] === null || cards[2] === undefined ? null : within(cards[2]).getByText(en.gallery.sample.practiceExam)
    expect(blueLabel?.closest('.max-w-37')).not.toBeNull()
    expect(blueLabel?.closest('.max-w-37')?.textContent).not.toContain(en.gallery.sample.duration)
  })

  it('list row: four courses, two with a check, one with a small attention button, one pressed as a whole', () => {
    const section = region(en.gallery.sections.listRow)
    for (const course of COURSES) expect(within(section).getByText(course)).toHaveAttribute('data-user-text')
    expect(within(section).getAllByRole('img', { name: en.gallery.sample.done })).toHaveLength(2)
    expect(within(section).getByRole('button', { name: en.gallery.sample.addShort })).toHaveClass('bg-wn-coral', 'min-h-11')
    const whole = within(section).getByRole('button', { name: new RegExp(COURSES[3] ?? '') })
    expect(whole).toHaveClass('rounded-wn-row', 'w-full')
  })

  it('view switch: day or list, and a press moves the choice', async () => {
    const section = region(en.gallery.sections.segmented)
    const group = within(section).getByRole('radiogroup', { name: en.gallery.sample.view })
    expect(within(group).getByRole('radio', { name: en.gallery.sample.day })).toBeChecked()
    await userEvent.click(within(group).getByRole('radio', { name: en.gallery.sample.list }))
    expect(within(group).getByRole('radio', { name: en.gallery.sample.list })).toBeChecked()
    expect(within(group).getByRole('radio', { name: en.gallery.sample.day })).not.toBeChecked()
  })

  it('notification: the five tiles, on ink, each with the wordmark and the time left to right', () => {
    const section = region(en.gallery.sections.notification)
    const stage = section.querySelector<HTMLElement>('[data-tone="ink"]')
    expect(stage).not.toBeNull()
    if (stage === null) return
    expect(within(stage).getAllByText(en.gallery.sample.notificationTitle)).toHaveLength(5)
    expect(within(stage).getAllByText(en.gallery.sample.notificationBody)).toHaveLength(5)
    for (const tile of ['bg-wn-lime', 'bg-wn-coral', 'bg-wn-lilac', 'bg-wn-blue', 'bg-wn-ink']) {
      expect(stage.querySelector(`.rounded-wn-tile.${tile} svg`), tile).not.toBeNull()
    }
    for (const time of within(stage).getAllByText(en.gallery.sample.notificationTime)) expect(time).toHaveAttribute('dir', 'ltr')
  })

  it('chip: the plain one on lime, blue and ink, the quiet one on bg', () => {
    const section = region(en.gallery.sections.chip)
    for (const tone of ['lime', 'blue', 'ink']) {
      const block = section.querySelector<HTMLElement>(`[data-tone="${tone}"]`)
      expect(block === null ? null : within(block).getByText(en.gallery.sample.duration), tone).toHaveClass('font-semibold')
    }
    const quiet = section.querySelector<HTMLElement>('[data-tone="bg"]')
    expect(quiet === null ? null : within(quiet).getByText(en.gallery.sample.pastExams)).toHaveClass('bg-wn-surface', 'text-wn-muted')
  })

  it('icons: every icon of the registry, with the name of its component', () => {
    const section = region(en.gallery.sections.icons)
    const names = Object.keys(WN_ICONS)
    expect(names.length).toBeGreaterThan(0)
    expect(section.querySelectorAll('li')).toHaveLength(names.length)
    for (const name of names) {
      const item = within(section).getByText(name).closest('li')
      expect(item?.querySelector('svg'), name).not.toBeNull()
    }
  })

  it('dates and times: the five formats of 17 January 2027, 09:00 in Jerusalem', () => {
    const text = region(en.gallery.sections.dates).textContent
    for (const part of ['Sun, 17 January', 'Sunday, 17 January', '17 January 2027', '09:00', '09:00–09:45']) expect(text, part).toContain(part)
  })

  it('type: a line for each size of wn.css, the titles and the timers in the display face', () => {
    const section = region(en.gallery.sections.type)
    // The list is the scale itself: a size added to wn.css without a line here fails.
    const sizes = [...WN_CSS.matchAll(/--text-wn-([a-z]+(?:-[a-z]+)*):/g)].map((match) => match[1] ?? '')
    expect(sizes).toHaveLength(16)
    expect(sizes).toEqual(expect.arrayContaining(['heading', 'title-xs', 'timer-sm']))
    for (const size of sizes) expect(section.querySelector(`.text-wn-${size}`), size).not.toBeNull()
    for (const size of ['heading', 'title-xs', 'title', 'timer-sm', 'timer']) {
      expect(section.querySelector(`.text-wn-${size}`), size).toHaveClass('font-wn-display')
    }
    for (const size of ['timer-sm', 'timer']) expect(section.querySelector(`.text-wn-${size} [dir=ltr]`), size).not.toBeNull()
  })

  it('type: the two clocks are the kit’s TimerText on ink, in lime, from an hour and under it', () => {
    const section = region(en.gallery.sections.type)
    const clocks = [...section.querySelectorAll('.bg-wn-ink [data-wn-timer]')]
    expect(clocks.map((clock) => clock.textContent)).toEqual(['1:30:00', '45:00'])
    for (const clock of clocks) expect(clock).toHaveClass('text-wn-lime')
    expect(clocks[0]).toHaveClass('text-wn-timer-sm')
    expect(clocks[1]).toHaveClass('text-wn-timer')
  })

  // What the screenshot of each language shows: a name cut to one line and to two, on the start edge of the screen.
  it('type: a short name, a long name cut to one line and a long name cut to two, through UserText', () => {
    const section = region(en.gallery.sections.type)
    expect(within(section).getAllByText(sample.exams[0]).at(-1)).toHaveClass('user-text-truncate')
    const long = within(section).getAllByText(sample.longExamName)
    expect(long).toHaveLength(2)
    expect(long[0]).toHaveClass('user-text-truncate')
    expect(long[1]).toHaveClass('line-clamp-2', 'user-text-clamp')
    for (const el of long) expect(el).toHaveAttribute('data-user-text')
  })

  it('the course names are the user’s content, drawn through UserText', () => {
    for (const course of COURSES) {
      const shown = screen.getAllByText(course)
      expect(shown.length, course).toBeGreaterThan(0)
      for (const el of shown) expect(el).toHaveAttribute('data-user-text')
    }
  })

  it('says nothing in Hebrew but the user’s content and the name of the other language', () => {
    const text = sectionsText(en.gallery.sections)
    for (const word of ONLY_HE) expect(text, word).not.toContain(word)
  })

  it.each(SECTION_KEYS)('section %s has no axe violations', async (key) => {
    await expectNoAxeViolations(region(en.gallery.sections[key]), { fragment: true })
  })
})

describe('the gallery in Hebrew', { timeout: 20_000 }, () => {
  let unmount: (() => Promise<void>) | undefined

  beforeAll(async () => {
    resetLanguage()
    // The device already chose Hebrew, as the screenshot machine sets it for gallery-he.
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'he')
    unmount = (await mountRoute(PATH, { auth: createFakeAuth(null) })).unmount
    await screen.findByRole('heading', { level: 1, name: he.gallery.title }, { timeout: 4000 })
  })

  afterAll(async () => {
    await unmount?.()
    resetLanguage()
  })

  it('opens right to left', () => {
    expect(document.documentElement.lang).toBe('he')
    expect(document.documentElement.dir).toBe('rtl')
  })

  it('has the same thirteen sections, named in Hebrew', () => {
    for (const key of SECTION_KEYS) {
      const title = he.gallery.sections[key]
      expect(within(region(title)).getByRole('heading', { level: 2, name: title }), key).toBeInTheDocument()
    }
  })

  it('leaves no English word of the gallery in any section', () => {
    const text = sectionsText(he.gallery.sections)
    for (const word of ONLY_EN) expect(text, word).not.toContain(word)
  })

  it('keeps the course names as written, through UserText', () => {
    for (const course of COURSES) {
      const shown = screen.getAllByText(course)
      expect(shown.length, course).toBeGreaterThan(0)
      for (const el of shown) expect(el).toHaveAttribute('data-user-text')
    }
  })

  it('keeps the logo and the times left to right', () => {
    const marks = wordmarks()
    expect(marks.length).toBeGreaterThan(1)
    for (const mark of marks) expect(mark).toHaveAttribute('dir', 'ltr')
    for (const time of screen.getAllByText(he.gallery.sample.notificationTime)) expect(time).toHaveAttribute('dir', 'ltr')
  })

  it('formats the dates in Hebrew', () => {
    const text = region(he.gallery.sections.dates).textContent
    expect(text).toContain('17 בינואר 2027')
    expect(text).toContain('09:00–09:45')
    expect(text).not.toMatch(/[A-Za-z]/)
  })

  it.each(SECTION_KEYS)('section %s has no axe violations', async (key) => {
    await expectNoAxeViolations(region(he.gallery.sections[key]), { fragment: true })
  })
})

describe('the language switch of the gallery', { timeout: 20_000 }, () => {
  beforeAll(resetLanguage)
  afterEach(resetLanguage)

  it('turns the whole page to Hebrew and back', async () => {
    const user = userEvent.setup()
    renderRoute(PATH, { auth: createFakeAuth(null) })
    await screen.findByRole('heading', { level: 1, name: en.gallery.title }, { timeout: 4000 })
    // The switch is in the header, before every section, and is named in the language of the page.
    const languages = (name: string) => screen.getByRole('radiogroup', { name })
    const option = (name: string) => within(document.querySelector<HTMLElement>('header [role=radiogroup]') ?? document.body).getByRole('radio', { name })

    expect(languages(en.gallery.language)).toBeInTheDocument()
    expect(option(en.languageName)).toBeChecked()

    await user.click(option(he.languageName))

    await waitFor(() => {
      expect(document.documentElement.dir).toBe('rtl')
    })
    expect(document.documentElement.lang).toBe('he')
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('he')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(he.gallery.title)
    expect(languages(he.gallery.language)).toBeInTheDocument()
    expect(option(he.languageName)).toBeChecked()
    // The switch names each language in itself, so both names stay as they were.
    expect(option(en.languageName)).not.toBeChecked()
    const hebrew = sectionsText(he.gallery.sections)
    for (const word of ONLY_EN) expect(hebrew, word).not.toContain(word)
    for (const course of COURSES) expect(hebrew).toContain(course)
    for (const mark of wordmarks()) expect(mark).toHaveAttribute('dir', 'ltr')

    await user.click(option(en.languageName))

    await waitFor(() => {
      expect(document.documentElement.dir).toBe('ltr')
    })
    expect(document.documentElement.lang).toBe('en')
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(en.gallery.title)
    const english = sectionsText(en.gallery.sections)
    for (const word of ONLY_HE) expect(english, word).not.toContain(word)
    for (const course of COURSES) expect(english).toContain(course)
  })
})
