import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { Button } from './Button'
import { Dialog, type DialogProps } from './Dialog'

function setup({ children = <p>Content</p>, ...props }: Partial<DialogProps> = {}) {
  const onOpenChange = vi.fn()
  render(
    <>
      <Button variant="secondary">Outside the dialog</Button>
      <Dialog
        title="Delete the exam"
        description="This cannot be undone."
        isOpen
        onOpenChange={onOpenChange}
        footer={
          <>
            <Button className="flex-1">Confirm</Button>
            <Button variant="secondary">Not now</Button>
          </>
        }
        {...props}
      >
        {children}
      </Dialog>
    </>,
  )
  return { onOpenChange }
}

// The overlay (the scrim) is the grandparent of the dialog: overlay > modal > dialog.
function overlayOf(dialog: HTMLElement): HTMLElement {
  const overlay = dialog.parentElement?.parentElement
  if (!overlay) throw new Error('no overlay')
  return overlay
}

// A dialog that owns its open state, with the button that opens it.
function Harness() {
  const [isOpen, setOpen] = useState(false)
  return (
    <>
      <Button
        onPress={() => {
          setOpen(true)
        }}
      >
        Open
      </Button>
      <Dialog title="Title" isOpen={isOpen} onOpenChange={setOpen} footer={<Button>Confirm</Button>} />
    </>
  )
}

describe('Dialog', () => {
  it('renders nothing while closed', () => {
    setup({ isOpen: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Content')).not.toBeInTheDocument()
  })

  it('is a dialog named by its title and described by its description', () => {
    setup()
    const dialog = screen.getByRole('dialog', { name: 'Delete the exam' })
    expect(dialog).toHaveAccessibleDescription('This cannot be undone.')
    expect(screen.getByRole('heading', { name: 'Delete the exam' })).toBeInTheDocument()
    expect(dialog).toHaveTextContent('Content')
  })

  // S29 Task 3: the title is the top of what the dialog shows, under the page's h1; headings inside its content are h3.
  it('titles the dialog with a level-2 heading', () => {
    setup()
    expect(screen.getByRole('heading', { level: 2, name: 'Delete the exam' })).toBeInTheDocument()
  })

  it('has no description link when there is no description', () => {
    setup({ description: undefined })
    expect(screen.getByRole('dialog')).not.toHaveAttribute('aria-describedby')
  })

  it('takes the focus when it opens and keeps Tab inside it', async () => {
    const user = userEvent.setup()
    setup()
    const dialog = screen.getByRole('dialog')
    await waitFor(() => {
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    })
    // The page behind is hidden from assistive technology, and Tab never reaches it.
    const outside = screen.getByRole('button', { name: 'Outside the dialog', hidden: true })
    const visited = new Set<Element | null>()
    // Three buttons inside (close, confirm, not now): five tabs go around more than once.
    for (let i = 0; i < 5; i++) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
      expect(outside).not.toHaveFocus()
      visited.add(document.activeElement)
    }
    expect(visited).toContain(screen.getByRole('button', { name: 'Confirm' }))
    expect(visited).toContain(screen.getByRole('button', { name: 'Not now' }))
    expect(visited).toContain(screen.getByRole('button', { name: en.common.close }))
  })

  it('Escape asks to close', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup()
    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('the close button asks to close', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup()
    await user.click(screen.getByRole('button', { name: en.common.close }))
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('a press outside asks to close a dismissable dialog', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup()
    await user.click(overlayOf(screen.getByRole('dialog')))
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('a press inside does not ask to close', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup()
    await user.click(screen.getByText('Content'))
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('an alertdialog has no close button and ignores a press outside, but Escape still closes it', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup({ role: 'alertdialog' })
    const dialog = screen.getByRole('alertdialog', { name: 'Delete the exam' })
    expect(dialog).toHaveAccessibleDescription('This cannot be undone.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.common.close })).not.toBeInTheDocument()

    await user.click(overlayOf(dialog))
    expect(onOpenChange).not.toHaveBeenCalled()
    // The press landed on the scrim, which cannot hold the focus: React Aria brings it back into
    // the dialog on the next frame, so the keyboard still works.
    await waitFor(() => {
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    })

    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('isDismissable overrides the default of the role', () => {
    setup({ isDismissable: false })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.common.close })).not.toBeInTheDocument()
  })

  it('gives the focus back to the button that opened it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Open' })
    await user.click(opener)
    const dialog = await screen.findByRole('dialog', { name: 'Title' })
    await waitFor(() => {
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    })

    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    // React Aria restores the focus on the next frame.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus()
    })
  })

  it('a sheet below md (sheet corners and shadow, a grab handle), a floating window from md', () => {
    setup()
    const dialog = screen.getByRole('dialog')
    const modal = dialog.parentElement as HTMLElement
    expect(modal).toHaveClass('bg-surface', 'rounded-t-sheet', 'shadow-sheet')
    expect(modal).toHaveClass('md:rounded-card', 'md:border', 'md:border-line', 'md:shadow-overlay', 'md:max-w-md')
    expect(modal).not.toHaveClass('rounded-t-card', 'shadow-overlay')
    // The handle only draws: hidden from assistive technology, and gone on the window of md.
    const grab = modal.querySelector('[data-grab]')
    expect(grab).toHaveAttribute('aria-hidden', 'true')
    expect(grab).toHaveClass('h-[5px]', 'w-[38px]', 'rounded-full', 'bg-line', 'md:hidden')
    expect(grab?.nextElementSibling).toBe(dialog)
    expect(overlayOf(dialog)).toHaveClass('items-end', 'md:items-center', 'bg-scrim/(--scrim-opacity)')
  })

  // S41: the sheet rises its whole height on the spring below md; from md the window keeps the
  // short fade. The skirt (a 1.5rem bottom border in the surface colour, pulled down by the same
  // margin) fills the gap that the overshoot of the spring would open over the scrim, also on a
  // tall narrow screen (744x1133), where a sheet at the 85% cap overshoots about 19px.
  const SPRING = [
    'duration-(--duration-spring)',
    'ease-(--ease-spring)',
    'data-[entering]:translate-y-full',
    'md:data-[entering]:translate-y-2',
    'md:duration-(--duration-slow)',
    'md:ease-standard',
    'data-[exiting]:duration-(--duration-slow)',
    'data-[exiting]:ease-standard',
    'max-md:-mb-6',
    'max-md:border-b-[1.5rem]',
    'max-md:border-surface',
  ]

  it('below md the sheet rises its whole height on the spring; from md it keeps the short fade', () => {
    setup()
    const modal = screen.getByRole('dialog').parentElement as HTMLElement
    expect(modal).toHaveClass(...SPRING)
    expect(modal).not.toHaveClass('data-[entering]:translate-y-2')
  })

  it('a sheet with a figure has the same spring and skirt on the frame the figure stands on', () => {
    setup({ figure: <span data-testid="figure">Archi</span> })
    const frame = screen.getByRole('dialog').parentElement?.parentElement as HTMLElement
    expect(frame).toHaveClass(...SPRING)
    expect(frame).not.toHaveClass('data-[entering]:translate-y-2')
  })

  // Without a figure the skirt is on the box that scrolls, and its 85% cap counts the border: below
  // md the cap grows by the skirt, so the part that shows is 85% of the visible viewport, as it was
  // before the skirt. With a figure the skirt is on the frame, and the box inside keeps 85%.
  // S29 Task 7 (bug 17): the cap is also never more than what a toast at the top of the screen leaves under it
  // (--toast-reserve, written by ToastRegion; nothing when there is no toast), so the sheet's title is not covered.
  const SKIRT_CAP = 'max-md:max-h-[min(calc(var(--visual-viewport-height)*0.85_+_1.5rem),calc(var(--visual-viewport-height)_-_var(--toast-reserve,0px)_+_1.5rem))]'

  it('without a figure, below md the cap of the sheet grows by its skirt', () => {
    setup()
    const modal = screen.getByRole('dialog').parentElement as HTMLElement
    expect(modal).toHaveClass('max-h-[min(calc(var(--visual-viewport-height)*0.85),calc(var(--visual-viewport-height)_-_var(--toast-reserve,0px)))]', SKIRT_CAP)
  })

  it('with a figure the box that scrolls keeps the 85% cap, and nothing adds the skirt to it', () => {
    setup({ figure: <span data-testid="figure">Archi</span> })
    const scroller = screen.getByRole('dialog').parentElement as HTMLElement
    const frame = scroller.parentElement as HTMLElement
    expect(scroller).toHaveClass('max-h-[min(calc(var(--visual-viewport-height)*0.85),calc(var(--visual-viewport-height)_-_var(--toast-reserve,0px)))]')
    expect(scroller).not.toHaveClass(SKIRT_CAP)
    expect(frame).not.toHaveClass(SKIRT_CAP)
  })

  // The element that rises (the sheet, or the frame a figure stands on) is marked, so what stands
  // in it can tell it is in a sheet: Archi's hop waits for the spring there (archie.css).
  it('the element that rises is marked data-sheet, with or without a figure', () => {
    setup()
    expect(screen.getByRole('dialog').parentElement).toHaveAttribute('data-sheet', '')
  })

  it('the frame a figure stands on is marked data-sheet, and holds the figure', () => {
    setup({ figure: <span data-testid="figure">Archi</span> })
    const frame = screen.getByRole('dialog').parentElement?.parentElement as HTMLElement
    expect(frame).toHaveAttribute('data-sheet', '')
    expect(frame).toContainElement(screen.getByTestId('figure'))
  })

  it('the scrim is as high as the visible viewport, so the sheet sits above the on-screen keyboard', () => {
    setup()
    const dialog = screen.getByRole('dialog')
    const overlay = overlayOf(dialog)
    // React Aria writes the height of the visual viewport on the overlay element itself.
    expect(overlay.style.getPropertyValue('--visual-viewport-height')).toMatch(/^\d+(\.\d+)?px$/)
    expect(overlay).toHaveClass('fixed', 'inset-x-0', 'top-0', 'h-(--visual-viewport-height)')
    expect(overlay).not.toHaveClass('inset-0')
    // The sheet is limited by the same height, not by the full screen behind the keyboard.
    expect(dialog.parentElement).toHaveClass('max-h-[min(calc(var(--visual-viewport-height)*0.85),calc(var(--visual-viewport-height)_-_var(--toast-reserve,0px)))]')
  })

  // A figure (Archi) stands on the top edge of the sheet, outside its scrolling box, so it is
  // never cut by it; it is a picture only.
  it('a figure stands above the sheet, outside the box that scrolls, hidden from assistive technology', () => {
    setup({ figure: <span data-testid="figure">Archi</span> })
    const dialog = screen.getByRole('dialog')
    const figure = screen.getByTestId('figure').parentElement as HTMLElement
    expect(figure).toHaveAttribute('aria-hidden', 'true')
    expect(figure).toHaveClass('absolute', 'bottom-full')
    expect(dialog).not.toContainElement(figure)
    // The box that scrolls holds the dialog, and is limited by the visible viewport as before.
    const scroller = dialog.parentElement as HTMLElement
    expect(scroller).toHaveClass('overflow-y-auto', 'max-h-[min(calc(var(--visual-viewport-height)*0.85),calc(var(--visual-viewport-height)_-_var(--toast-reserve,0px)))]')
    expect(scroller).not.toContainElement(figure)
  })

  it('isKeyboardDismissDisabled blocks Escape', async () => {
    const user = userEvent.setup()
    const { onOpenChange } = setup({ isKeyboardDismissDisabled: true })
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    })
    await user.keyboard('{Escape}')
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('without onSubmit there is no form', () => {
    setup()
    expect(screen.getByRole('dialog').querySelector('form')).toBeNull()
  })

  it('with onSubmit, Enter in a field and the submit button of the footer both submit, without a page load', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    // Whether each native submit was cancelled before it could load a page.
    const prevented: boolean[] = []
    const onNativeSubmit = (event: Event) => {
      prevented.push(event.defaultPrevented)
    }
    document.addEventListener('submit', onNativeSubmit)
    try {
      setup({
        onSubmit,
        children: <input aria-label="Exam name" />,
        footer: (
          <>
            <Button type="submit" className="flex-1">
              Save
            </Button>
            <Button variant="secondary">Not now</Button>
          </>
        ),
      })
      const dialog = screen.getByRole('dialog')
      const form = dialog.querySelector('form') as HTMLFormElement
      // The form carries the same column as the dialog, so the layout is the same with and without it.
      expect(form).toHaveClass('flex', 'flex-col', 'gap-4')
      expect(form).toContainElement(screen.getByRole('textbox', { name: 'Exam name' }))
      expect(form).toContainElement(screen.getByRole('button', { name: 'Save' }))
      // The title and the close button stay outside the form.
      expect(form).not.toContainElement(screen.getByRole('heading', { name: 'Delete the exam' }))

      await user.type(screen.getByRole('textbox', { name: 'Exam name' }), 'אלגוריתמים{Enter}')
      expect(onSubmit).toHaveBeenCalledTimes(1)

      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(onSubmit).toHaveBeenCalledTimes(2)

      // A button that is not a submit does not submit.
      await user.click(screen.getByRole('button', { name: 'Not now' }))
      expect(onSubmit).toHaveBeenCalledTimes(2)

      expect(prevented).toEqual([true, true])
    } finally {
      document.removeEventListener('submit', onNativeSubmit)
    }
  })

  it('a long unbroken title wraps instead of widening the sheet', () => {
    const title = 'א'.repeat(60)
    setup({ title })
    expect(screen.getByRole('heading', { name: title })).toHaveClass('break-words', 'min-w-0')
  })
})

// The title is centred only on the celebration sheets (titleAlign="center", S56). Its start side is
// balanced by a spacer as wide as the close button, so the centre is the centre of the sheet.
describe('Dialog titleAlign', () => {
  it('by default the title is at the start, with no spacer', () => {
    setup({ isDismissable: true })
    const heading = screen.getByRole('heading', { name: 'Delete the exam' })
    expect(heading).not.toHaveClass('text-center')
    expect(screen.getByRole('dialog').querySelectorAll('[data-title-spacer]')).toHaveLength(0)
  })

  it('centred with a close button: the title is centred and one hidden spacer balances the close button', () => {
    setup({ titleAlign: 'center', isDismissable: true })
    const heading = screen.getByRole('heading', { name: 'Delete the exam' })
    expect(heading).toHaveClass('text-center')
    const spacers = screen.getByRole('dialog').querySelectorAll('[data-title-spacer]')
    expect(spacers).toHaveLength(1)
    expect(spacers[0]).toHaveAttribute('aria-hidden', 'true')
    expect(spacers[0]?.nextElementSibling).toBe(heading)
  })

  it('centred without a close button: the title is centred and there is no spacer', () => {
    setup({ titleAlign: 'center', isDismissable: false })
    expect(screen.getByRole('heading', { name: 'Delete the exam' })).toHaveClass('text-center')
    expect(screen.getByRole('dialog').querySelectorAll('[data-title-spacer]')).toHaveLength(0)
  })
})
