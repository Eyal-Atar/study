import { useState } from 'react'
import { Archie, type ArchieEntrance, type ArchieMood } from '../archie/Archie'
import { reviewTitle } from '../board/time'
import { en } from '../i18n/en'
import { ActionCard } from '../ui/ActionCard'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { CalendarCheck, CircleAlert, FreeTimeIcon, Info, Lightbulb, ListChecks, Lock, type IconType } from '../ui/icons'
import { List } from '../ui/List'
import { ICON_STROKE } from '../ui/styles'
import type { ArchiIntent } from './intent'
import type { Lead } from './lead'
import type { ScreenKey } from './screenOf'
import type { Tier } from './tier'
import { tipIndex } from './tips'

/*
  Archi's sheet (S40, Task 3; plan decisions 7, 8, 10, 12, 13, 14): what opens from his anchor. It is
  the shared Dialog with him standing on its top edge, and it is always one of four views:

  - home: his sentence, then the cards that answer it. When he has something to bring up (the lead:
    the review of earlier blocks, the tasks that did not fit, a finished day) that sentence is the title and
    its card comes first; otherwise he asks how to help.
  - screen: what the screen behind the sheet does, point by point.
  - tip: the study tip of the day, and the next one on request.
  - coach: where the conversation of the Pro tier will be (S20). A marked placeholder until then;
    the free tier never reaches it, and home has no card for it.

  The title of a view is always a sentence of his, and it is the name of the dialog. The sheet knows
  no router, no network and no cache: everything comes in as props, and it is always open. Whoever
  renders it takes it off the tree to close it (decision 9), as with CelebrationSheet.
*/

const t = en.companion

type View = 'home' | 'screen' | 'tip' | 'coach'

interface State {
  view: View
  // The view this one was reached from. null is the sheet as it opened: the dialog itself holds
  // the focus, and Archi hops. After the first move, the focus follows the student instead.
  from: View | null
  // How many times Another tip was pressed in this visit to the tip.
  step: number
}

type SheetMood = Exclude<ArchieMood, 'rest'>

// How he arrives, by the mood he opens in: a wave for joy, a thought for flow, a hop for the rest.
const SHEET_ENTRANCE: Record<SheetMood, ArchieEntrance> = { joy: 'wave', flow: 'ponder', intentions: 'hop', wisdom: 'hop', eureka: 'hop' }

// About 110px of Archi in every mood: the cut-outs have different proportions, so the width differs.
const FIGURE_WIDTH: Record<SheetMood, number> = { joy: 118, intentions: 112, flow: 138, wisdom: 156, eureka: 118 }

interface Card {
  key: 'lead' | 'screen' | 'tip' | 'freeTime'
  icon: IconType
  title: string
  description: string
  isDisabled?: boolean
  onPress: () => void
}

// What he brings up first: the sentence that becomes the title, the mood he says it in, and the
// card that takes the student there. The sentences and the names are the ones the calendar already
// uses for the same things, so he says it one way everywhere.
function leadOf(lead: Exclude<Lead, null>, hour: number) {
  switch (lead.kind) {
    case 'review':
      return {
        sentence: en.review.lead(lead.count),
        mood: 'intentions',
        icon: ListChecks,
        title: reviewTitle(hour),
        description: t.lead.onCalendar,
        intent: 'review',
      } as const
    case 'report':
      return {
        sentence: en.calendar.side.banner.report(lead.count),
        mood: 'flow',
        icon: CircleAlert,
        title: en.board.report.title,
        description: t.lead.onCalendar,
        intent: 'report',
      } as const
    case 'day':
      return {
        sentence: en.garden.celebrate.dayTitle,
        mood: 'eureka',
        icon: CalendarCheck,
        title: t.lead.day,
        description: t.lead.dayHint,
        intent: 'day',
      } as const
  }
}

// The conversation of Pro, said ahead of time (S56): a row that tells the free tier it is coming. It
// is not a control (no role, no focus, no chevron): there is nowhere to go and nothing to buy yet. A
// disabled button would still be announced, as a button that is unavailable, which promises an action
// the student cannot take; plain text reads as what it is, news. It is not in the cards, so no focus
// lands on it.
function LockedCard({ title, description }: { title: string; description: string }) {
  return (
    <div
      data-locked-card=""
      className="flex min-h-touch w-full items-center gap-3 rounded-control border border-line bg-surface-muted p-3 text-start text-ink-muted"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-control bg-surface">
        <Lock aria-hidden="true" size={20} strokeWidth={ICON_STROKE} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-small">{description}</span>
      </span>
    </div>
  )
}

export interface ArchiSheetProps {
  tier: Tier
  // The screen behind the sheet, when there is something true to say about it; null otherwise.
  screen: ScreenKey | null
  // Decided once, by whoever opens the sheet: it does not change under the student's finger.
  lead: Lead
  readOnly: boolean
  // YYYY-MM-DD, for the tip of the day.
  today: string
  // The hour of the profile's clock, 0–23, as the sheet opened: the review's card is named by it.
  hour: number
  onAct: (intent: ArchiIntent) => void
  onClose: () => void
}

export function ArchiSheet({ tier, screen, lead, readOnly, today, hour, onAct, onClose }: ArchiSheetProps) {
  const [state, setState] = useState<State>(() => ({ view: tier === 'pro' ? 'coach' : 'home', from: null, step: 0 }))
  // A screen that lost its explanation while the sheet was on it (its content emptied) falls back to home.
  const view: View = state.view === 'screen' && screen === null ? 'home' : state.view
  const arrived = state.from !== null
  const go = (next: View) => {
    setState({ view: next, from: view, step: 0 })
  }
  const toHome = () => {
    go('home')
  }

  const led = lead === null ? null : leadOf(lead, hour)

  let title: string
  let mood: SheetMood
  let body
  let footer
  switch (view) {
    case 'home': {
      title = led?.sentence ?? t.home.title
      mood = led?.mood ?? 'joy'
      const cards: Card[] = []
      if (led !== null) {
        cards.push({
          key: 'lead',
          icon: led.icon,
          title: led.title,
          description: led.description,
          onPress: () => {
            onAct(led.intent)
          },
        })
      }
      if (screen !== null) {
        cards.push({
          key: 'screen',
          icon: Info,
          title: t.home.screen,
          description: t.home.screenHint,
          onPress: () => {
            go('screen')
          },
        })
      }
      cards.push({
        key: 'tip',
        icon: Lightbulb,
        title: t.home.tip,
        description: t.home.tipHint,
        onPress: () => {
          go('tip')
        },
      })
      // Read only (S38): the one card that writes stays in its place, disabled, and says why.
      cards.push({
        key: 'freeTime',
        icon: FreeTimeIcon,
        title: en.calendar.side.freeTime,
        description: readOnly ? t.home.freeTimeOffline : t.home.freeTimeHint,
        isDisabled: readOnly,
        onPress: () => {
          onAct('freeTime')
        },
      })
      // Coming back, the focus lands on the card the student left; from the conversation, which has
      // no card, on the first one.
      const back = arrived ? (cards.find((card) => card.key === state.from) ?? cards[0]) : undefined
      body = (
        <div className="flex flex-col gap-2">
          {cards.map((card) => (
            <ActionCard
              key={card.key}
              icon={card.icon}
              title={card.title}
              description={card.description}
              isDisabled={card.isDisabled}
              autoFocus={card === back}
              onPress={card.onPress}
            />
          ))}
          {tier === 'free' ? <LockedCard title={t.home.pro.title} description={t.home.pro.description} /> : null}
        </div>
      )
      break
    }
    case 'screen': {
      // view is 'screen' only with a screen (above); the check is for the compiler.
      // Read only (S38), the calendar takes no tap, swipe or drag: he says what can still be seen.
      const offlineCalendar = readOnly && (screen === 'calendarPhone' || screen === 'calendarDesktop')
      const about = screen === null ? null : offlineCalendar ? t.screens.calendarOffline : t.screens[screen]
      const points: readonly string[] = about?.points ?? []
      title = about?.title ?? t.home.title
      mood = 'joy'
      body = (
        <List className="flex flex-col gap-2 text-body">
          {points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </List>
      )
      footer = (
        <>
          <Button className="flex-1" autoFocus={arrived} onPress={onClose}>
            {en.common.close}
          </Button>
          <Button variant="quiet" onPress={toHome}>
            {en.common.back}
          </Button>
        </>
      )
      break
    }
    case 'tip': {
      const tips: readonly string[] = t.tips
      title = t.tip.title
      mood = 'wisdom'
      // One tip a day, the same all day; Another tip steps on from it and comes round again.
      body = <p className="text-body">{tips[tipIndex(today, state.step, tips.length)]}</p>
      footer = (
        <>
          <Button
            className="flex-1"
            autoFocus={arrived}
            onPress={() => {
              setState((current) => ({ ...current, step: current.step + 1 }))
            }}
          >
            {t.tip.another}
          </Button>
          <Button variant="quiet" onPress={toHome}>
            {en.common.back}
          </Button>
        </>
      )
      break
    }
    case 'coach': {
      title = t.coach.title
      mood = 'joy'
      body = <p className="text-body">{t.coach.body}</p>
      footer = (
        <>
          <Button className="flex-1" autoFocus={arrived} onPress={onClose}>
            {en.common.close}
          </Button>
          <Button variant="quiet" onPress={toHome}>
            {t.coach.more}
          </Button>
        </>
      )
      break
    }
  }

  return (
    <Dialog
      title={title}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      figure={
        <div style={{ width: FIGURE_WIDTH[mood] }}>
          {/*
            His entrance is "he arrived", not "you turned a page": only the Archi the sheet opens with
            gets it. A new mood is a new Archi, standing still; the same mood stays as it is.
          */}
          <Archie key={mood} mood={mood} decorative entrance={arrived ? undefined : SHEET_ENTRANCE[mood]} />
        </div>
      }
      footer={footer}
    >
      {/* The name of the dialog is read once, as it opens; this says each view that follows. Empty
          at opening, so the title is not said twice (the rule of ClosureSheet). */}
      <p role="status" className="sr-only">
        {arrived ? title : ''}
      </p>
      {body}
    </Dialog>
  )
}
