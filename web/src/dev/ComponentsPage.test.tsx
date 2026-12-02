import { fireEvent, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { createFakeAuth } from '../test/fakeAuth'
import { mountRoute, renderRoute } from '../test/renderRoute'
import { examColor } from '../ui/examColor'
import { ARCHI_ICONS } from '../ui/icons'
import { ARCHIE_SECTIONS, archieText } from './archieText'
import { devText, SECTIONS } from './devText'
import { sample } from './sampleContent'

// Every section of the page: devText's, and Archie's from its own file (S31, Task 8).
const ALL_SECTIONS = [...SECTIONS, ...ARCHIE_SECTIONS]

const PATH = '/dev/components'

// The region of one section, by its title.
function region(id: (typeof ALL_SECTIONS)[number]['id']) {
  const title = ALL_SECTIONS.find((section) => section.id === id)?.title ?? id
  return screen.getByRole('region', { name: title })
}

// The route is lazy, so the first look at the page waits for it. The catalogue grows with every
// component, and on a busy machine (several suites at once) importing it takes longer than the
// default second of findBy, so the wait is given room; the assertions are unchanged.
async function open() {
  const view = renderRoute(PATH, { auth: createFakeAuth(null) })
  await screen.findByRole('heading', { level: 1, name: devText.page.title }, { timeout: 4000 })
  return view
}

// The page renders every component at once (52 Archies, 39 swatches), so a test of it can pass
// 5s on a busy machine; 15s is its own budget, not a looser check.
describe('the components page (dev only)', { timeout: 15_000 }, () => {
  // The tests that only read the page share one render (S29 Task 15): a render per test was about 30
  // renders of the whole catalogue, and under load one of them could pass the budget.
  describe('read on one render', () => {
    // Undefined when beforeAll failed before the render: afterAll then has nothing to unmount.
    let page: Awaited<ReturnType<typeof mountRoute>> | undefined

    beforeAll(async () => {
      page = await mountRoute(PATH, { auth: createFakeAuth(null) })
      await screen.findByRole('heading', { level: 1, name: devText.page.title }, { timeout: 4000 })
    })

    afterAll(async () => {
      await page?.unmount()
    })

    it('opens signed out, without a redirect to login', () => {
      expect(page?.router.state.location.pathname).toBe(PATH)
      expect(screen.queryByRole('button', { name: en.login.google })).not.toBeInTheDocument()
    })

    it('has exactly one h1', () => {
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    })

    it('has a section with an h2 for each of the components', () => {
      // Not an exact number: a new component adds a section, and must not have to touch this test.
      expect(SECTIONS.length).toBeGreaterThanOrEqual(22)
      for (const section of ALL_SECTIONS) {
        const heading = screen.getByRole('heading', { level: 2, name: section.title })
        // The section is named by its heading.
        expect(screen.getByRole('region', { name: section.title })).toContainElement(heading)
      }
      expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(ALL_SECTIONS.length)
    })

    it('the table of contents links to every section', () => {
      const toc = within(screen.getByRole('navigation', { name: devText.page.toc }))
      for (const section of ALL_SECTIONS) {
        expect(toc.getByRole('link', { name: section.title })).toHaveAttribute('href', `#${section.id}`)
        expect(document.getElementById(section.id)).not.toBeNull()
      }
    })

    it.each(['button', 'textbox', 'radiogroup', 'progressbar', 'list', 'status', 'alert'])(
      'contains at least one %s',
      (role) => {
        expect(screen.getAllByRole(role).length).toBeGreaterThan(0)
      },
    )

    // S29 Task 3: the shape of the exam page, a card over a list in one status.
    it('the LoadingState section shows the card-list shape', () => {
      const example = within(region('loading')).getByText(devText.loading.cardList).parentElement
      if (example === null) throw new Error('no example')
      const both = within(example)
        .getAllByRole('status')
        .filter((status) => status.querySelector('[data-skeleton-card]') !== null && status.querySelector('[data-skeleton-row]') !== null)
      expect(both).toHaveLength(1)
    })

    // S31: the design language itself.
    describe('the exam palette', () => {
      it('has a row for each of the eight colours, with a sample block and a sample next-task card', () => {
        const rows = region('exam-palette').querySelectorAll('[data-exam]')
        expect(rows).toHaveLength(8)
        // The hues in the order of the all-screens mockup (S31 decision 25).
        const hues = ['Olive', 'Terracotta', 'Blue stone', 'Plum', 'Mustard', 'Dark mint', 'Antique rose', 'Earth']
        expect(devText.palette.hues).toEqual(hues)
        rows.forEach((row, n) => {
          expect(row).toHaveTextContent(hues[n] ?? '')
          const c = examColor(n)
          expect(row).toHaveAttribute('data-exam', String(n))
          expect(row).toHaveTextContent(sample.exams[n] ?? '')
          // The exam name is user content: it is in an element that takes its own direction.
          for (const name of within(row as HTMLElement).getAllByText(sample.exams[n] ?? '')) {
            expect(name.closest('[dir="auto"]')).not.toBeNull()
          }

          // The block: the soft fill, the line border, and a start stripe and a checkbox in the
          // strong colour (currentColor); the name and the time are ink.
          const block = row.querySelector('[data-part="block"]')
          expect(block).toHaveClass(c.soft, c.line, c.text, 'border-s-current')
          const check = block?.querySelector('[data-part="check"]')
          expect(check).toHaveClass('border-current')
          for (const text of block?.querySelectorAll('[data-part="text"]') ?? []) expect(text).toHaveClass('text-ink')

          // The next task: white on the strong colour.
          expect(row.querySelector('[data-part="next"]')).toHaveClass(c.solid, 'text-on-brand')
        })
      })

      it('shows busy time beside the exams, in its own grey', () => {
        const busy = region('exam-palette').querySelector('[data-part="busy"]')
        expect(busy).toHaveClass('bg-busy-soft', 'border-busy-line', 'border-s-busy')
        expect(busy).toHaveTextContent(sample.busyTitle)
        expect(within(busy as HTMLElement).getByText(sample.busyTitle).closest('[dir="auto"]')).not.toBeNull()
        expect(region('exam-palette')).toHaveTextContent(devText.palette.busy)
      })
    })

    it('the colours section shows every general colour with its name', () => {
      const colours = region('colours')
      for (const name of ['canvas', 'surface', 'surface-muted', 'ink', 'ink-muted', 'line', 'line-strong', 'brand',
        'brand-strong', 'brand-soft', 'on-brand', 'field', 'sprout', 'clay', 'on-clay', 'sand', 'gold', 'gold-soft',
        'gold-ink', 'gold-track', 'sky-from', 'sky-to',
        'sky', 'now', 'now-text', 'danger', 'danger-soft', 'success', 'success-soft', 'warning', 'warning-soft',
        'inverse', 'on-inverse', 'inverse-action', 'inverse-success', 'inverse-danger', 'busy', 'busy-soft',
        'busy-line']) {
        expect(within(colours).getByText(name, { exact: true })).toBeInTheDocument()
        expect(colours.querySelector(`.bg-${name}`)).not.toBeNull()
      }
      // brand-accent is gone (S31 decision 18).
      expect(within(colours).queryByText('brand-accent', { exact: true })).not.toBeInTheDocument()
    })

    // The dawn sky behind Archie is a gradient: shown as one, from sky-from to sky-to, with ink on it.
    it('the colours section shows the dawn sky as its gradient', () => {
      const sky = region('colours').querySelector('[data-part="sky"]')
      expect(sky).toHaveClass('bg-linear-to-b', 'from-sky-from', 'to-sky-to', 'text-ink')
      expect(sky).toHaveTextContent(devText.colours.sky)
    })

    it('the typography section shows the four weights and the five sizes', () => {
      const type = region('typography')
      for (const weight of ['font-normal', 'font-medium', 'font-semibold', 'font-bold']) {
        expect(type.querySelector(`[data-sample="${weight}"]`)).toHaveClass(weight)
      }
      for (const size of ['text-display', 'text-title', 'text-body', 'text-small', 'text-caption']) {
        expect(type.querySelector(`[data-sample="${size}"]`)).toHaveClass(size)
      }
    })

    // Amatic SC, the display font of the logo and of Archie's big headings (S31 decision 28).
    it('the typography section shows the display font, bold and big', () => {
      const sample = region('typography').querySelector('[data-sample="font-display"]')
      expect(sample).toHaveClass('font-display', 'font-bold')
      expect(sample).toHaveTextContent(devText.typography.displaySample)
      expect(region('typography')).toHaveTextContent(devText.typography.display)
    })

    it('the shape section shows the corners and the shadows', () => {
      const shape = region('shape')
      for (const cls of ['rounded-badge', 'rounded-control', 'rounded-button', 'rounded-card', 'rounded-sheet', 'shadow-raised',
        'shadow-overlay', 'shadow-lift', 'shadow-sheet']) {
        expect(shape.querySelector(`.${cls}`)).not.toBeNull()
      }
    })

    it('the shell section shows the logo and the progress chip with fixed data', () => {
      const shell = within(region('shell'))
      expect(shell.getByText(en.appName)).toBeInTheDocument()
      const chip = shell.getByRole('link', { name: en.shell.progressChip(devText.shell.streak, devText.shell.level) })
      expect(chip).toHaveAttribute('href', '/progress')
      expect(shell.getByRole('button', { name: devText.shell.undo })).toBeInTheDocument()
    })

    // S31, Task 8.
    it('the Archie section shows the six moods as cards, scenes and avatars, on the canvas and on a surface', () => {
      const archie = region('archie')
      const moods = ['intentions', 'eureka', 'wisdom', 'flow', 'rest', 'joy']
      // S39: everything twice, once on each background, to show that the character has none of its own.
      // The six states (S41) are cards too, and have their own test: only the moods are counted here.
      const cards = [...archie.querySelectorAll('[data-size="card"]')].filter((card) => !card.closest('[data-archie-states]'))
      expect(cards.map((card) => card.getAttribute('data-mood'))).toEqual([...moods, ...moods])
      expect(archie.querySelectorAll('[data-size="scene"]')).toHaveLength(12)
      expect(archie.querySelectorAll('[data-size="avatar"]').length).toBeGreaterThanOrEqual(12)
      // The scenes and the avatars of flow are named; the cards are decorative beside their captions.
      expect(within(archie).getAllByRole('img', { name: en.archie.alt.flow })).toHaveLength(4)
    })

    // S41: the six states of Archi, on each surface, each a cut-out with the motion it arrives with.
    describe('the six states of Archi (S41)', () => {
      it('shows the six states once on each surface', () => {
        const grids = region('archie').querySelectorAll('[data-archie-states]')
        expect(grids).toHaveLength(2)
        for (const grid of grids) {
          // data-size marks each character (the motion layer inside one also carries data-mood).
          expect(grid.querySelectorAll('[data-size]')).toHaveLength(6)
        }
      })
    })

    // S39: Archi's own icons, all of them, by name, at three sizes.
    describe('the icons section', () => {
      it('lists every icon of ARCHI_ICONS at 16, 20 and 24', () => {
        const icons = region('icons')
        for (const name of Object.keys(ARCHI_ICONS)) {
          const item = icons.querySelector(`[data-icon="${name}"]`)
          expect(item, name).not.toBeNull()
          expect(item).toHaveTextContent(name)
          const widths = [...(item?.querySelectorAll('svg') ?? [])].map((svg) => svg.getAttribute('width'))
          expect(widths).toEqual(['16', '20', '24'])
        }
        expect(icons.querySelectorAll('[data-icon]')).toHaveLength(Object.keys(ARCHI_ICONS).length)
      })
    })

    // S39: the rule for user content, shown in its three modes.
    describe('the user content section', () => {
      it('shows Hebrew, English and mixed text in an element that takes its own direction', () => {
        const content = region('user-content')
        for (const text of [sample.hebrew, sample.english, sample.mixed, sample.examWithBrackets]) {
          const element = within(content).getByText(text)
          expect(element.closest('[dir="auto"]')).not.toBeNull()
          expect(element.closest('[data-user-text]')).not.toBeNull()
        }
      })

      it('shows the truncated and the prose modes', () => {
        const content = region('user-content')
        expect(within(content).getByText(sample.longExamName)).toHaveClass('user-text-truncate')
        expect(within(content).getByText(sample.longExamName).textContent).toHaveLength(sample.longExamName.length)
        expect(within(content).getAllByText(sample.paragraphHebrew)[0]).toHaveClass('block', 'text-start')
      })
    })
  })

  // A click changes the page, so each of these renders its own.
  describe('clicked, each on its own render', () => {
    it('the open-dialog button shows a dialog', async () => {
      const user = userEvent.setup()
      await open()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: devText.dialog.open }))

      expect(await screen.findByRole('dialog', { name: devText.dialog.title })).toBeInTheDocument()
    })

    it('the open-alert button shows an alertdialog', async () => {
      const user = userEvent.setup()
      await open()

      await user.click(screen.getByRole('button', { name: devText.dialog.openAlert }))

      expect(await screen.findByRole('alertdialog', { name: devText.dialog.alertTitle })).toBeInTheDocument()
    })

    it('the info-toast button shows the text in the notifications region', async () => {
      const user = userEvent.setup()
      await open()

      await user.click(screen.getByRole('button', { name: devText.toast.showInfo }))

      expect(screen.getByRole('region', { name: en.common.notifications })).toHaveTextContent(devText.toast.infoText)
    })

    // S41: the joy card's wave.
    it('plays the wave of the joy card, and Replay brings it in again', async () => {
      const user = userEvent.setup()
      await open()
      const grid = region('archie').querySelector('[data-archie-states]') as HTMLElement
      const surface = grid.closest('[data-surface]') as HTMLElement

      const wave = grid.querySelector('.archie-wave')
      expect(wave).toBeInTheDocument()
      // The gesture ends with its own animation, as it does in the browser.
      // jsdom has no AnimationEvent, so React listens to the prefixed name too; send both.
      fireEvent(wave as Element, new Event('webkitAnimationEnd', { bubbles: true }))
      fireEvent(wave as Element, new Event('animationend', { bubbles: true }))
      expect(grid.querySelector('.archie-wave')).not.toBeInTheDocument()

      await user.click(within(surface).getByRole('button', { name: archieText.replay }))

      expect(grid.querySelector('.archie-wave')).toBeInTheDocument()
    })
  })
})
