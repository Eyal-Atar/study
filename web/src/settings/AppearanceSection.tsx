import { useState } from 'react'
import { en } from '../i18n/en'
import { THEME_CHOICES, type ThemeChoice } from '../theme/theme'
import { useTheme } from '../theme/ThemeProvider'
import { CollapsibleSection } from '../ui/CollapsibleSection'
import { SegmentedControl } from '../ui/SegmentedControl'

const t = en.settingsScreen.appearance

const OPTIONS = THEME_CHOICES.map((id) => ({ id, label: t[id] }))

// What the chosen option means, under it.
function noteOf(choice: ThemeChoice): string {
  if (choice === 'day') return t.dayNote
  if (choice === 'dusk') return t.duskNote
  return t.autoNote
}

// S43: Auto, Day or Dusk. A SegmentedControl, since a choice applies at once and is not part of the
// preferences' Save (decision 5); kept on this device, so it does not wait for GET /me.
// S58: a folding section, closed at first, whose summary is the choice ("Auto").
export function AppearanceSection() {
  const { choice, setChoice } = useTheme()
  const [expanded, setExpanded] = useState(false)
  return (
    <CollapsibleSection variant="card" title={t.title} summary={t[choice]} isExpanded={expanded} onExpandedChange={setExpanded}>
      <p className="mb-4 max-w-prose text-small text-ink-muted">{t.intro}</p>
      <SegmentedControl
        aria-label={t.label}
        options={OPTIONS}
        value={choice}
        onChange={setChoice}
      />
      {/* The note changes with the choice, and a screen reader hears the new one (WCAG 4.1.3). */}
      <p aria-live="polite" className="mt-3 max-w-prose text-small text-ink-muted">
        {noteOf(choice)}
      </p>
      <p className="mt-1 max-w-prose text-small text-ink-muted">{t.device}</p>
    </CollapsibleSection>
  )
}
