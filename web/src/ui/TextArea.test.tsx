import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TextArea } from './TextArea'

describe('TextArea', () => {
  it('is a multi-line textbox named by its visible label, and typing reports the change', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<TextArea label="Notes" onChange={onChange} />)

    const box = screen.getByRole('textbox', { name: 'Notes' })
    expect(box.tagName).toBe('TEXTAREA')
    expect(box).toHaveAttribute('rows', '3')
    await user.type(box, 'ab')
    expect(onChange.mock.calls).toEqual([['a'], ['ab']])
  })

  it('has the look of a field: the white, the control corners, the touch height, resizable up and down', () => {
    render(<TextArea label="Notes" />)
    const box = screen.getByRole('textbox', { name: 'Notes' })
    expect(box).toHaveClass('bg-field', 'rounded-control', 'min-h-touch', 'resize-y')
  })

  it('links its description and its error, and is invalid while the error is set', () => {
    render(<TextArea label="Notes" description="Names only." errorMessage="Too long." />)
    const box = screen.getByRole('textbox', { name: 'Notes' })
    expect(box).toHaveAccessibleDescription('Names only. Too long.')
    expect(box).toBeInvalid()
  })

  it('does not take typing while disabled', () => {
    render(<TextArea label="Notes" isDisabled value="x" />)
    expect(screen.getByRole('textbox', { name: 'Notes' })).toBeDisabled()
  })
})
