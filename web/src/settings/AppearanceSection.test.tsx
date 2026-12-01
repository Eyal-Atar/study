import { fireEvent, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { THEME_STORAGE_KEY, type ThemeChoice } from '../theme/theme'
import { ThemeProvider } from '../theme/ThemeProvider'
import { AppearanceSection } from './AppearanceSection'

const t = en.settingsScreen.appearance

// A fake dark-mode query of the device.
function deviceMedia(dark: boolean) {
  return { matches: dark, addEventListener: () => undefined, removeEventListener: () => undefined }
}

// The device storage behind getItem / setItem, as the provider uses it.
function memoryStorage(initial?: ThemeChoice) {
  const map = new Map<string, string>()
  if (initial !== undefined) map.set(THEME_STORAGE_KEY, initial)
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
    removeItem: (key: string) => map.delete(key),
    clear: () => {
      map.clear()
    },
    key: () => null,
    get length() {
      return map.size
    },
  } as unknown as Storage
  return { storage, map }
}

// The section is closed at first (S58 S2); `open` presses its heading unless asked not to.
function open({ dark = false, initial, expand = true }: { dark?: boolean; initial?: ThemeChoice; expand?: boolean } = {}) {
  const { storage, map } = memoryStorage(initial)
  render(
    <ThemeProvider storage={storage} media={deviceMedia(dark)}>
      <AppearanceSection />
    </ThemeProvider>,
  )
  if (expand) fireEvent.click(trigger())
  return { map }
}

// The heading button: its name is the title and the summary, the current choice ("Appearance Auto").
const trigger = () => within(screen.getByRole('heading', { level: 2, name: new RegExp(`^${t.title}`) })).getByRole('button')

const card = () => screen.getByRole('region', { name: t.title })
const group = () => within(card()).getByRole('radiogroup', { name: t.label })
const radio = (name: string) => within(group()).getByRole('radio', { name })
const theme = () => document.documentElement.dataset.theme

afterEach(() => {
  delete document.documentElement.dataset.theme
})

describe('AppearanceSection', () => {
  it('is closed at first, and its summary is the current choice', () => {
    open({ expand: false, initial: 'dusk' })
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(trigger()).toHaveAccessibleName(new RegExp(`^${t.title}\\s*${t.dusk}$`))
    expect(screen.queryByRole('radiogroup', { name: t.label })).not.toBeInTheDocument()
  })

  it('the summary follows a new choice', async () => {
    const user = userEvent.setup()
    open()
    expect(trigger()).toHaveAccessibleName(new RegExp(`^${t.title}\\s*${t.auto}$`))
    await user.click(radio(t.day))
    expect(trigger()).toHaveAccessibleName(new RegExp(`^${t.title}\\s*${t.day}$`))
  })

  it('is the Appearance card: Archi’s intro, then Auto, Day and Dusk, with Auto chosen and what it follows', () => {
    open()
    expect(within(card()).getByRole('heading', { level: 2, name: new RegExp(`^${t.title}`) })).toBeInTheDocument()
    expect(within(card()).getByText(t.intro)).toBeInTheDocument()
    const radios = within(group()).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual([t.auto, t.day, t.dusk])
    expect(radio(t.auto)).toHaveAttribute('aria-checked', 'true')
    expect(within(card()).getByText(t.autoNote)).toBeInTheDocument()
    expect(t.autoNote).toBe('I follow your device: Dusk when it’s in dark mode, Day when it’s in light mode.')
  })

  it('every option is a 44px target', () => {
    open()
    for (const name of [t.auto, t.day, t.dusk]) expect(radio(name)).toHaveClass('min-h-touch')
  })

  it('Dusk applies at once, is kept on the device, and says it stays on', async () => {
    const user = userEvent.setup()
    const { map } = open({ dark: false })
    expect(theme()).toBe('day')
    await user.click(radio(t.dusk))
    expect(theme()).toBe('dusk')
    expect(map.get(THEME_STORAGE_KEY)).toBe('dusk')
    expect(radio(t.dusk)).toHaveAttribute('aria-checked', 'true')
    expect(within(card()).getByText(t.duskNote)).toBeInTheDocument()
    expect(within(card()).queryByText(t.autoNote)).not.toBeInTheDocument()
  })

  it('Day on a dark device turns it back to day, and says it stays on', async () => {
    const user = userEvent.setup()
    const { map } = open({ dark: true })
    expect(theme()).toBe('dusk')
    await user.click(radio(t.day))
    expect(theme()).toBe('day')
    expect(map.get(THEME_STORAGE_KEY)).toBe('day')
    expect(within(card()).getByText(t.dayNote)).toBeInTheDocument()
    expect(t.dayNote).toBe('I’ll keep Day on, even when your device is in dark mode.')
  })

  it('a kept choice is shown as chosen', () => {
    open({ initial: 'dusk' })
    expect(radio(t.dusk)).toHaveAttribute('aria-checked', 'true')
    expect(within(card()).getByText(t.duskNote)).toBeInTheDocument()
  })

  // SegmentedControl's own keyboard (ui/SegmentedControl.test.tsx, S29 decision 10): the arrow
  // chooses at once, as in a group of radios, and the theme follows it.
  it('keyboard: Tab reaches the group on Auto, and the right arrow applies Day at once', async () => {
    const user = userEvent.setup()
    const { map } = open({ dark: true })
    // The heading button comes first, then the group.
    await user.tab()
    expect(trigger()).toHaveFocus()
    await user.tab()
    expect(radio(t.auto)).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(radio(t.day)).toHaveFocus()
    expect(radio(t.day)).toHaveAttribute('aria-checked', 'true')
    expect(radio(t.auto)).toHaveAttribute('aria-checked', 'false')
    expect(theme()).toBe('day')
    expect(map.get(THEME_STORAGE_KEY)).toBe('day')
  })

  // The note under the choice changes with it, and is read out when it does (WCAG 4.1.3).
  it('the note under the choice is a polite live region, and its text follows a new choice', async () => {
    const user = userEvent.setup()
    open()
    const note = within(card()).getByText(t.autoNote)
    expect(note).toHaveAttribute('aria-live', 'polite')
    await user.click(radio(t.dusk))
    expect(note).toHaveTextContent(t.duskNote)
    expect(note).toHaveAttribute('aria-live', 'polite')
  })

  it.each<ThemeChoice>(['auto', 'day', 'dusk'])('says the choice stays on this device, under %s', (initial) => {
    open({ initial })
    expect(within(card()).getByText(t.device)).toBeInTheDocument()
  })
})
