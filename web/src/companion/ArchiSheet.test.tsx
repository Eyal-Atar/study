import { fireEvent, render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { en } from '../i18n/en'
import { ArchiSheet, type ArchiSheetProps } from './ArchiSheet'
import { tipIndex } from './tips'

// Archi's sheet (S40, Task 3), rendered by itself: no router, no network, no cache. Every text is
// read from en, so a corrected sentence never breaks a test here.

const c = en.companion
const TODAY = '2026-11-28'

function open(props: Partial<ArchiSheetProps> = {}) {
  const onAct = vi.fn()
  const onClose = vi.fn()
  render(
    <ArchiSheet tier="free" screen="exams" lead={null} readOnly={false} today={TODAY} hour={9} onAct={onAct} onClose={onClose} {...props} />,
  )
  return { onAct, onClose, user: userEvent.setup() }
}

const sheet = () => screen.getByRole('dialog')
// Archi on the sheet's edge stands outside the dialog element (Dialog's figure), in the same modal.
const frame = () => document.querySelector('.archie-frame')
// Every button of the sheet after the X of its heading: the cards of home, or the footer of a view.
const afterX = () => within(sheet()).getAllByRole('button').slice(1)
const card = (name: string) => within(sheet()).getByRole('button', { name })
const status = () => within(sheet()).getByRole('status')
const tip = (step: number) => c.tips[tipIndex(TODAY, step, c.tips.length)] ?? ''

describe('ArchiSheet: home on the free tier', () => {
  it('asks how to help, and offers the screen, a tip and free time, in that order', () => {
    open()
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(frame()).toHaveAttribute('data-mood', 'joy')
    const cards = afterX()
    expect(cards).toHaveLength(3)
    expect(cards[0]).toHaveAccessibleName(c.home.screen)
    expect(cards[0]).toHaveAccessibleDescription(c.home.screenHint)
    expect(cards[1]).toHaveAccessibleName(c.home.tip)
    expect(cards[1]).toHaveAccessibleDescription(c.home.tipHint)
    expect(cards[2]).toHaveAccessibleName(en.calendar.side.freeTime)
    expect(cards[2]).toHaveAccessibleDescription(c.home.freeTimeHint)
  })

  it('has no way into the conversation of Pro: its row is locked, and nothing to press', () => {
    open()
    expect(within(sheet()).queryByRole('button', { name: c.coach.more })).not.toBeInTheDocument()
    expect(within(sheet()).queryByRole('button', { name: c.home.pro.title })).not.toBeInTheDocument()
    expect(sheet()).not.toHaveTextContent(c.coach.title)
  })

  it('ends with the locked Pro row, which says Pro is coming and is not a control', () => {
    open()
    const rows = sheet().querySelectorAll('[data-locked-card]')
    expect(rows).toHaveLength(1)
    const row = rows[0] as HTMLElement
    expect(row).toHaveTextContent(c.home.pro.title)
    expect(row).toHaveTextContent(c.home.pro.description)
    expect(row).not.toHaveAttribute('role')
    expect(row).not.toHaveAttribute('tabindex')
    expect(row.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    // The last thing in the body, after the three cards (each card is a frame around its button, S29 Task 3).
    expect(row.previousElementSibling).toBe(card(en.calendar.side.freeTime).closest('[data-action-card]'))
    expect(afterX()).toHaveLength(3)
  })

  it('shows the locked row read only too', () => {
    open({ readOnly: true })
    expect(sheet().querySelectorAll('[data-locked-card]')).toHaveLength(1)
  })

  it('takes no focus of its own as it opens: the dialog holds it, as every sheet does', () => {
    open()
    expect(sheet()).toHaveFocus()
  })

  it('a screen with nothing to explain has no card for it', () => {
    open({ screen: null })
    expect(within(sheet()).queryByRole('button', { name: c.home.screen })).not.toBeInTheDocument()
    const cards = afterX()
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveAccessibleName(c.home.tip)
    expect(cards[1]).toHaveAccessibleName(en.calendar.side.freeTime)
  })

  it('free time is handed over once, and the sheet does not close itself', async () => {
    const { onAct, onClose, user } = open()
    await user.click(card(en.calendar.side.freeTime))
    expect(onAct).toHaveBeenCalledTimes(1)
    expect(onAct).toHaveBeenCalledWith('freeTime')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a card answers the keyboard: Enter opens its view, Space goes back', async () => {
    const { user } = open()
    card(c.home.tip).focus()
    await user.keyboard('{Enter}')
    expect(sheet()).toHaveAccessibleName(c.tip.title)
    card(en.common.back).focus()
    await user.keyboard(' ')
    expect(sheet()).toHaveAccessibleName(c.home.title)
  })
})

describe('ArchiSheet: what he brings up first', () => {
  it.each([
    {
      lead: { kind: 'review', count: 2 },
      title: en.review.lead(2),
      mood: 'intentions',
      name: en.review.title,
      hint: c.lead.onCalendar,
      intent: 'review',
    },
    {
      lead: { kind: 'report', count: 1 },
      title: en.calendar.side.banner.report(1),
      mood: 'flow',
      name: en.board.report.title,
      hint: c.lead.onCalendar,
      intent: 'report',
    },
    {
      lead: { kind: 'day' },
      title: en.garden.celebrate.dayTitle,
      mood: 'eureka',
      name: c.lead.day,
      hint: c.lead.dayHint,
      intent: 'day',
    },
  ] as const)('$intent: his sentence is the title, and its card comes first', async ({ lead, title, mood, name, hint, intent }) => {
    const { onAct, user } = open({ lead })
    expect(sheet()).toHaveAccessibleName(title)
    expect(frame()).toHaveAttribute('data-mood', mood)
    const cards = afterX()
    expect(cards).toHaveLength(4)
    expect(cards[0]).toHaveAccessibleName(name)
    expect(cards[0]).toHaveAccessibleDescription(hint)
    expect(cards[1]).toHaveAccessibleName(c.home.screen)
    expect(cards[2]).toHaveAccessibleName(c.home.tip)
    expect(cards[3]).toHaveAccessibleName(en.calendar.side.freeTime)
    await user.click(card(name))
    expect(onAct).toHaveBeenCalledTimes(1)
    expect(onAct).toHaveBeenCalledWith(intent)
  })
})

describe('ArchiSheet: the name of the review card follows the clock', () => {
  // S29 decision D: "Morning review" at seven in the evening reads as a mistake.
  it.each([
    [0, 'Morning review'],
    [9, 'Morning review'],
    [11, 'Morning review'],
    [12, 'Earlier blocks'],
    [19, 'Earlier blocks'],
    [23, 'Earlier blocks'],
  ])('at %i:00 the card is %s, and his sentence is the same', (hour, name) => {
    open({ lead: { kind: 'review', count: 2 }, hour })
    expect(sheet()).toHaveAccessibleName(en.review.lead(2))
    expect(afterX()[0]).toHaveAccessibleName(name)
  })
})

describe('ArchiSheet: the calendar without a network', () => {
  // Read only, the calendar takes no swipe, no drag and no mark: he does not explain what cannot be done.
  it.each(['calendarPhone', 'calendarDesktop'] as const)('%s: he says what can be seen, and no gesture', async (key) => {
    const { user } = open({ screen: key, readOnly: true })
    await user.click(card(c.home.screen))
    expect(sheet()).toHaveAccessibleName('This is your calendar')
    const points = within(sheet()).getAllByRole('listitem').map((point) => point.textContent)
    expect(points).toEqual([
      'You’re offline, so I can only show what’s already on this device.',
      'You can look through your blocks and your week.',
      'Marking, moving and deferring will work again once you’re back online.',
    ])
    expect(points).toEqual([...c.screens.calendarOffline.points])
    expect(sheet()).not.toHaveTextContent(/Swipe|Drag|Tap a block to mark|Click a block to mark/)
  })

  it('online, the calendar is explained with its gestures', async () => {
    const { user } = open({ screen: 'calendarPhone' })
    await user.click(card(c.home.screen))
    expect(sheet()).toHaveTextContent('Swipe')
    expect(sheet()).toHaveTextContent('Tap a block to mark')
  })

  it('read only, another screen keeps its own points', async () => {
    const { user } = open({ screen: 'settings', readOnly: true })
    await user.click(card(c.home.screen))
    expect(within(sheet()).getAllByRole('listitem').map((point) => point.textContent)).toEqual([...c.screens.settings.points])
  })
})

describe('ArchiSheet: what is on this screen', () => {
  it('names the screen and lists a point for each thing it does', async () => {
    const { user } = open({ screen: 'settings' })
    await user.click(card(c.home.screen))
    expect(sheet()).toHaveAccessibleName(c.screens.settings.title)
    expect(frame()).toHaveAttribute('data-mood', 'joy')
    const points = within(sheet()).getAllByRole('listitem')
    expect(points.map((point) => point.textContent)).toEqual([...c.screens.settings.points])
    // The footer: the primary Close, then the quiet Back; no card of home is left.
    const footer = afterX()
    expect(footer).toHaveLength(2)
    expect(footer[0]).toHaveAccessibleName(en.common.close)
    expect(footer[1]).toHaveAccessibleName(en.common.back)
    expect(footer[0]).toHaveFocus()
  })

  it.each(['calendarPhone', 'calendarDesktop', 'exams', 'exam', 'progress', 'settings'] as const)(
    '%s: as many points as the dictionary holds',
    async (key) => {
      const { user } = open({ screen: key })
      await user.click(card(c.home.screen))
      expect(sheet()).toHaveAccessibleName(c.screens[key].title)
      expect(within(sheet()).getAllByRole('listitem')).toHaveLength(c.screens[key].points.length)
    },
  )

  it('Back returns to home, and the focus is on the card it left', async () => {
    const { user } = open()
    await user.click(card(c.home.screen))
    await user.click(card(en.common.back))
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(card(c.home.screen)).toHaveFocus()
    expect(within(sheet()).queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('a screen that loses its explanation while it is shown falls back to home, without the card', async () => {
    const user = userEvent.setup()
    const props = { tier: 'free', lead: null, readOnly: false, today: TODAY, hour: 9, onAct: vi.fn(), onClose: vi.fn() } as const
    const { rerender } = render(<ArchiSheet {...props} screen="exams" />)
    await user.click(card(c.home.screen))
    rerender(<ArchiSheet {...props} screen={null} />)
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(status()).toHaveTextContent(c.home.title)
    expect(within(sheet()).queryByRole('listitem')).not.toBeInTheDocument()
    expect(within(sheet()).queryByRole('button', { name: c.home.screen })).not.toBeInTheDocument()
    // The Close that held the focus is gone: the first card takes it, so it is not lost to the page.
    expect(card(c.home.tip)).toHaveFocus()
  })

  it('Close closes the sheet', async () => {
    const { onClose, user } = open()
    await user.click(card(c.home.screen))
    const closes = within(sheet()).getAllByRole('button', { name: en.common.close })
    expect(closes).toHaveLength(2)
    await user.click(closes[1] as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('ArchiSheet: a study tip', () => {
  it('shows the tip of the day, with Another tip first and Back after it', async () => {
    const { user } = open()
    await user.click(card(c.home.tip))
    expect(sheet()).toHaveAccessibleName(c.tip.title)
    expect(frame()).toHaveAttribute('data-mood', 'wisdom')
    expect(within(sheet()).getByText(tip(0))).toBeInTheDocument()
    const footer = afterX()
    expect(footer).toHaveLength(2)
    expect(footer[0]).toHaveAccessibleName(c.tip.another)
    expect(footer[1]).toHaveAccessibleName(en.common.back)
    expect(footer[0]).toHaveFocus()
  })

  it('Another tip steps to the next one, and after the last comes the first again', async () => {
    const { user } = open()
    await user.click(card(c.home.tip))
    expect(new Set(c.tips.map((_, step) => tip(step))).size).toBe(c.tips.length)
    for (let step = 1; step < c.tips.length; step += 1) {
      await user.click(card(c.tip.another))
      expect(within(sheet()).getByText(tip(step))).toBeInTheDocument()
      expect(within(sheet()).queryByText(tip(step - 1))).not.toBeInTheDocument()
    }
    await user.click(card(c.tip.another))
    expect(within(sheet()).getByText(tip(0))).toBeInTheDocument()
    // The button stays where it is, so the keyboard can keep asking.
    expect(card(c.tip.another)).toHaveFocus()
  })

  it('Back returns to home with the focus on the tip card, and the next visit starts from today’s tip', async () => {
    const { user } = open()
    await user.click(card(c.home.tip))
    await user.click(card(c.tip.another))
    await user.click(card(en.common.back))
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(card(c.home.tip)).toHaveFocus()
    await user.click(card(c.home.tip))
    expect(within(sheet()).getByText(tip(0))).toBeInTheDocument()
  })

  it('never leaves the list, whatever the date', async () => {
    const { user } = open({ today: '2028-12-31' })
    await user.click(card(c.home.tip))
    expect(c.tips).toContain(within(sheet()).getByRole('paragraph').textContent)
  })
})

describe('ArchiSheet: read only', () => {
  it('free time is disabled, says why, and hands nothing over', async () => {
    const { onAct, user } = open({ readOnly: true })
    const freeTime = card(en.calendar.side.freeTime)
    expect(freeTime).toBeDisabled()
    expect(freeTime).toHaveAccessibleDescription(c.home.freeTimeOffline)
    expect(sheet()).not.toHaveTextContent(c.home.freeTimeHint)
    await user.click(freeTime)
    expect(onAct).not.toHaveBeenCalled()
  })

  it('the screen and the tip still open', async () => {
    const { user } = open({ readOnly: true })
    await user.click(card(c.home.screen))
    expect(sheet()).toHaveAccessibleName(c.screens.exams.title)
    await user.click(card(en.common.back))
    await user.click(card(c.home.tip))
    expect(sheet()).toHaveAccessibleName(c.tip.title)
  })
})

describe('ArchiSheet: the Pro tier', () => {
  it('has no locked row, in the conversation or in the things he can do', async () => {
    const { user } = open({ tier: 'pro' })
    expect(sheet().querySelector('[data-locked-card]')).toBeNull()
    await user.click(card(c.coach.more))
    expect(sheet()).toHaveAccessibleName(c.home.title)
    expect(sheet().querySelector('[data-locked-card]')).toBeNull()
    expect(sheet()).not.toHaveTextContent(c.home.pro.title)
  })

  it('opens on the conversation, which says it is not ready yet', () => {
    open({ tier: 'pro' })
    expect(sheet()).toHaveAccessibleName(c.coach.title)
    expect(frame()).toHaveAttribute('data-mood', 'joy')
    expect(within(sheet()).getByText(c.coach.body)).toBeInTheDocument()
    const footer = afterX()
    expect(footer).toHaveLength(2)
    expect(footer[0]).toHaveAccessibleName(en.common.close)
    expect(footer[1]).toHaveAccessibleName(c.coach.more)
    // As it opens the dialog holds the focus, here too.
    expect(sheet()).toHaveFocus()
  })

  it('Other things I can do goes to the same home, with the focus on its first card', async () => {
    const { user } = open({ tier: 'pro' })
    await user.click(card(c.coach.more))
    expect(sheet()).toHaveAccessibleName(c.home.title)
    const cards = afterX()
    expect(cards).toHaveLength(3)
    expect(cards[0]).toHaveAccessibleName(c.home.screen)
    expect(cards[0]).toHaveFocus()
    expect(within(sheet()).queryByRole('button', { name: c.coach.more })).not.toBeInTheDocument()
  })

  it('with something to bring up, the first card of home is his', async () => {
    const { user } = open({ tier: 'pro', lead: { kind: 'day' } })
    expect(sheet()).toHaveAccessibleName(c.coach.title)
    await user.click(card(c.coach.more))
    expect(sheet()).toHaveAccessibleName(en.garden.celebrate.dayTitle)
    expect(card(c.lead.day)).toHaveFocus()
  })

  it('Close closes the sheet', async () => {
    const { onClose, user } = open({ tier: 'pro' })
    const closes = within(sheet()).getAllByRole('button', { name: en.common.close })
    expect(closes).toHaveLength(2)
    await user.click(closes[1] as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('ArchiSheet: the screen reader hears each view', () => {
  it('the status is empty as the sheet opens, and says the title after the first move', async () => {
    const { user } = open({ lead: { kind: 'review', count: 3 } })
    // The dialog's name says the title as it opens; the status would say it a second time.
    expect(sheet()).toHaveAccessibleName(en.review.lead(3))
    expect(status()).toBeEmptyDOMElement()
    await user.click(card(c.home.tip))
    expect(status()).toHaveTextContent(c.tip.title)
  })

  it('one hidden status holds the title of the view on screen', async () => {
    const { user } = open({ lead: { kind: 'review', count: 3 } })
    expect(within(sheet()).getAllByRole('status')).toHaveLength(1)
    expect(status()).toHaveClass('sr-only')
    // Empty as it opens (the dialog's name says it); from the first move on, the view's title.
    expect(status()).toBeEmptyDOMElement()
    await user.click(card(c.home.screen))
    expect(status()).toHaveTextContent(c.screens.exams.title)
    await user.click(card(en.common.back))
    expect(status()).toHaveTextContent(en.review.lead(3))
    await user.click(card(c.home.tip))
    expect(status()).toHaveTextContent(c.tip.title)
    await user.click(card(en.common.back))
    expect(status()).toHaveTextContent(en.review.lead(3))
  })

  it('on the Pro tier too', async () => {
    const { user } = open({ tier: 'pro' })
    expect(sheet()).toHaveAccessibleName(c.coach.title)
    expect(status()).toBeEmptyDOMElement()
    await user.click(card(c.coach.more))
    expect(status()).toHaveTextContent(c.home.title)
  })

  it('the title is the one heading of the sheet, and it is not an h1', async () => {
    const { user } = open()
    const headings = () => within(sheet()).getAllByRole('heading')
    expect(headings()).toHaveLength(1)
    expect(headings()[0]).toHaveTextContent(c.home.title)
    expect(headings()[0]?.tagName).not.toBe('H1')
    await user.click(card(c.home.tip))
    expect(headings()).toHaveLength(1)
    expect(headings()[0]).toHaveTextContent(c.tip.title)
  })
})

describe('ArchiSheet: Archi on the edge', () => {
  it.each([
    { lead: null, mood: 'joy', width: '118px' },
    { lead: { kind: 'review', count: 1 }, mood: 'intentions', width: '112px' },
    { lead: { kind: 'report', count: 2 }, mood: 'flow', width: '138px' },
    { lead: { kind: 'day' }, mood: 'eureka', width: '118px' },
  ] as const)('$mood stands $width wide, as decoration', ({ lead, mood, width }) => {
    open({ lead })
    expect(frame()).toHaveAttribute('data-mood', mood)
    expect(frame()?.parentElement).toHaveStyle({ width })
    expect(frame()?.querySelector('img')).toHaveAttribute('alt', '')
    expect(frame()?.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('wisdom, of the tip, stands 156px wide', async () => {
    const { user } = open()
    await user.click(card(c.home.tip))
    expect(frame()).toHaveAttribute('data-mood', 'wisdom')
    expect(frame()?.parentElement).toHaveStyle({ width: '156px' })
  })

  it('he waves once, as the sheet opens in joy; a view that changes his mood brings no second gesture', async () => {
    const { user } = open()
    expect(frame()).toHaveClass('archie-wave')
    expect(frame()).not.toHaveClass('archie-hop')
    await user.click(card(c.home.tip))
    expect(frame()).toHaveAttribute('data-mood', 'wisdom')
    expect(frame()).not.toHaveClass('archie-wave')
    expect(frame()).not.toHaveClass('archie-hop')
    await user.click(card(en.common.back))
    expect(frame()).toHaveAttribute('data-mood', 'joy')
    expect(frame()).not.toHaveClass('archie-wave')
    expect(frame()).not.toHaveClass('archie-hop')
  })

  it('a view in the same mood keeps the same Archi, and the wave that ended does not come back', async () => {
    const { user } = open()
    const first = frame()
    if (first === null) throw new Error('no Archi on the edge')
    expect(first).toHaveClass('archie-wave')
    // The browser ends the gesture by itself; jsdom runs no animation, so the test ends it. jsdom has
    // no AnimationEvent either, so React listens to the prefixed name here; send both.
    fireEvent(first, new Event('webkitAnimationEnd', { bubbles: true }))
    fireEvent(first, new Event('animationend', { bubbles: true }))
    expect(first).not.toHaveClass('archie-wave')
    await user.click(card(c.home.screen))
    expect(frame()).toBe(first)
    expect(frame()).not.toHaveClass('archie-wave')
    await user.click(card(en.common.back))
    expect(frame()).not.toHaveClass('archie-wave')
  })

  it('on the Pro tier he waves on the conversation, and makes no gesture on the other things he can do', async () => {
    const { user } = open({ tier: 'pro', lead: { kind: 'day' } })
    expect(frame()).toHaveAttribute('data-mood', 'joy')
    expect(frame()).toHaveClass('archie-wave')
    await user.click(card(c.coach.more))
    expect(frame()).toHaveAttribute('data-mood', 'eureka')
    expect(frame()).not.toHaveClass('archie-hop')
    expect(frame()).not.toHaveClass('archie-wave')
  })

  it.each([
    { lead: { kind: 'review', count: 2 }, mood: 'intentions', hop: true },
    { lead: { kind: 'day' }, mood: 'eureka', hop: true },
    { lead: { kind: 'report', count: 1 }, mood: 'flow', hop: false },
  ] as const)('opens on the $lead.kind lead in $mood with the gesture of that mood', ({ lead, mood, hop }) => {
    open({ lead })
    expect(frame()).toHaveAttribute('data-mood', mood)
    if (hop) {
      expect(frame()).toHaveClass('archie-hop')
    } else {
      // The thought is the dots of the layer: the frame itself carries no gesture class.
      expect(frame()).toHaveAttribute('data-entrance', 'ponder')
      expect(frame()).not.toHaveClass('archie-hop')
    }
  })
})

describe('ArchiSheet: closing', () => {
  it('Escape closes', async () => {
    const { onClose, user } = open()
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Escape closes from a view too', async () => {
    const { onClose, user } = open()
    await user.click(card(c.home.tip))
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('the X closes', async () => {
    const { onClose, user } = open()
    await user.click(card(en.common.close))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a press on the scrim closes', async () => {
    const { onClose, user } = open()
    // overlay > modal > scroller > dialog (Dialog with a figure).
    const overlay = sheet().parentElement?.parentElement?.parentElement
    if (overlay === null || overlay === undefined) throw new Error('no overlay')
    await user.click(overlay)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
