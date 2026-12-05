import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { expectNoAxeViolations } from '../test/axe'
import { WnArrowIcon, WnBackIcon, WnPlusIcon } from '../ui/icons'
import { IconButton } from './IconButton'
import { PrimaryButton } from './PrimaryButton'
import { SecondaryButton } from './SecondaryButton'
import { Surface } from './Surface'
import { BG, SURFACES, TEXT, type SurfaceTone } from './surfaces'
import { TextButton } from './TextButton'

const TONES = Object.keys(SURFACES) as SurfaceTone[]

function on(tone: SurfaceTone, children: ReactNode) {
  return render(<Surface tone={tone}>{children}</Surface>)
}

describe('PrimaryButton', () => {
  it('is a button of type button, and a press calls onPress', async () => {
    const onPress = vi.fn()
    render(<PrimaryButton onPress={onPress}>Start</PrimaryButton>)
    const button = screen.getByRole('button', { name: 'Start' })
    expect(button.tagName).toBe('BUTTON')
    expect(button).toHaveAttribute('type', 'button')
    await userEvent.setup().click(button)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('takes type submit for a form', () => {
    render(<PrimaryButton type="submit">Save</PrimaryButton>)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'submit')
  })

  it('isDisabled stops the press', async () => {
    const onPress = vi.fn()
    render(
      <PrimaryButton onPress={onPress} isDisabled>
        Start
      </PrimaryButton>,
    )
    const button = screen.getByRole('button', { name: 'Start' })
    expect(button).toBeDisabled()
    await userEvent.setup().click(button)
    expect(onPress).not.toHaveBeenCalled()
  })

  it('with to is a link', () => {
    render(
      <MemoryRouter>
        <PrimaryButton to="/x">Start</PrimaryButton>
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: 'Start' })
    expect(link.tagName).toBe('A')
    expect(link).toHaveAttribute('href', '/x')
    expect(link).toHaveClass('wn-focus', 'font-wn-sans', 'cursor-pointer', 'data-[pressed]:opacity-85', 'min-h-17')
    // :active does not show on a touch in iOS Safari, so the link does not lean on it.
    expect(link.className).not.toMatch(/active:/)
  })

  it('a link is marked pressed while it is held, like a button', async () => {
    render(
      <MemoryRouter>
        <PrimaryButton to="/x">Start</PrimaryButton>
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: 'Start' })
    const user = userEvent.setup()
    expect(link).not.toHaveAttribute('data-pressed')
    await user.pointer({ keys: '[MouseLeft>]', target: link })
    expect(link).toHaveAttribute('data-pressed', 'true')
    await user.pointer({ keys: '[/MouseLeft]' })
    expect(link).not.toHaveAttribute('data-pressed')
  })

  it('a press on a link calls onPress and moves inside the app, with no page load', async () => {
    const onPress = vi.fn()
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route
            path="/"
            element={
              <PrimaryButton to="/x" onPress={onPress}>
                Start
              </PrimaryButton>
            }
          />
          <Route path="/x" element={<p>the next page</p>} />
        </Routes>
      </MemoryRouter>,
    )
    await userEvent.setup().click(screen.getByRole('link', { name: 'Start' }))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByText('the next page')).toBeInTheDocument()
  })

  it('is a full-width pill, 68px tall at least', () => {
    render(<PrimaryButton>Start</PrimaryButton>)
    expect(screen.getByRole('button')).toHaveClass(
      'wn-focus', 'font-wn-sans', 'cursor-pointer', 'inline-flex', 'w-full', 'min-h-17', 'items-center', 'justify-center',
      'gap-2.5', 'rounded-full', 'px-6', 'py-3', 'text-wn-button', 'font-semibold',
      'data-[pressed]:opacity-85', 'data-[disabled]:opacity-40', 'data-[disabled]:cursor-not-allowed',
    )
  })

  it.each(TONES)('on %s takes its colours from the table', (tone) => {
    on(tone, <PrimaryButton>Start</PrimaryButton>)
    const { primary } = SURFACES[tone]
    expect(screen.getByRole('button')).toHaveClass(BG[primary.bg], TEXT[primary.text])
  })

  it('iconEnd draws the icon after the label, at 22, hidden from assistive technology', () => {
    render(<PrimaryButton iconEnd={WnArrowIcon}>Start</PrimaryButton>)
    const button = screen.getByRole('button', { name: 'Start' })
    const icon = button.querySelector('svg')
    expect(icon).toHaveAttribute('width', '22')
    expect(icon).toHaveAttribute('stroke-width', '2.2')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(button.lastElementChild).toBe(icon)
    expect(button.firstChild?.textContent).toBe('Start')
  })

  it('iconStart draws the icon before the label', () => {
    render(<PrimaryButton iconStart={WnPlusIcon}>Add</PrimaryButton>)
    const button = screen.getByRole('button', { name: 'Add' })
    expect(button.firstElementChild?.tagName.toLowerCase()).toBe('svg')
    expect(button.firstElementChild).toHaveAttribute('width', '22')
  })
})

describe('SecondaryButton', () => {
  it('is a full-width pill, 60px tall at least', () => {
    render(<SecondaryButton>Later</SecondaryButton>)
    const button = screen.getByRole('button', { name: 'Later' })
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveClass(
      'wn-focus', 'font-wn-sans', 'inline-flex', 'w-full', 'min-h-15', 'items-center', 'justify-center', 'gap-2',
      'rounded-full', 'px-6', 'py-3', 'text-wn-button-sm', 'font-semibold',
    )
  })

  it('sm is 44px tall and as wide as its label', () => {
    render(<SecondaryButton size="sm">Later</SecondaryButton>)
    const button = screen.getByRole('button')
    expect(button).toHaveClass('min-h-11', 'rounded-full', 'px-4.5', 'text-wn-body', 'font-semibold')
    expect(button).not.toHaveClass('w-full')
    expect(button).not.toHaveClass('min-h-15')
  })

  it.each(TONES)('on %s takes its colours from the table', (tone) => {
    on(tone, <SecondaryButton>Later</SecondaryButton>)
    const { secondary } = SURFACES[tone]
    expect(screen.getByRole('button')).toHaveClass(BG[secondary.bg], TEXT[secondary.text])
  })

  it.each(TONES.filter((tone) => tone !== 'coral'))('attention on %s is black on coral', (tone) => {
    on(tone, <SecondaryButton attention>Missed</SecondaryButton>)
    const button = screen.getByRole('button')
    expect(button).toHaveClass('bg-wn-coral', 'text-wn-ink')
    const { secondary } = SURFACES[tone]
    if (secondary.bg !== 'coral') expect(button).not.toHaveClass(BG[secondary.bg])
  })

  it('attention on coral stays as the table says, so it does not vanish', () => {
    on('coral', <SecondaryButton attention>Missed</SecondaryButton>)
    const button = screen.getByRole('button')
    expect(button).toHaveClass('bg-wn-white', 'text-wn-ink')
    expect(button).not.toHaveClass('bg-wn-coral')
  })

  it('iconStart is 18 with a 2.4 line', () => {
    render(<SecondaryButton iconStart={WnPlusIcon}>Add</SecondaryButton>)
    const icon = screen.getByRole('button', { name: 'Add' }).firstElementChild
    expect(icon).toHaveAttribute('width', '18')
    expect(icon).toHaveAttribute('stroke-width', '2.4')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  })

  it('press, disabled and link work as in the primary', async () => {
    const onPress = vi.fn()
    render(
      <MemoryRouter>
        <SecondaryButton onPress={onPress}>One</SecondaryButton>
        <SecondaryButton onPress={onPress} isDisabled>
          Two
        </SecondaryButton>
        <SecondaryButton to="/x">Three</SecondaryButton>
      </MemoryRouter>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'One' }))
    await user.click(screen.getByRole('button', { name: 'Two' }))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Three' })).toHaveAttribute('href', '/x')
  })
})

describe('TextButton', () => {
  it('is bare text with a 44px target', () => {
    render(<TextButton>Skip</TextButton>)
    const button = screen.getByRole('button', { name: 'Skip' })
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveClass(
      'wn-focus', 'font-wn-sans', 'inline-flex', 'min-h-11', 'min-w-11', 'items-center', 'justify-center', 'px-1',
      'text-wn-action', 'font-medium',
    )
    expect(button.className).not.toMatch(/\bbg-|underline/)
  })

  it('tall is the same text with a 52px target, for the quiet control under a primary button', () => {
    render(<TextButton size="tall">Pause</TextButton>)
    const button = screen.getByRole('button', { name: 'Pause' })
    expect(button).toHaveClass('wn-focus', 'inline-flex', 'min-h-13', 'min-w-11', 'items-center', 'justify-center', 'px-1', 'text-wn-action', 'font-medium')
    expect(button).not.toHaveClass('min-h-11')
    expect(button.className).not.toMatch(/\bbg-|underline/)
  })

  it('"medium" is the same text with a 48px target, for "Enough for today" under Keep going', () => {
    render(<TextButton size="medium">Enough</TextButton>)
    const button = screen.getByRole('button', { name: 'Enough' })
    expect(button).toHaveClass('wn-focus', 'inline-flex', 'min-h-12', 'min-w-11', 'items-center', 'justify-center', 'px-1', 'text-wn-action', 'font-medium')
    expect(button).not.toHaveClass('min-h-11', 'min-h-13')
    expect(button.className).not.toMatch(/\bbg-|underline/)
  })

  it('tall takes the same colour of its surface as the plain one', () => {
    on('ink', <TextButton size="tall">Pause</TextButton>)
    expect(screen.getByRole('button')).toHaveClass(TEXT[SURFACES.ink.textButton])
  })

  it.each(TONES)('on %s takes its colour from the table', (tone) => {
    on(tone, <TextButton>Skip</TextButton>)
    expect(screen.getByRole('button')).toHaveClass(TEXT[SURFACES[tone].textButton])
  })

  it('a press calls onPress, and with to it is a link', async () => {
    const onPress = vi.fn()
    render(
      <MemoryRouter>
        <TextButton onPress={onPress}>Skip</TextButton>
        <TextButton to="/x">Go</TextButton>
      </MemoryRouter>,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Skip' }))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('href', '/x')
  })
})

describe('IconButton', () => {
  it('is a 44px circle named by aria-label, with a hidden icon', () => {
    render(<IconButton icon={WnBackIcon} aria-label="Back" />)
    const button = screen.getByRole('button', { name: 'Back' })
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveClass('wn-focus', 'font-wn-sans', 'inline-flex', 'size-11', 'items-center', 'justify-center', 'rounded-full')
    const icon = button.querySelector('svg')
    expect(icon).toHaveAttribute('width', '20')
    expect(icon).toHaveAttribute('stroke-width', '2.2')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  })

  it('needs an aria-label', () => {
    // @ts-expect-error -- a round button with no name is not allowed
    render(<IconButton icon={WnBackIcon} />)
    expect(screen.getByRole('button')).toBeInTheDocument()
  })

  it.each(TONES)('on %s takes its colours from the table', (tone) => {
    on(tone, <IconButton icon={WnBackIcon} aria-label="Back" />)
    const { iconButton } = SURFACES[tone]
    expect(screen.getByRole('button')).toHaveClass(BG[iconButton.bg], TEXT[iconButton.icon])
  })

  it('a press calls onPress, and with to it is a link with the same name', async () => {
    const onPress = vi.fn()
    render(
      <MemoryRouter>
        <IconButton icon={WnPlusIcon} aria-label="Add" onPress={onPress} />
        <IconButton icon={WnBackIcon} aria-label="Back" to="/x" />
      </MemoryRouter>,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add' }))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/x')
  })
})

describe('the four buttons together', () => {
  it('have no axe violations on a blue surface', async () => {
    const { container } = render(
      <MemoryRouter>
        <Surface tone="blue">
          <PrimaryButton iconEnd={WnArrowIcon}>Start</PrimaryButton>
          <PrimaryButton to="/x">Open</PrimaryButton>
          <SecondaryButton iconStart={WnPlusIcon}>Add</SecondaryButton>
          <SecondaryButton size="sm" attention>
            Missed
          </SecondaryButton>
          <TextButton>Skip</TextButton>
          <IconButton icon={WnBackIcon} aria-label="Back" />
          <IconButton icon={WnBackIcon} aria-label="Home" to="/" />
        </Surface>
      </MemoryRouter>,
    )
    await expectNoAxeViolations(container, { fragment: true })
  })

  it('never use a Tailwind ring, a hover style or a physical side', () => {
    render(
      <MemoryRouter>
        <PrimaryButton>a</PrimaryButton>
        <PrimaryButton to="/x">b</PrimaryButton>
        <SecondaryButton attention>c</SecondaryButton>
        <SecondaryButton size="sm">d</SecondaryButton>
        <TextButton>e</TextButton>
        <IconButton icon={WnBackIcon} aria-label="f" />
      </MemoryRouter>,
    )
    for (const el of [...screen.getAllByRole('button'), ...screen.getAllByRole('link')]) {
      expect(el.className).not.toMatch(/\bring-|outline-none|hover:|\b[mp][lr]-|\b(left|right)-/)
    }
  })
})
