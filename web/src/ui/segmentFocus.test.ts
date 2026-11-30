import { describe, expect, it } from 'vitest'
import { firstSegmentToFocus } from './segmentFocus'

// A row of segments; `empty` says which ones carry data-placeholder.
function group(segments: readonly { id: string; empty?: boolean }[], withButton = false): HTMLElement {
  const root = document.createElement('div')
  for (const { id, empty } of segments) {
    const segment = document.createElement('span')
    segment.setAttribute('role', 'spinbutton')
    segment.id = id
    if (empty === true) segment.setAttribute('data-placeholder', 'true')
    root.append(segment)
  }
  if (withButton) root.append(document.createElement('button'))
  return root
}

describe('firstSegmentToFocus', () => {
  it('returns the first empty segment', () => {
    const root = group([{ id: 'a' }, { id: 'b', empty: true }, { id: 'c', empty: true }])
    expect(firstSegmentToFocus(root)?.id).toBe('b')
  })

  it('returns the first segment when none is empty', () => {
    const root = group([{ id: 'a' }, { id: 'b' }])
    expect(firstSegmentToFocus(root)?.id).toBe('a')
  })

  it('returns null without segments', () => {
    expect(firstSegmentToFocus(group([], true))).toBeNull()
  })
})
