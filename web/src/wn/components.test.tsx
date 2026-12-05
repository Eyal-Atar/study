import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { I18nProvider } from 'react-aria-components'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../test/axe'
import { WnArrowIcon, WnClockIcon } from '../ui/icons'
import { Burst } from './Burst'
import { DayDots } from './DayDots'
import { DayMark } from './DayMark'
import { Label } from './Label'
import { ListRow } from './ListRow'
import { MutedText } from './MutedText'
import { NextCard } from './NextCard'
import { NotificationCard } from './NotificationCard'
import { PrimaryButton } from './PrimaryButton'
import { SecondaryButton } from './SecondaryButton'
import { SegmentedToggle } from './SegmentedToggle'
import { StatusChip } from './StatusChip'
import { Surface } from './Surface'
import { BG, BURST, CARD_CIRCLES, DAY_MARK_SURFACES, DOTS, ROW_CHECK, SURFACES, TEXT, TILE_TONES, type CardTone, type SurfaceTone, type TileTone } from './surfaces'

function card(tone: CardTone) {
  return render(
    <NextCard tone={tone} header={<span>the header</span>} chip={<StatusChip>the chip</StatusChip>} footer={<PrimaryButton>Start</PrimaryButton>}>
      <h1>the body</h1>
    </NextCard>,
  )
}

function circlesOf(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('div[aria-hidden="true"].absolute.rounded-full'))
}

describe('Label', () => {
  it('is a small spaced label, in capitals by CSS and not in the text', () => {
    render(<Label>Next</Label>)
    const el = screen.getByText('Next')
    expect(el.tagName).toBe('SPAN')
    expect(el).toHaveClass('text-wn-label', 'font-semibold', 'tracking-wn-label', 'uppercase')
  })
})

const SURFACE_TONES = Object.keys(SURFACES) as SurfaceTone[]

describe('MutedText', () => {
  it('with no surface around is a span in the grey of the page, with no size of its own', () => {
    render(<MutedText>No connection.</MutedText>)
    const el = screen.getByText('No connection.')
    expect(el.tagName).toBe('SPAN')
    expect(el.className).toBe('text-wn-muted')
  })

  it.each(SURFACE_TONES)('on %s takes the secondary text colour of the table', (tone) => {
    render(
      <Surface tone={tone}>
        <MutedText>secondary</MutedText>
      </Surface>,
    )
    expect(screen.getByText('secondary').className).toBe(TEXT[SURFACES[tone].muted])
  })

  it('is grey on the light surfaces, the text colour on a colour, and the grey of ink on ink', () => {
    const classOn = (tone: SurfaceTone) => {
      const { unmount } = render(
        <Surface tone={tone}>
          <MutedText>secondary</MutedText>
        </Surface>,
      )
      const name = screen.getByText('secondary').className
      unmount()
      return name
    }
    expect(classOn('white')).toBe('text-wn-muted')
    expect(classOn('lime')).toBe('text-wn-ink')
    expect(classOn('blue')).toBe('text-wn-white')
    expect(classOn('ink')).toBe('text-wn-on-ink-muted')
  })

  it('takes a className of the screen', () => {
    render(<MutedText className="tabular-nums">3 of 9</MutedText>)
    expect(screen.getByText('3 of 9')).toHaveClass('text-wn-muted', 'tabular-nums')
  })
})

describe('DayDots', () => {
  it('is one image with the name it was given, a dot for each, the current one long', () => {
    render(<DayDots current={1} total={3} label="2 of 3 today" />)
    const dots = screen.getByRole('img', { name: '2 of 3 today' })
    expect(dots).toHaveClass('flex', 'items-center', 'gap-1.5')
    expect(dots.children).toHaveLength(3)
    expect(dots.children[1]).toHaveClass('h-1.5', 'w-5.5', 'rounded-full')
    expect(dots.children[0]).toHaveClass('h-1.5', 'w-1.5', 'rounded-full')
    expect(dots.children[2]).toHaveClass('h-1.5', 'w-1.5', 'rounded-full')
  })

  it('keeps the order of the day in both languages', () => {
    render(
      <div dir="rtl">
        <DayDots current={0} total={2} label="1 מתוך 2 היום" />
      </div>,
    )
    expect(screen.getByRole('img', { name: '1 מתוך 2 היום' })).toHaveAttribute('dir', 'ltr')
  })

  it.each(SURFACE_TONES)('on %s takes its two colours from the table', (tone) => {
    render(
      <Surface tone={tone}>
        <DayDots current={1} total={3} label="dots" />
      </Surface>,
    )
    const dots = screen.getByRole('img', { name: 'dots' })
    expect(dots.children[1]?.className.split(' ')).toContain(BG[DOTS[tone].current])
    expect(dots.children[0]?.className.split(' ')).toContain(BG[DOTS[tone].rest])
    expect(dots.children[0]?.className.split(' ')).not.toContain(BG[DOTS[tone].current])
  })

  it('on ink the current dot is white, not the ink of the surface', () => {
    render(
      <Surface tone="ink">
        <DayDots current={0} total={2} label="dots" />
      </Surface>,
    )
    const dots = screen.getByRole('img', { name: 'dots' })
    expect(dots.children[0]).toHaveClass('bg-wn-white')
    expect(dots.children[0]).not.toHaveClass('bg-wn-ink')
  })

  it('has no axe violations', async () => {
    const { container } = render(<DayDots current={1} total={3} label="2 of 3 today" />)
    await expectNoAxeViolations(container, { fragment: true })
  })
})

describe('DayMark', () => {
  const mark = (container: HTMLElement) => container.firstElementChild as HTMLElement

  it('is a 36px circle that says nothing by itself: the row around it carries the name', () => {
    const { container } = render(<DayMark when="past" done />)
    expect(mark(container)).toHaveClass('flex', 'size-9', 'items-center', 'justify-center', 'rounded-full')
    expect(mark(container)).toHaveAttribute('aria-hidden', 'true')
  })

  it('today is lime, with a black check of 16px once something was done', () => {
    const done = render(<DayMark when="today" done />)
    expect(mark(done.container)).toHaveClass('bg-wn-lime', 'text-wn-ink')
    expect(mark(done.container).querySelector('svg')).toHaveAttribute('width', '16')
    done.unmount()
    const open = render(<DayMark when="today" done={false} />)
    expect(mark(open.container)).toHaveClass('bg-wn-lime')
    expect(mark(open.container).querySelector('svg')).toBeNull()
  })

  it('a day with nothing done is a ring of 2px in the text colour: whole when it went by, dashed when it is ahead', () => {
    const past = render(<DayMark when="past" done={false} />)
    expect(mark(past.container)).toHaveClass('border-2', 'border-current', 'text-wn-ink')
    expect(mark(past.container)).not.toHaveClass('border-dashed')
    expect(mark(past.container).querySelector('svg')).toBeNull()
    past.unmount()
    const ahead = render(<DayMark when="ahead" done={false} />)
    expect(mark(ahead.container)).toHaveClass('border-2', 'border-dashed', 'border-current', 'text-wn-ink')
  })

  it('a day other than today with something done is filled, with a check: also a day ahead that was done early', () => {
    for (const when of ['past', 'ahead'] as const) {
      const { container, unmount } = render(<DayMark when={when} done />)
      expect(mark(container)).toHaveClass('bg-wn-ink', 'text-wn-white')
      expect(mark(container)).not.toHaveClass('border-2')
      expect(mark(container).querySelector('svg')).toHaveAttribute('width', '16')
      unmount()
    }
  })

  it.each(DAY_MARK_SURFACES)('on %s takes its colours from the tables', (tone) => {
    const filled = render(
      <Surface tone={tone}>
        <DayMark when="past" done />
      </Surface>,
    )
    const done = filled.container.querySelector('[aria-hidden="true"]')
    expect(done?.className.split(' ')).toEqual(expect.arrayContaining([BG[SURFACES[tone].primary.bg], TEXT[SURFACES[tone].primary.text]]))
    filled.unmount()
    const today = render(
      <Surface tone={tone}>
        <DayMark when="today" done />
      </Surface>,
    )
    expect(today.container.querySelector('[aria-hidden="true"]')?.className.split(' ')).toEqual(
      expect.arrayContaining([BG[ROW_CHECK.bg], TEXT[ROW_CHECK.icon]]),
    )
    today.unmount()
    const ring = render(
      <Surface tone={tone}>
        <DayMark when="ahead" done={false} />
      </Surface>,
    )
    expect(ring.container.querySelector('[aria-hidden="true"]')?.className.split(' ')).toContain(TEXT[SURFACES[tone].text])
  })

  it('pop grows the circle in, after the wait it was given', () => {
    const { container } = render(<DayMark when="today" done pop="0.9s" />)
    expect(mark(container)).toHaveClass('wn-pop')
    expect(mark(container).style.getPropertyValue('--delay')).toBe('0.9s')
    const still = render(<DayMark when="today" done />)
    expect(mark(still.container)).not.toHaveClass('wn-pop')
    expect(mark(still.container).style.getPropertyValue('--delay')).toBe('')
  })
})

describe('StatusChip', () => {
  it('is a span, not a control, in the shape of the canvas pill', () => {
    render(<StatusChip>45 min</StatusChip>)
    const el = screen.getByText('45 min')
    expect(el.tagName).toBe('SPAN')
    expect(el).toHaveClass('inline-flex', 'items-center', 'rounded-full', 'px-3.5', 'py-2', 'text-wn-small', 'font-semibold')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('on lime is white on ink', () => {
    render(
      <Surface tone="lime">
        <StatusChip>45 min</StatusChip>
      </Surface>,
    )
    expect(screen.getByText('45 min')).toHaveClass('bg-wn-ink', 'text-wn-white')
  })

  it('on ink is white on raised ink', () => {
    render(
      <Surface tone="ink">
        <StatusChip>45 min</StatusChip>
      </Surface>,
    )
    const el = screen.getByText('45 min')
    expect(el).toHaveClass('bg-wn-ink-raised', 'text-wn-white')
    expect(el).not.toHaveClass('bg-wn-ink')
  })

  it('quiet on bg is muted on the surface grey, in medium weight', () => {
    render(<StatusChip quiet>Done</StatusChip>)
    const el = screen.getByText('Done')
    expect(el).toHaveClass('bg-wn-surface', 'text-wn-muted', 'font-medium')
    expect(el).not.toHaveClass('font-semibold', 'bg-wn-ink')
  })

  it('quiet on a colour has no grey pair, so it is the plain chip', () => {
    render(
      <Surface tone="coral">
        <StatusChip quiet>Done</StatusChip>
      </Surface>,
    )
    const el = screen.getByText('Done')
    expect(el).toHaveClass('bg-wn-ink', 'text-wn-white', 'font-semibold')
    expect(el).not.toHaveClass('text-wn-muted')
  })

  it('has no axe violations', async () => {
    const { container } = render(<StatusChip>45 min</StatusChip>)
    await expectNoAxeViolations(container, { fragment: true })
  })
})

describe('NextCard', () => {
  it.each([
    ['lime', 2],
    ['coral', 2],
    ['blue', 1],
  ] as const)('%s draws %i decoration circles, hidden and placed by logical classes', (tone, count) => {
    const { container } = card(tone)
    const circles = circlesOf(container)
    expect(circles).toHaveLength(count)
    circles.forEach((circle, index) => {
      const spec = CARD_CIRCLES[tone][index]
      expect(spec).toBeDefined()
      if (spec === undefined) return
      expect(circle).toHaveClass(BG[spec.color], ...spec.className.split(' '))
      expect(circle.className).toMatch(/(^|\s)-(end|start)-/)
      expect(circle.className).not.toMatch(/left|right/)
      expect(circle).toBeEmptyDOMElement()
    })
  })

  it('is a surface in the shape of the canvas card', () => {
    const { container } = card('lime')
    expect(container.firstElementChild).toHaveClass(
      'bg-wn-lime', 'text-wn-ink', 'relative', 'flex', 'flex-col', 'justify-between', 'overflow-hidden', 'rounded-wn-card',
      'px-6', 'pt-7', 'pb-6',
    )
  })

  it('draws the top row, the body and the footer in that order, each above the circles', () => {
    const { container } = card('lime')
    const top = screen.getByText('the header').parentElement?.parentElement
    const slots = [top, screen.getByText('the body').parentElement, screen.getByRole('button', { name: 'Start' }).parentElement]
    for (const slot of slots) {
      expect(slot).toHaveClass('relative')
      expect(slot?.parentElement).toBe(container.firstElementChild)
    }
    const children = Array.from(container.firstElementChild?.children ?? [])
    const order = slots.map((slot) => children.indexOf(slot as Element))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    // The circles come first in the DOM, so every slot paints over them.
    expect(Math.min(...order)).toBe(circlesOf(container).length)
  })

  it('the top row holds the header at its start and the chip at its far end', () => {
    card('lime')
    const header = screen.getByText('the header').parentElement
    const chip = screen.getByText('the chip').parentElement
    const top = header?.parentElement
    expect(top).toHaveClass('relative', 'flex', 'items-center', 'justify-between', 'gap-3')
    expect(Array.from(top?.children ?? [])).toEqual([header, chip])
    expect(header).toHaveClass('min-w-0')
    expect(chip).toHaveClass('shrink-0')
  })

  it('on blue the header alone is kept to 148px, clear of the lime circle; the chip is outside that width', () => {
    const blue = card('blue')
    const header = screen.getByText('the header').parentElement
    expect(header).toHaveClass('max-w-37')
    const chip = screen.getByText('the chip')
    expect(chip.closest('.max-w-37')).toBeNull()
    expect(header).not.toContainElement(chip)
    // Black on the lime circle: the chip may sit on it.
    expect(chip).toHaveClass('bg-wn-ink', 'text-wn-white')
    blue.unmount()
    for (const tone of ['lime', 'coral'] as const) {
      const { container, unmount } = card(tone)
      expect(container.querySelector('.max-w-37')).toBeNull()
      unmount()
    }
  })

  it('with a chip and no header the chip still sits at the far end', () => {
    render(
      <NextCard tone="lime" chip={<StatusChip>the chip</StatusChip>}>
        <h1>the body</h1>
      </NextCard>,
    )
    const top = screen.getByText('the chip').parentElement?.parentElement
    expect(top?.children).toHaveLength(2)
    expect(top?.lastElementChild).toContainElement(screen.getByText('the chip'))
  })

  it('without a header, a chip or a footer draws no empty slot', () => {
    const { container } = render(
      <NextCard tone="coral">
        <h1>the body</h1>
      </NextCard>,
    )
    expect(container.firstElementChild?.children).toHaveLength(CARD_CIRCLES.coral.length + 1)
  })

  it('takes a className of the screen, so the card can grow', () => {
    const { container } = render(
      <NextCard tone="lime" className="flex-1">
        <h1>the body</h1>
      </NextCard>,
    )
    expect(container.firstElementChild).toHaveClass('flex-1', 'bg-wn-lime', 'rounded-wn-card')
  })

  it('a primary button inside is white on blue and ink on lime', () => {
    const blue = card('blue')
    expect(screen.getByRole('button', { name: 'Start' })).toHaveClass('bg-wn-white', 'text-wn-ink')
    blue.unmount()
    card('lime')
    expect(screen.getByRole('button', { name: 'Start' })).toHaveClass('bg-wn-ink', 'text-wn-white')
  })

  it.each(['lime', 'coral', 'blue'] as const)('%s has no axe violations', async (tone) => {
    const { container } = render(
      <NextCard
        tone={tone}
        header={<Label>Next</Label>}
        chip={<StatusChip>45 min</StatusChip>}
        footer={<PrimaryButton iconEnd={WnArrowIcon}>Start</PrimaryButton>}
      >
        <h1>Practice shortest paths.</h1>
      </NextCard>,
    )
    await expectNoAxeViolations(container, { fragment: true })
  })
})

describe('ListRow', () => {
  const rowOf = (container: HTMLElement) => container.querySelector('.min-h-18')

  it('with no onPress and no to is a div in the shape of the canvas row', () => {
    const { container } = render(<ListRow title="2024 A" />)
    const row = rowOf(container)
    expect(row?.tagName).toBe('DIV')
    expect(row).toHaveClass(
      'bg-wn-surface', 'text-wn-ink', 'flex', 'min-h-18', 'items-center', 'gap-3.5', 'rounded-wn-row', 'px-4.5', 'py-3.5',
    )
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('draws the title through UserText and the subtitle in muted grey', () => {
    render(<ListRow title="מועד א 2024" subtitle="3 hours" />)
    const title = screen.getByText('מועד א 2024')
    expect(title).toHaveAttribute('data-user-text')
    expect(title).toHaveAttribute('dir', 'auto')
    expect(title.parentElement).toHaveClass('text-wn-lead', 'font-semibold', 'leading-tight')
    expect(screen.getByText('3 hours')).toHaveClass('text-wn-body', 'text-wn-muted')
  })

  it('with onPress is one button that holds everything', async () => {
    const onPress = vi.fn()
    const { container } = render(<ListRow title="2024 A" subtitle="3 hours" trailing={{ kind: 'check', label: 'Done' }} onPress={onPress} />)
    const row = rowOf(container)
    expect(row?.tagName).toBe('BUTTON')
    expect(row).toBe(container.firstElementChild)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    const button = within(row as HTMLElement)
    expect(button.getByText('2024 A')).toBeInTheDocument()
    expect(button.getByText('3 hours')).toBeInTheDocument()
    expect(button.getByRole('img', { name: 'Done' })).toBeInTheDocument()
    expect(row).toHaveClass('wn-focus', 'w-full', 'text-start', 'bg-wn-surface', 'text-wn-ink', 'rounded-wn-row', 'data-[pressed]:opacity-85')
    // A button holds phrasing content alone.
    expect(row?.querySelector('div, p, h1, h2, h3')).toBeNull()
    await userEvent.setup().click(row as HTMLElement)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('a pressable row leaves the focus ring to the surface under it: the ring is drawn outside the row', () => {
    const { container } = render(
      <Surface tone="ink">
        <ListRow title="2024 A" onPress={() => undefined} />
      </Surface>,
    )
    const row = rowOf(container) as HTMLElement
    expect(row.style.getPropertyValue('--wn-focus')).toBe('')
    const owner = row.closest<HTMLElement>('[style*="--wn-focus"]')
    expect(owner).toBe(container.firstElementChild)
    expect(owner?.style.getPropertyValue('--wn-focus')).toBe('var(--color-wn-white)')
  })

  it('a static row is a surface of its own: the ring of an action inside it is ink', () => {
    const { container } = render(
      <Surface tone="ink">
        <ListRow title="2024 A" trailing={{ kind: 'action', node: <SecondaryButton size="sm">Add</SecondaryButton> }} />
      </Surface>,
    )
    expect((rowOf(container) as HTMLElement).style.getPropertyValue('--wn-focus')).toBe('var(--color-wn-ink)')
  })

  it('with to is a link', () => {
    const { container } = render(
      <MemoryRouter>
        <ListRow title="2024 A" to="/bank/1" />
      </MemoryRouter>,
    )
    const row = rowOf(container)
    expect(row?.tagName).toBe('A')
    expect(row).toBe(container.firstElementChild)
    expect(row).toHaveAttribute('href', '/bank/1')
    expect(row).toHaveClass('wn-focus', 'min-h-18', 'bg-wn-surface')
    expect(within(row as HTMLElement).getByText('2024 A')).toBeInTheDocument()
  })

  it('a check with a label is an image with that name, ink on a lime circle', () => {
    render(<ListRow title="2024 A" trailing={{ kind: 'check', label: 'x' }} />)
    const check = screen.getByRole('img', { name: 'x' })
    expect(check).toHaveClass('flex', 'size-8', 'shrink-0', 'items-center', 'justify-center', 'rounded-full', 'bg-wn-lime', 'text-wn-ink')
    const icon = check.querySelector('svg')
    expect(icon).toHaveAttribute('width', '16')
    expect(icon).toHaveAttribute('stroke-width', '3')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  })

  it('a check with no label is decoration', () => {
    const { container } = render(<ListRow title="2024 A" trailing={{ kind: 'check' }} />)
    expect(screen.queryByRole('img')).toBeNull()
    expect(container.querySelector('.bg-wn-lime')).toHaveAttribute('aria-hidden', 'true')
  })

  it('an action is drawn as given, and takes its colours from the row', async () => {
    const onPress = vi.fn()
    const { container } = render(
      <ListRow
        title="2024 A"
        trailing={{
          kind: 'action',
          node: (
            <SecondaryButton size="sm" onPress={onPress}>
              Add
            </SecondaryButton>
          ),
        }}
      />,
    )
    expect(rowOf(container)?.tagName).toBe('DIV')
    const button = screen.getByRole('button', { name: 'Add' })
    expect(button).toHaveClass('bg-wn-white', 'text-wn-ink')
    await userEvent.setup().click(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('a pressable row cannot hold an action: a button inside a button is not allowed', () => {
    const node = <SecondaryButton size="sm">Add</SecondaryButton>
    // @ts-expect-error onPress together with an action is rejected by the type
    const pressed = <ListRow title="x" onPress={() => undefined} trailing={{ kind: 'action', node }} />
    // @ts-expect-error and so is to together with an action
    const linked = <ListRow title="x" to="/x" trailing={{ kind: 'action', node }} />
    expect([pressed, linked]).toHaveLength(2)
  })

  it('has no axe violations, static, pressable and with an action', async () => {
    const { container } = render(
      <MemoryRouter>
        <ListRow title="2024 A" subtitle="3 hours" trailing={{ kind: 'check', label: 'Done' }} />
        <ListRow title="2023 B" subtitle="3 hours" trailing={{ kind: 'check' }} onPress={() => undefined} />
        <ListRow title="2022 A" to="/bank/3" />
        <ListRow title="2021 A" trailing={{ kind: 'action', node: <SecondaryButton size="sm">Add</SecondaryButton> }} />
      </MemoryRouter>,
    )
    await expectNoAxeViolations(container, { fragment: true })
  })
})

describe('SegmentedToggle', () => {
  const OPTIONS = [
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'Week' },
    { value: 'month', label: 'Month' },
  ] as const

  function toggle(value: 'today' | 'week' | 'month', onChange = vi.fn()) {
    render(<SegmentedToggle aria-label="View" options={OPTIONS} value={value} onChange={onChange} />)
    return onChange
  }

  it('is a radio group with the name it was given, laid out in a row', () => {
    toggle('today')
    const group = screen.getByRole('radiogroup', { name: 'View' })
    expect(group).toHaveAttribute('aria-orientation', 'horizontal')
    expect(group).toHaveClass('inline-flex', 'rounded-full', 'bg-wn-surface', 'px-1')
    expect(screen.getAllByRole('radio')).toHaveLength(3)
  })

  it('the chosen option is checked, white on ink; the rest are muted', () => {
    toggle('week')
    expect(screen.getByRole('radio', { name: 'Week' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Today' })).not.toBeChecked()
    expect(screen.getByText('Week')).toHaveClass('bg-wn-ink', 'text-wn-white')
    expect(screen.getByText('Today')).toHaveClass('text-wn-muted')
    expect(screen.getByText('Today')).not.toHaveClass('bg-wn-ink')
  })

  it('each option is a 44px target around a 36px pill', () => {
    toggle('today')
    for (const { label } of OPTIONS) {
      const pill = screen.getByText(label)
      expect(pill).toHaveClass('inline-flex', 'h-9', 'items-center', 'rounded-full', 'px-4', 'text-wn-small', 'font-semibold')
      const target = pill.closest('label')
      expect(target).toHaveClass('wn-focus', 'inline-flex', 'min-h-11', 'cursor-pointer', 'items-center')
      expect(target).toContainElement(screen.getByRole('radio', { name: label }))
    }
  })

  it('a press on another option calls onChange with its value', async () => {
    const onChange = toggle('today')
    await userEvent.setup().click(screen.getByText('Month'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('month')
  })

  it('the right arrow moves to the next option left to right', async () => {
    const onChange = toggle('week')
    const user = userEvent.setup()
    await user.tab()
    expect(screen.getByRole('radio', { name: 'Week' })).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('month')
  })

  it('and to the one before in Hebrew, right to left', async () => {
    const onChange = vi.fn()
    render(
      <I18nProvider locale="he-IL">
        <SegmentedToggle aria-label="View" options={OPTIONS} value="week" onChange={onChange} />
      </I18nProvider>,
    )
    const user = userEvent.setup()
    await user.tab()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('today')
  })

  it('has no axe violations', async () => {
    const { container } = render(<SegmentedToggle aria-label="View" options={OPTIONS} value="today" onChange={() => undefined} />)
    await expectNoAxeViolations(container, { fragment: true })
  })
})

describe('NotificationCard', () => {
  function notification(tone: TileTone = 'lime') {
    return render(
      <NotificationCard tone={tone} icon={WnClockIcon} time="08:30" title="Exam in 3 days." body="Two sessions are left." />,
    )
  }

  it('is a white surface in the shape of the canvas notification', () => {
    const { container } = notification()
    expect(container.firstElementChild).toHaveClass(
      'bg-wn-white', 'text-wn-ink', 'flex', 'items-center', 'gap-3.5', 'rounded-wn-row', 'px-4', 'py-3.5',
    )
  })

  // Text enlarged to 200% on a phone leaves the text column narrower than the wordmark. So the column
  // has a base width, under which it drops below the tile and takes the whole card; and the time drops
  // under the wordmark when the two no longer fit on one line. At 100% nothing wraps.
  it('wraps instead of spilling out of the card when the text is enlarged', () => {
    const { container } = notification()
    expect(container.firstElementChild).toHaveClass('flex-wrap')
    const column = screen.getByText('Exam in 3 days.').parentElement
    expect(column).toHaveClass('min-w-0', 'flex-1', 'basis-32')
    expect(screen.getByText('08:30').parentElement).toHaveClass('flex-wrap', 'gap-x-2')
  })

  it('shows the wordmark and the time in one small muted line, the time left to right in even digits', () => {
    notification()
    const wordmark = screen.getByText('whatsnext')
    expect(wordmark).toHaveAttribute('dir', 'ltr')
    expect(wordmark).toHaveAttribute('translate', 'no')
    const time = screen.getByText('08:30')
    expect(time.tagName).toBe('SPAN')
    expect(time).toHaveAttribute('dir', 'ltr')
    expect(time).toHaveClass('tabular-nums')
    expect(wordmark.parentElement).toBe(time.parentElement)
    expect(time.parentElement).toHaveClass('flex', 'justify-between', 'gap-x-2', 'text-wn-caption', 'text-wn-muted')
  })

  it('the wordmark is in the size of its line, not of the logo', () => {
    notification()
    const wordmark = screen.getByText('whatsnext')
    expect(wordmark.className).not.toMatch(/text-wn-button|font-wn-display|font-bold|tracking-wn-title|!/)
  })

  it('shows the title and the body', () => {
    notification()
    expect(screen.getByText('Exam in 3 days.')).toHaveClass('text-wn-action', 'font-semibold', 'leading-tight')
    expect(screen.getByText('Two sessions are left.')).toHaveClass('text-wn-small', 'text-wn-muted')
  })

  it.each(Object.keys(TILE_TONES) as TileTone[])('the %s tile is decoration in the colours of the table', (tone) => {
    const { container } = notification(tone)
    const tile = container.querySelector('.rounded-wn-tile')
    expect(tile).toHaveAttribute('aria-hidden', 'true')
    expect(tile).toHaveClass('flex', 'size-11', 'shrink-0', 'items-center', 'justify-center')
    expect(tile).toHaveClass(BG[TILE_TONES[tone].bg], TEXT[TILE_TONES[tone].icon])
    const icon = tile?.querySelector('svg')
    expect(icon).toHaveAttribute('width', '22')
    expect(icon).toHaveAttribute('stroke-width', '2.3')
  })

  it('holds no control', () => {
    const { container } = notification()
    expect(container.querySelector('button, a, input, [tabindex]')).toBeNull()
  })

  it('has no axe violations', async () => {
    const { container } = notification('ink')
    await expectNoAxeViolations(container, { fragment: true })
  })
})

// W04 Task 11: the mark of "done", in the values of the canvas (Done.dc.html).
describe('Burst', () => {
  const root = (container: HTMLElement) => container.firstElementChild as HTMLElement
  const shapes = (container: HTMLElement) => Array.from(root(container).querySelectorAll<HTMLElement>('.wn-fly'))

  it('is a square of 88px that says nothing: the title beside it says "Done."', () => {
    const { container } = render(<Burst />)
    expect(root(container)).toHaveClass('relative', 'size-22')
    expect(root(container)).toHaveAttribute('aria-hidden', 'true')
  })

  it('has the six shapes of the canvas, each starting from the middle (36px in) in its colour', () => {
    const { container } = render(<Burst />)
    const drawn = shapes(container)
    expect(drawn).toHaveLength(6)
    for (const shape of drawn) expect(shape).toHaveClass('wn-fly', 'absolute', 'start-9', 'top-9', 'rounded-full')
    expect(BURST.map((shape) => shape.color)).toEqual(['coral', 'blue', 'white', 'ink', 'coral', 'lime'])
    drawn.forEach((shape, index) => {
      expect(shape).toHaveClass(BG[BURST[index]?.color ?? 'bg'])
    })
  })

  it('each shape has the size, the way and the timing of the canvas', () => {
    const { container } = render(<Burst />)
    // size, --x, --y, --d, --delay
    const CANVAS = [
      ['size-4', '96px', '-64px', '0.7s', '0.15s'],
      ['size-3', '120px', '10px', '0.75s', '0.2s'],
      ['h-2.5 w-5', '70px', '74px', '0.7s', '0.18s'],
      ['size-3.5', '-30px', '-84px', '0.7s', '0.22s'],
      ['size-2.5', '-20px', '86px', '0.8s', '0.16s'],
      ['size-4.5', '150px', '-40px', '0.85s', '0.24s'],
    ] as const
    shapes(container).forEach((shape, index) => {
      const [size, x, y, d, delay] = CANVAS[index] ?? CANVAS[0]
      expect(shape, String(index)).toHaveClass(...size.split(' '), `[--x:${x}]`, `[--y:${y}]`, `[--d:${d}]`, `[--delay:${delay}]`)
    })
  })

  it('in a right-to-left language each shape flies to the other side: --x changes its sign', () => {
    const { container } = render(<Burst />)
    const mirrored = ['-96px', '-120px', '-70px', '30px', '20px', '-150px']
    shapes(container).forEach((shape, index) => {
      expect(shape, String(index)).toHaveClass(`rtl:[--x:${mirrored[index] ?? ''}]`)
    })
    // The start is logical too, so the whole burst is mirrored.
    expect(container.innerHTML).not.toMatch(/\b(left|right)-/)
  })

  it('over the shapes: the lime circle that grows in, with a black check of 40px that is drawn into it', () => {
    const { container } = render(<Burst />)
    const circle = root(container).lastElementChild as HTMLElement
    expect(circle).toHaveClass('wn-pop', 'absolute', 'inset-0', 'flex', 'items-center', 'justify-center', 'rounded-full')
    expect(circle).toHaveClass(BG[ROW_CHECK.bg], TEXT[ROW_CHECK.icon])
    const check = circle.querySelector('svg')
    expect(check).toHaveAttribute('width', '40')
    expect(check).toHaveAttribute('stroke-width', '2.4')
    expect(check).toHaveClass('wn-draw')
  })

  // .wn-pop waits for --delay, which is inherited: the circle must start at once, so nothing above it sets one.
  it('the circle of the check does not sit inside anything that sets --delay', () => {
    const { container } = render(<Burst />)
    const circle = root(container).lastElementChild as HTMLElement
    expect(circle).not.toHaveClass('wn-fly')
    for (let el: HTMLElement | null = circle; el !== null && el !== container; el = el.parentElement) {
      expect(el.className).not.toContain('--delay')
      expect(el.style.getPropertyValue('--delay')).toBe('')
    }
  })
})
