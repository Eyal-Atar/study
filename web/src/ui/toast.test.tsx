import { act, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useEffect, useState, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { Dialog } from './Dialog'
import { ToastProvider, ToastRegion } from './toast'
import { useToast, type ToastApi } from './useToast'

function setup(withSheet: ReactNode = null, lifted?: boolean) {
  const holder: { api?: ToastApi } = {}
  function Grab() {
    const api = useToast()
    useEffect(() => {
      holder.api = api
    }, [api])
    return null
  }
  render(
    <ToastProvider>
      <Grab />
      {withSheet}
      {lifted === undefined ? <ToastRegion /> : <ToastRegion lifted={lifted} />}
    </ToastProvider>,
  )
  if (holder.api === undefined) throw new Error('no toast api')
  return holder.api
}

const BOTTOM = ['bottom-[calc(env(safe-area-inset-bottom)+6rem)]', 'lg:bottom-4']
// S40: on the screens with Archi's anchor the stack sits above him, 1.5rem higher.
const LIFTED = ['bottom-[calc(env(safe-area-inset-bottom)+var(--spacing-anchor-clear))]', 'lg:bottom-4']
const TOP = 'top-[calc(env(safe-area-inset-top)+1rem)]'

const sheet: { close?: () => void } = {}
function Sheet() {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    sheet.close = () => {
      setOpen(false)
    }
  }, [])
  return (
    <Dialog title="Your garden is a sprout now" isOpen={open} onOpenChange={setOpen}>
      <p>Body</p>
    </Dialog>
  )
}

describe('toast', () => {
  it('shows the text in the notifications region', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'Saved' })
    })
    expect(screen.getByRole('region', { name: en.common.notifications })).toHaveTextContent('Saved')
  })

  it('the undo action runs once and closes the toast, without an expiry', async () => {
    const user = userEvent.setup()
    const toast = setup()
    const onAction = vi.fn()
    const onExpire = vi.fn()
    act(() => {
      toast.show({ text: 'The exam was deleted', action: { label: en.common.undo, onAction }, onExpire })
    })
    await user.click(screen.getByRole('button', { name: en.common.undo }))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onExpire).not.toHaveBeenCalled()
    expect(screen.queryByText('The exam was deleted')).not.toBeInTheDocument()
  })

  it('an undo toast expires after 10 seconds and reports it', () => {
    vi.useFakeTimers()
    try {
      const toast = setup()
      const onExpire = vi.fn()
      act(() => {
        toast.show({ text: 'The file will be deleted', action: { label: en.common.undo, onAction: vi.fn() }, onExpire })
      })
      act(() => {
        vi.advanceTimersByTime(9999)
      })
      expect(onExpire).not.toHaveBeenCalled()
      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(onExpire).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('the close button is named, removes the toast, and counts as an expiry', async () => {
    const user = userEvent.setup()
    const toast = setup()
    const onAction = vi.fn()
    const onExpire = vi.fn()
    act(() => {
      toast.show({ text: 'The exam was deleted', action: { label: en.common.undo, onAction }, onExpire })
    })
    const close = screen.getByRole('button', { name: en.common.close })
    // An icon, not the "×" character.
    expect(close).toHaveTextContent('')
    expect(close.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    await user.click(close)
    expect(screen.queryByText('The exam was deleted')).not.toBeInTheDocument()
    // Closing is not undoing: the pending action is committed, as when the time runs out.
    expect(onAction).not.toHaveBeenCalled()
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('an error toast says so with an icon, not with the colour of its text', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'Saving failed', tone: 'error' })
    })
    const item = screen.getByRole('alertdialog')
    // Dark, like every toast of the prototype: the tone is the icon alone.
    expect(item).toHaveClass('bg-inverse', 'text-on-inverse')
    const icon = item.querySelector('svg.text-inverse-danger')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
  })

  it('a success toast has its own icon, and an info toast has none', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'Saved', tone: 'success' })
    })
    const success = screen.getByRole('alertdialog')
    expect(success).toHaveClass('bg-inverse', 'text-on-inverse')
    expect(success.querySelector('svg.text-inverse-success')).toBeInTheDocument()
    act(() => {
      toast.show({ text: 'For your information' })
    })
    const info = screen.getAllByRole('alertdialog').find((item) => item.textContent.includes('For your information'))
    expect(info).toHaveClass('bg-inverse', 'text-on-inverse')
    // Only the icon of the close button.
    expect(info?.querySelectorAll('svg')).toHaveLength(1)
  })

  it('its undo and its close are the inverse buttons, readable on the dark', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'The exam was deleted', action: { label: en.common.undo, onAction: vi.fn() } })
    })
    const undo = screen.getByRole('button', { name: en.common.undo })
    expect(undo).toHaveClass('text-inverse-action')
    expect(undo).not.toHaveClass('text-brand')
    const close = screen.getByRole('button', { name: en.common.close })
    expect(close).toHaveClass('text-on-inverse')
    expect(close).not.toHaveClass('text-ink-muted')
  })

  it('enters by @starting-style, only where motion is welcome, and can be pressed from its first frame', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'Saved', action: { label: en.common.undo, onAction: vi.fn() } })
    })
    const item = screen.getByRole('alertdialog')
    expect(item).toHaveClass('motion-safe:starting:opacity-0', 'motion-safe:starting:translate-y-2')
    expect(item).toHaveClass('motion-safe:transition-[opacity,translate]', 'motion-safe:duration-(--duration-slow)')
    for (const name of item.className.split(/\s+/).filter((c) => /transition|duration|starting/.test(c))) {
      expect(name.startsWith('motion-safe:')).toBe(true)
    }
    expect(item).not.toHaveClass('pointer-events-none')
    expect(screen.getByRole('button', { name: en.common.undo })).toBeEnabled()
  })

  it('floats with the one shadow and card corners, above the bottom bar of the phone', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'Saved' })
    })
    const region = screen.getByRole('region', { name: en.common.notifications })
    const item = screen.getByRole('alertdialog')
    expect(item).toHaveClass('bg-inverse', 'text-on-inverse', 'rounded-button', 'shadow-overlay', 'min-h-14')
    // Above the scrim of a dialog (z-50): an undo toast must stay pressable when a dialog opens.
    // Above the bottom bar of the shell, which is there below lg.
    expect(region).toHaveClass('fixed', 'z-[60]', 'bottom-[calc(env(safe-area-inset-bottom)+6rem)]', 'lg:bottom-4')
    expect(region).not.toHaveClass('md:bottom-4')
    // Nothing is left of the light toast, nor of the look from before the design language.
    // A class ends at a space or a quote: bg-surface must not be taken for bg-surface-muted.
    expect(region.outerHTML).not.toMatch(/\b(shadow-lg|rounded-lg|text-sm|bg-success-soft|bg-danger-soft)\b/)
    for (const element of region.querySelectorAll('[class]')) {
      expect(element.getAttribute('class')).not.toMatch(/(^|\s)bg-surface(\s|$)/)
    }
  })

  // Fix wave 4 of S33: on a phone the toast of Done sat over the celebration sheet's body. While a
  // modal sheet is open the stack moves to the top of the viewport, inside the safe area; Undo stays.
  it('without a sheet the stack sits at the bottom', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'Marked as done.', action: { label: 'Undo', onAction: () => undefined } })
    })
    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveAttribute('data-placement', 'bottom')
    expect(region).toHaveClass(...BOTTOM)
    expect(region).not.toHaveClass(TOP)
  })

  it('while a sheet is open the stack sits at the top, with Undo, and goes back down after it', async () => {
    const onAction = vi.fn()
    const toast = setup(<Sheet />)
    act(() => {
      toast.show({ text: 'Saved', timeoutMs: 60_000 })
      toast.show({ text: 'Marked as done.', action: { label: 'Undo', onAction } })
    })
    const region = screen.getByRole('region', { name: en.common.notifications, hidden: true })
    expect(region).toHaveAttribute('data-placement', 'top')
    expect(region).toHaveClass('fixed', 'z-[60]', TOP)
    for (const c of BOTTOM) expect(region).not.toHaveClass(c)

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Undo', hidden: true }))
    expect(onAction).toHaveBeenCalledOnce()

    act(() => {
      sheet.close?.()
    })
    expect(region).toHaveAttribute('data-placement', 'bottom')
    expect(region).toHaveClass(...BOTTOM)
  })

  // F6 is React Aria's key to the toast region (its landmark): with a sheet open, the region sits outside
  // the sheet's focus trap, and the key still has to reach the Undo of a toast.
  // KNOWN FAILING (S29 final review, 2.12.2026): F6 does not move the focus here. The keydown reaches the
  // document unhandled (not prevented, no focusin anywhere), and the same happens with no sheet at all,
  // from a plain button. Whether the browser behaves the same is not checked yet; it.fails keeps the
  // finding in the suite, and turns red the day F6 starts to work, so this line goes then.
  it.fails('F6 moves the focus into the toast region while a sheet is open', async () => {
    const user = userEvent.setup()
    const toast = setup(<Sheet />)
    act(() => {
      toast.show({ text: 'Marked as done.', action: { label: 'Undo', onAction: vi.fn() } })
    })
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    const region = screen.getByRole('region', { name: en.common.notifications, hidden: true })
    await user.keyboard('{F6}')
    expect(region).toContainElement(document.activeElement as HTMLElement)
  })

  // S29 Task 7 (bug 17): at 200% text the toast at the top was taller than the 15% a full sheet leaves above it, and
  // covered the sheet's title for its 10 seconds. Two things keep it off the title. The toast itself wraps: its text
  // has the first line and Undo and the close button drop to a second, so it is two lines and not one word a line.
  // And the region says how far down it reaches (--toast-reserve on the root), which the sheet's height limit leaves free.
  it('wraps: the icon and the text share a box that asks for a line, and the buttons are a group at the end side', () => {
    const toast = setup()
    act(() => {
      toast.show({ text: 'Marked as done.', tone: 'success', action: { label: en.common.undo, onAction: vi.fn() } })
    })
    const item = screen.getByRole('alertdialog')
    expect(item).toHaveClass('flex', 'flex-wrap', 'items-center', 'gap-x-2')
    const text = within(item).getByText('Marked as done.')
    const box = text.closest('.basis-32')
    expect(box).toHaveClass('flex', 'min-w-0', 'flex-1', 'basis-32', 'items-center', 'gap-2')
    expect(box?.querySelector('svg')).not.toBeNull()
    const buttons = screen.getByRole('button', { name: en.common.undo }).parentElement
    expect(buttons).toHaveClass('ms-auto', 'flex', 'items-center', 'gap-2')
    expect(buttons).toContainElement(screen.getByRole('button', { name: en.common.close }))
  })

  describe('the room the sheet leaves for it', () => {
    let observed: Element[] = []
    let fire: (() => void) | undefined
    beforeEach(() => {
      observed = []
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            fire = callback
          }
          observe(el: Element) {
            observed.push(el)
          }
          disconnect() {
            observed = []
          }
        },
      )
    })
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
      document.documentElement.style.removeProperty('--toast-reserve')
    })
    const reserve = () => document.documentElement.style.getPropertyValue('--toast-reserve')

    it('at the top the region writes where it ends, plus 8px of air, follows its size, and clears it when the sheet closes', () => {
      let bottom = 167.2
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ bottom }) as DOMRect)
      const toast = setup(<Sheet />)
      expect(reserve()).toBe('')
      act(() => {
        toast.show({ text: 'Marked as done.', action: { label: 'Undo', onAction: vi.fn() } })
      })
      const region = screen.getByRole('region', { name: en.common.notifications, hidden: true })
      expect(observed).toEqual([region])
      expect(reserve()).toBe('176px')
      // A second toast makes the stack taller.
      bottom = 290
      act(() => {
        fire?.()
      })
      expect(reserve()).toBe('298px')
      act(() => {
        sheet.close?.()
      })
      expect(reserve()).toBe('')
      expect(observed).toEqual([])
    })

    it('at the bottom the region reserves nothing', () => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ bottom: 700 }) as DOMRect)
      const toast = setup()
      act(() => {
        toast.show({ text: 'Saved' })
      })
      expect(reserve()).toBe('')
      expect(observed).toEqual([])
    })
  })

  // S40: Archi's anchor stands on the bottom bar of a phone, so the shell lifts the stack over him.
  it('lifted, the stack sits above the anchor on a phone, and where it always was from lg', () => {
    const toast = setup(null, true)
    act(() => {
      toast.show({ text: 'Saved' })
    })
    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveAttribute('data-placement', 'bottom')
    expect(region).toHaveClass(...LIFTED)
    expect(region).not.toHaveClass(BOTTOM[0] as string)
    expect(region).not.toHaveClass(TOP)
  })

  it('not lifted (the onboarding, the focus screen), the stack keeps its 6rem', () => {
    const toast = setup(null, false)
    act(() => {
      toast.show({ text: 'Saved' })
    })
    const region = screen.getByRole('region', { name: en.common.notifications })
    expect(region).toHaveClass(...BOTTOM)
    expect(region).not.toHaveClass(LIFTED[0] as string)
  })

  it.each([
    ['lifted', true, LIFTED],
    ['not lifted', false, BOTTOM],
  ])('%s, the stack still moves to the top while a sheet is open, and comes back to its own bottom', (_, lifted, bottom) => {
    const toast = setup(<Sheet />, lifted)
    act(() => {
      toast.show({ text: 'Saved', timeoutMs: 60_000 })
    })
    const region = screen.getByRole('region', { name: en.common.notifications, hidden: true })
    expect(region).toHaveAttribute('data-placement', 'top')
    expect(region).toHaveClass(TOP)
    expect(region).not.toHaveClass(LIFTED[0] as string)
    expect(region).not.toHaveClass(BOTTOM[0] as string)

    act(() => {
      sheet.close?.()
    })
    expect(region).toHaveAttribute('data-placement', 'bottom')
    expect(region).toHaveClass(...bottom)
  })

  // W04 Task 15 review: the daily frame names the region and the close button in the user's language,
  // gives the region the kit's font, and keeps the stack under its top bar, clear of the buttons at the bottom.
  describe('in the daily frame', () => {
    function daily(withSheet: ReactNode = null) {
      const holder: { api?: ToastApi } = {}
      function Grab() {
        const api = useToast()
        useEffect(() => {
          holder.api = api
        }, [api])
        return null
      }
      render(
        <ToastProvider>
          <Grab />
          {withSheet}
          <ToastRegion label="הודעות" closeLabel="לסגור" className="font-wn-sans" placement="under-top-bar" />
        </ToastProvider>,
      )
      if (holder.api === undefined) throw new Error('no toast api')
      return holder.api
    }
    const UNDER_TOP_BAR = 'top-[calc(env(safe-area-inset-top)+5rem)]'

    it('the region and the close button take the names they are given, and the region its class', () => {
      const toast = daily()
      act(() => {
        toast.show({ text: 'נשלח' })
      })
      const region = screen.getByRole('region', { name: 'הודעות' })
      expect(within(region).getByRole('button', { name: 'לסגור' })).toBeInTheDocument()
      expect(region).toHaveClass('font-wn-sans')
      expect(screen.queryByRole('region', { name: en.common.notifications })).not.toBeInTheDocument()
    })

    it('under the top bar, the stack sits below it and never at the bottom', () => {
      const toast = daily()
      act(() => {
        toast.show({ text: 'נשלח' })
      })
      const region = screen.getByRole('region', { name: 'הודעות' })
      expect(region).toHaveAttribute('data-placement', 'under-top-bar')
      expect(region).toHaveClass(UNDER_TOP_BAR)
      expect(region).not.toHaveClass(BOTTOM[0] as string)
      expect(region).not.toHaveClass(TOP)
    })

    it('while a sheet is open it goes to the top as everywhere, and back under the top bar after it', () => {
      const toast = daily(<Sheet />)
      act(() => {
        toast.show({ text: 'נשלח', timeoutMs: 60_000 })
      })
      const region = screen.getByRole('region', { name: 'הודעות', hidden: true })
      expect(region).toHaveAttribute('data-placement', 'top')
      expect(region).toHaveClass(TOP)
      act(() => {
        sheet.close?.()
      })
      expect(region).toHaveAttribute('data-placement', 'under-top-bar')
      expect(region).toHaveClass(UNDER_TOP_BAR)
    })
  })
})
