import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Logo } from './Logo'

describe('Logo', () => {
  it('is the lower-case name, left to right, and no drawing', () => {
    const { container } = render(<Logo />)
    const name = screen.getByText('whatsnext')
    expect(name).toHaveAttribute('dir', 'ltr')
    expect(container.querySelector('img, svg')).toBeNull()
  })
})
