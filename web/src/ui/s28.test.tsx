import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CollapsibleSection } from './CollapsibleSection'
import { Select } from './Select'
import { Switch } from './Switch'

describe('Switch', () => {
  function Demo({ onChange, isDisabled }: { onChange: (on: boolean) => void; isDisabled?: boolean }) {
    const [on, setOn] = useState(false)
    return (
      <Switch
        label="Time for myself every day"
        description="Fixed time each day when we do not schedule study."
        isSelected={on}
        onChange={(next) => {
          setOn(next)
          onChange(next)
        }}
        isDisabled={isDisabled}
      />
    )
  }

  it('is a switch named by its label and described by its description', () => {
    render(<Demo onChange={vi.fn()} />)
    const control = screen.getByRole('switch', { name: 'Time for myself every day' })
    expect(control).not.toBeChecked()
    expect(control).toHaveAccessibleDescription('Fixed time each day when we do not schedule study.')
  })

  it('toggles with a click and with Space, and reports the new state', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Demo onChange={onChange} />)
    const control = screen.getByRole('switch')
    await user.click(control)
    expect(control).toBeChecked()
    expect(onChange).toHaveBeenLastCalledWith(true)
    await user.keyboard(' ')
    expect(control).not.toBeChecked()
    expect(onChange).toHaveBeenLastCalledWith(false)
  })

  it('shows the keyboard focus on the track, and is a 44px row without a shadow', async () => {
    const user = userEvent.setup()
    const { container } = render(<Demo onChange={vi.fn()} />)
    await user.tab()
    expect(screen.getByRole('switch')).toHaveFocus()
    const row = container.querySelector('label')
    expect(row).toHaveClass('min-h-touch')
    expect(row?.querySelector('[aria-hidden="true"]')).toHaveClass('ring-2', 'ring-brand')
    expect(container.innerHTML).not.toMatch(/shadow|opacity/)
  })

  it('in LTR the knob moves right when on, with no rtl or ltr variant', async () => {
    const user = userEvent.setup()
    const { container } = render(<Demo onChange={vi.fn()} />)
    const knob = container.querySelector('label [aria-hidden="true"] > span')
    expect(knob).not.toBeNull()
    expect(knob).not.toHaveClass('translate-x-5')
    await user.click(screen.getByRole('switch'))
    expect(knob).toHaveClass('translate-x-5')
    expect(container.innerHTML).not.toMatch(/\b(rtl|ltr):/)
  })

  it('does not change while disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Demo onChange={onChange} isDisabled />)
    await user.click(screen.getByRole('switch'))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('switch')).toBeDisabled()
  })
})

describe('Select with an aria-label (the compact one)', () => {
  const OPTIONS = [
    { value: 'syllabus', label: 'סילבוס' },
    { value: 'past_exam', label: 'Past exam' },
  ]

  it('is a button named by aria-label and the value, with no visible label', () => {
    render(<Select aria-label="File type a.pdf" value="syllabus" options={OPTIONS} onChange={vi.fn()} />)
    const trigger = screen.getByRole('button', { name: /File type a\.pdf/ })
    expect(trigger).toHaveTextContent('סילבוס')
    expect(trigger).toHaveClass('min-h-touch')
    expect(screen.queryByText('File type a.pdf')).toBeNull()
  })

  it('opens with the keyboard and reports the chosen value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Select aria-label="File type a.pdf" value="syllabus" options={OPTIONS} onChange={onChange} />)
    await user.tab()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('option', { name: 'סילבוס' })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('option', { name: 'Past exam' }))
    expect(onChange).toHaveBeenCalledWith('past_exam')
  })

  it('does not open while disabled, and is muted, not transparent', async () => {
    const user = userEvent.setup()
    render(<Select aria-label="Type" value="syllabus" options={OPTIONS} onChange={vi.fn()} isDisabled />)
    const trigger = screen.getByRole('button')
    await user.click(trigger)
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(trigger.className).toContain('data-[disabled]:bg-surface-muted')
    expect(trigger.className).not.toMatch(/opacity/)
  })
})

describe('CollapsibleSection', () => {
  function Demo({ start = false }: { start?: boolean }) {
    const [open, setOpen] = useState(start)
    return (
      <CollapsibleSection title="Materials" summary="3 Files" isExpanded={open} onExpandedChange={setOpen}>
        <p>סילבוס</p>
      </CollapsibleSection>
    )
  }

  it('is an h2 whose button says whether the section is open, with the summary beside it', () => {
    render(<Demo />)
    const heading = screen.getByRole('heading', { level: 2, name: /Materials/ })
    const trigger = screen.getByRole('button', { name: /Materials/ })
    expect(heading).toContainElement(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveTextContent('3 Files')
    // Closed, the content is in the DOM and not visible.
    expect(screen.getByText('סילבוס')).not.toBeVisible()
  })

  it('opens and closes with the keyboard', async () => {
    const user = userEvent.setup()
    render(<Demo />)
    await user.tab()
    const trigger = screen.getByRole('button', { name: /Materials/ })
    expect(trigger).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('סילבוס')).toBeVisible()
    await user.keyboard(' ')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
  })

  it('shows its content when the caller opens it', () => {
    render(<Demo start />)
    expect(screen.getByText('סילבוס')).toBeVisible()
  })

  // S29 Task 7: at 200% text on a phone the summary, which never shrank, and the action beside the heading left the
  // title a column one letter wide, and the chevron lay over "Add" (the settings' Busy time). jsdom has no layout, so
  // this checks what gives the title room: the heading row wraps, the title asks for 6rem before it shares a line,
  // the summary may shrink and wrap, and the heading asks for 10rem before the action shares its line.
  it('wraps: the title keeps a line of its own before it is squeezed, and the summary may shrink', () => {
    render(<Demo />)
    const trigger = screen.getByRole('button', { name: /Materials/ })
    expect(trigger).toHaveClass('flex', 'flex-wrap', 'items-center', 'gap-x-2')
    expect(screen.getByText('Materials')).toHaveClass('min-w-0', 'flex-1', 'basis-24')
    const summary = screen.getByText('3 Files')
    expect(summary).toHaveClass('min-w-0')
    expect(summary).not.toHaveClass('shrink-0')
    expect(trigger.querySelector('svg')).toHaveClass('ms-auto', 'shrink-0')
  })

  // S62 Task 5: a preference row of a form card: 44px, the label in normal weight, a line above like `line`.
  it('row: a 44px button, the title in normal weight and a line above; without it 56px and semibold', () => {
    const { unmount } = render(
      <CollapsibleSection title="Hours a day" variant="row" level={3} isExpanded={false} onExpandedChange={vi.fn()}>
        <p>x</p>
      </CollapsibleSection>,
    )
    const trigger = screen.getByRole('button', { name: /Hours a day/ })
    expect(trigger).toHaveClass('min-h-touch')
    expect(trigger).not.toHaveClass('min-h-14')
    const title = screen.getByText('Hours a day')
    expect(title).toHaveClass('font-normal')
    expect(title).not.toHaveClass('font-semibold')
    expect(trigger.closest('[class*="border-t"]')).toHaveClass('border-t', 'border-line', 'scroll-mt-4')
    unmount()
    render(<Demo />)
    expect(screen.getByRole('button', { name: /Materials/ })).toHaveClass('min-h-14')
    expect(screen.getByText('Materials')).toHaveClass('font-semibold')
  })

  it('wraps with an action: the action drops under the heading, at the end side', () => {
    render(
      <CollapsibleSection title="Busy time" summary="3 busy times" isExpanded onExpandedChange={vi.fn()} action={<button type="button">Add</button>}>
        <p>Rows</p>
      </CollapsibleSection>,
    )
    const heading = screen.getByRole('heading', { level: 2, name: /Busy time/ })
    expect(heading).toHaveClass('min-w-0', 'flex-1', 'basis-40')
    const row = heading.parentElement
    expect(row).toHaveClass('flex', 'flex-wrap', 'items-center', 'justify-end', 'gap-x-2')
    expect(row).toContainElement(screen.getByRole('button', { name: 'Add' }))
  })
})
